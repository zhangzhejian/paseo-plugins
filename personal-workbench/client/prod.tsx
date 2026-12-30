import { acceptancePrompt, readPrompt, scopeNotice } from './acceptance';
import { useDispatches, type Dispatches } from './dispatch';
import { DispatchStatus } from './dispatch-status';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { View, Text, Pressable, type TextInput } from 'react-native';
import { openExternalUrl, useRpc } from '@getpaseo/plugin/client';
import {
  aligned,
  filesSchema,
  included,
  liveSchema,
  origin,
  prepareText,
  prodRead,
  project,
  steps,
  type Live,
  type Batch,
  type Ticket,
} from '../shared/prod';
import type { Bucket, Task } from '../shared/model';
import { Glyph, Icon, type Mark } from './icons';
import { StatusMotion } from './motion';
import type { ReplyApi, PreparedReply } from './reply-api';
import { newKey, type Job, type LaunchApi, type Made } from './launch';
import { LaunchForm } from './launch-form';
import { useRemembered, useRememberedRef } from './page-memory';
import { PageStatus } from './page-status';
import { RememberedScroll, type Scroller } from './remembered-scroll';
import { mono, tone, type, web, type Palette } from './theme';
import {
  Button,
  Chip,
  Dot,
  Notice,
  Pane,
  SearchBox,
  Section,
  Segmented,
  Sheet,
  Tag,
  Toolbar,
  useHotkeys,
  useOwnWidth,
  type Press,
} from './ui';
const row = { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 } as const;
const day = (t: number | string) =>
  new Date(t).toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' });
type Props = {
  p: Palette;
  tasks: Task[];
  /** 来自上次的缓存，正在重新核对，暂时仍按上次的状态显示。 */
  checking: (t: Task) => boolean;
  reply: ReplyApi;
  dispatches: Dispatches;
  launch: LaunchApi;
  open: (t: Task) => void;
  openMade: (made: Made) => void;
  visible: boolean;
  host: string;
};
const tabs = ['总览', '待发布', '生产验收', '发布记录'];
const serviceNames = ['课程接口', '练习服务', '课程网页'];
const keys = [
  [['/'], '搜索'],
  [['1–4'], '切换分页'],
] as const;
const runWords: Record<string, string> = {
  failure: '失败',
  cancelled: '已取消',
  timed_out: '超时',
  in_progress: '进行中',
  queued: '排队中',
};
const kindNames = ['新增功能', '缺陷修复', '数据库相关', '文档与检查', '其他改动'];
/** 发布步骤的记录状态对应到会话状态的标记和颜色；没有记录的步骤用虚线圈。 */
const states: Record<string, { bucket: Bucket; mark: Mark }> = {
  已完成: { bucket: 'accepted', mark: 'accepted' },
  '已开始，待核对': { bucket: 'decision', mark: 'attention' },
  失败: { bucket: 'blocked', mark: 'blocked' },
  已退回: { bucket: 'blocked', mark: 'blocked' },
};
const stateOf = (state: string) => states[state] ?? { bucket: 'unknown', mark: 'unknown' };
const identity = (t: Task) => [t.hostId, t.id].join('/');
function useFeed<T>(
  kind: 'files' | 'live',
  schema: { parse: (x: unknown) => T },
  active: boolean,
  tick: number,
) {
  const read = useRpc(prodRead),
    [value, set] = useRemembered<T | undefined>('prod.' + kind, undefined),
    [error, warn] = useRemembered('prod.error.' + kind, ''),
    [busy, spin] = useState(true);
  // 编号由服务端从头计数，重启后会重复，所以每次打开都重新读一遍内容。
  const last = useRef(-1),
    forced = useRef(0);
  useEffect(() => {
    if (!active) return;
    let stop = false,
      timer: ReturnType<typeof setTimeout>;
    async function poll() {
      let delay = kind === 'files' ? 10000 : 30000;
      try {
        const start = await read({ kind, offset: 0, force: tick !== forced.current });
        forced.current = tick;
        if (stop) return;
        spin(start.busy);
        if (start.busy) delay = 1700;
        if (start.chunk && last.current !== start.id) {
          let body = start.chunk,
            more = start.more;
          while (more && !stop) {
            const next = await read({ kind, offset: body.length, force: false });
            if (next.id !== start.id) {
              delay = 100;
              return;
            }
            if (!next.chunk) throw Error();
            body += next.chunk;
            more = next.more;
          }
          if (stop) return;
          set(schema.parse(JSON.parse(body)));
          last.current = start.id;
        }
        warn(start.error);
      } catch {
        if (!stop) {
          spin(false);
          warn((kind === 'files' ? '批次记录' : '生产快照') + '读取失败，请重新刷新');
        }
      } finally {
        if (!stop) timer = setTimeout(poll, delay);
      }
    }
    void poll();
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [read, tick, active, kind, schema]);
  return { value, busy, error };
}
/**
 * 生产版本到主线的距离：左端是线上版本，右端是主线，中间每个节点是一个还没上线的提交。
 * 数据库相关的提交单独标色；悬停时说明行换成该提交的标题。分类可以点，直接看这一类提交。
 */
function ReleaseRail({
  x,
  ready,
  ok,
  p,
  onOpen,
}: {
  x?: Live;
  ready: boolean;
  ok: boolean;
  p: Palette;
  onOpen: (kind?: string) => void;
}) {
  const root = useRef<View>(null),
    [width, onWidth] = useOwnWidth(root),
    [hover, setHover] = useState(-1);
  const commits = ready && x ? [...x.changes].reverse() : [],
    inner = Math.max(0, width - 48);
  const shown = commits.slice(-Math.max(1, Math.floor(inner / 5))),
    gap = inner / (shown.length + 1),
    roomy = gap >= 14;
  const at = (i: number) => 24 + gap * (i + 1),
    risky = tone('decision', p).mark;
  const picked = hover >= 0 ? shown[hover] : undefined;
  const counts = kindNames
    .map((kind) => ({ kind, n: commits.filter((c) => c.kind === kind).length }))
    .filter((k) => k.n);
  const nearest = (event: { clientX: number; currentTarget: HTMLElement }) => {
    if (!shown.length) return -1;
    const i = Math.round((event.clientX - event.currentTarget.getBoundingClientRect().left - 24) / gap) - 1;
    return i >= 0 && i < shown.length ? i : -1;
  };
  const track = (
    <View style={{ height: 28 }}>
      <View
        style={{
          position: 'absolute',
          left: 8,
          right: 8,
          top: 13,
          height: 2,
          backgroundColor: p.strong,
        }}
      />
      <View
        style={{
          position: 'absolute',
          left: 0,
          top: 6,
          width: 16,
          height: 16,
          borderRadius: 8,
          backgroundColor: x ? tone(ok ? 'accepted' : 'decision', p).mark : p.faint,
          borderWidth: 3,
          borderColor: p.bg,
        }}
      />
      {width > 0 &&
        shown.map((c, i) => {
          const size = roomy ? 10 : 3;
          return (
            <View
              key={c.sha}
              testID="rail-commit"
              style={{
                position: 'absolute',
                left: at(i) - size / 2,
                top: 14 - (roomy ? size : 12) / 2,
                width: size,
                height: roomy ? size : 12,
                borderRadius: size / 2,
                borderWidth: roomy ? 2 : 0,
                borderColor: p.bg,
                backgroundColor: c.kind === '数据库相关' ? risky : hover === i ? p.ink : p.muted,
              }}
            />
          );
        })}
      <View
        style={{
          position: 'absolute',
          right: 0,
          top: 6,
          width: 16,
          height: 16,
          borderRadius: 8,
          backgroundColor: p.bg,
          borderWidth: 3,
          borderColor: p.ink,
        }}
      />
    </View>
  );
  const failed = x?.checks.filter((c) => !/success$/.test(c)) ?? [],
    checked = !x?.checks.length
      ? ''
      : failed.length
        ? '夜间检查未通过：' + failed.join('、')
        : '夜间检查通过';
  return (
    <View
      ref={root}
      onLayout={onWidth}
      accessibilityRole="image"
      accessibilityLabel={
        '线上版本 ' +
        (x?.base || '未知') +
        '，主线比它多 ' +
        (ready && x ? x.ahead + ' 个提交' : '未知数量的提交')
      }
      style={{ gap: 6 }}
    >
      <View style={{ ...row, alignItems: 'baseline', columnGap: 12, rowGap: 0 }}>
        <Text style={{ ...mono, color: p.ink, fontSize: 18, lineHeight: 26, fontWeight: '600' }}>
          {x?.base || '版本待核对'}
        </Text>
        <Text style={{ ...type.meta, color: p.muted, flexGrow: 1 }}>BotLearn Course 中国生产</Text>
        <Text style={{ ...type.code, color: p.muted }}>
          {!!checked && (
            <Text style={failed.length ? { color: tone('blocked', p).text } : undefined}>{checked} · </Text>
          )}
          <Text style={{ color: p.ink, fontWeight: '600' }}>main</Text> {x?.head.slice(0, 9) || '未知'}
        </Text>
      </View>
      {web ? (
        <div
          data-testid="release-rail"
          style={{ cursor: picked ? 'pointer' : 'default' }}
          onPointerMove={(e) => setHover(nearest(e))}
          onPointerLeave={() => setHover(-1)}
          onClick={() => shown.length && onOpen()}
        >
          {track}
        </div>
      ) : (
        track
      )}
      <View style={{ ...row, gap: 2, minHeight: 26, marginLeft: -8 }}>
        {picked ? (
          <Text numberOfLines={1} style={{ ...type.meta, color: p.ink, flexShrink: 1, paddingHorizontal: 8 }}>
            <Text style={{ ...type.code, color: p.muted }}>{picked.sha.slice(0, 9)}　</Text>
            {picked.title}
          </Text>
        ) : !ready || !x || !x.ahead ? (
          <Text style={{ ...type.meta, color: p.sub, paddingHorizontal: 8 }}>
            {ready && x ? '主线和线上版本相同' : '还不能确定差多少提交'}
          </Text>
        ) : (
          [{ kind: '全部', n: x.ahead }, ...counts].map((k, i) => (
            <Pressable
              key={k.kind}
              accessibilityRole="button"
              accessibilityLabel={i ? k.kind + ' ' + k.n : k.n + ' 个提交还没上线'}
              onPress={() => onOpen(i ? k.kind : undefined)}
              style={({ pressed, hovered }: Press) => ({
                flexDirection: 'row',
                alignItems: 'center',
                gap: 5,
                height: 26,
                paddingHorizontal: 8,
                borderRadius: 5,
                backgroundColor: pressed || hovered ? p.raised : 'transparent',
              })}
            >
              {k.kind === '数据库相关' && <Dot color={risky} size={6} />}
              <Text style={{ ...type.meta, color: i ? p.muted : p.ink }}>
                {i ? k.kind + ' ' : ''}
                <Text style={{ ...type.code, color: i ? p.sub : p.ink }}>{k.n}</Text>
                {i ? '' : ' 个提交还没上线'}
              </Text>
            </Pressable>
          ))
        )}
      </View>
    </View>
  );
}
/** 决定单和结果单可能很长，先显示开头，需要时展开。 */
function LongText({ id, text, p }: { id: string; text: string; p: Palette }) {
  const [open, setOpen] = useRemembered('prod.open.' + id, false),
    long = text.length > 600 || text.split('\n').length > 14;
  return (
    <View style={{ gap: 6 }}>
      <Text selectable numberOfLines={long && !open ? 14 : undefined} style={{ ...type.body, color: p.ink }}>
        {text}
      </Text>
      {long && (
        <View style={{ marginLeft: -8 }}>
          <Button
            label={open ? '收起全文' : '展开全文'}
            trailing={open ? 'up' : 'down'}
            kind="ghost"
            onPress={() => setOpen(!open)}
            p={p}
            small
          />
        </View>
      )}
    </View>
  );
}
export function ProdView({
  dispatches,
  p,
  tasks,
  checking,
  reply,
  launch,
  open,
  openMade,
  visible,
  host,
}: Props) {
  const [tick, refresh] = useState(0),
    [tab, page] = useRemembered('prod.tab', '总览'),
    [selected, select] = useRemembered('prod.selected', '');
  const [query, search] = useRemembered('prod.query', ''),
    [kind, filter] = useRemembered('prod.kind', '全部'),
    [limit, show] = useRemembered('prod.limit', 30);
  const statusFor = useDispatches(dispatches, tasks);
  const release = statusFor('release');
  type Plan = Job & { sources: string[]; readOnly: boolean; back: string; query: string; y: number };
  const [job, plan] = useRemembered<Plan | undefined>('prod.job', undefined),
    [picked, pick] = useRemembered('prod.picked', { host: '', preset: '' }),
    [existing, reuse] = useRemembered('prod.existing', false),
    [target, prepare] = useRemembered<PreparedReply | undefined>('prod.target', undefined),
    [pending, lock] = useRemembered('prod.pending', false),
    [message, say] = useRemembered('prod.message', '');
  // 看过的提示不带到下次打开；切走之后才出的结果留到回来时显示。
  useEffect(() => () => say(''), [say]);
  const live = useFeed<Live>('live', liveSchema, visible, tick),
    local = useFeed<{ records: Batch[]; warning: string; at: number }>('files', filesSchema, visible, tick);
  const x = live.value,
    batches = local.value?.records || [],
    batch = batches.find((b) => b.id === selected) ?? batches[0];
  const changes = x?.changes || [],
    issues = x?.issues || [],
    todos = x?.todos || [],
    prs = new Set(changes.map((c) => c.pr).filter(Boolean));
  const scrollY = useRef(0),
    scroll = useRef<Scroller>(null),
    root = useRef<View>(null),
    finder = useRef<TextInput>(null),
    inFlight = useRememberedRef('prod.inFlight', false),
    [width, onWidth] = useOwnWidth(root);
  const compact = width < 700,
    two = width >= 900,
    dispatching = tab === '派发',
    searchable = tab === '待发布' || tab === '生产验收';
  const text = { ...type.body, color: p.ink },
    muted = { ...type.meta, color: p.muted },
    code = { ...type.code, color: p.muted };
  const sep = { borderTopWidth: 1, borderTopColor: p.line };
  const problems = [live.error, local.error, ...(x?.warnings || [])].filter(Boolean);
  const matches = (s: string) => s.toLowerCase().includes(query.trim().toLowerCase());
  const suitable = tasks.filter(
    (t) =>
      (!t.stale || checking(t)) &&
      ['decision', 'action', 'blocked', 'review', 'unknown'].includes(t.bucket) &&
      !t.warning,
  );
  const sentTo = release?.made && [release.made.hostId, release.made.agentId].join('/');
  const releases = tasks.filter((t) =>
      /prod.release|生产发布|发布生产|prod\s*发布/i.test(t.title + ' ' + t.workspace),
    ),
    sessions = tasks.filter((t) => identity(t) === sentTo || releases.includes(t));
  function go(name: string, only = '全部') {
    if (pending) return;
    page(name);
    filter(only);
    search('');
    show(30);
    say('');
    plan(undefined);
    reuse(false);
    prepare(undefined);
    scroll.current?.scrollTo({ y: 0, animated: false });
  }
  function begin(title: string, sources = ['release'], readOnly = false) {
    if (
      !sources.length ||
      sources.some((url) => (url === 'release' ? statusFor(url)?.state === 'sending' : statusFor(url)?.busy))
    )
      return;
    const retry = sources.length === 1 && !readOnly ? statusFor(sources[0])?.retry : undefined,
      key = retry?.key ?? newKey();
    page('派发');
    pick({ host: retry?.host ?? '', preset: retry?.preset ?? '' });
    plan({
      title,
      prompt:
        sources[0] === 'release'
          ? prepareText
          : readOnly
            ? readPrompt(todosShown.filter((t) => sources.includes(t.url)))
            : acceptancePrompt(sources, key),
      key,
      sources,
      readOnly,
      back: tab,
      query,
      y: scrollY.current,
    });
    search('');
    say('');
    scroll.current?.scrollTo({ y: 0, animated: false });
  }
  function back() {
    if (!job) return;
    page(job.back);
    requestAnimationFrame(() => scroll.current?.scrollTo({ y: job.y, animated: false }));
    search(job.query);
    plan(undefined);
    reuse(false);
    prepare(undefined);
    say('');
  }
  async function act(fn: () => Promise<void>) {
    if (inFlight.current) return;
    inFlight.current = true;
    lock(true);
    say('');
    try {
      await fn();
    } catch (e) {
      say(e instanceof Error ? e.message : '操作失败，请检查原会话');
    } finally {
      lock(false);
      inFlight.current = false;
    }
  }
  useHotkeys(root, {
    '/': searchable || dispatching ? () => finder.current?.focus() : undefined,
    ...Object.fromEntries(tabs.map((name, i) => [i + 1, dispatching ? undefined : () => go(name)])),
  });
  /** 清单里的标题本身就是链接，悬停才出箭头；单独出现的链接（quiet）一直带箭头。 */
  const link = (
    label: string,
    url: string,
    { quiet = false, name = label, tail = '', lines = compact ? 3 : 1 } = {},
  ) => (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={name}
      style={{ minWidth: 0, flexShrink: 1 }}
      onPress={() => void act(() => openExternalUrl(url))}
    >
      {({ hovered }: Press) => (
        <Text
          numberOfLines={lines}
          style={{
            ...type.body,
            color: quiet ? p.sub : p.ink,
            textDecorationLine: hovered ? 'underline' : 'none',
          }}
        >
          {label}
          {!!tail && <Text style={{ color: p.muted }}>　{tail}</Text>}
          <Text style={{ color: quiet || hovered ? p.muted : 'transparent' }}> ↗</Text>
        </Text>
      )}
    </Pressable>
  );
  const glyph = (bucket: Bucket, mark: Mark = bucket === 'running' ? 'unknown' : bucket) => (
    <Glyph mark={mark} color={tone(bucket, p).mark} cut={p.bg} />
  );
  const sign = (state: string) => glyph(stateOf(state).bucket, stateOf(state).mark);
  /** 面板里的一行：标记、名称、右侧数值；能点的行带箭头。 */
  function item(
    key: string | number,
    mark: ReactNode,
    body: ReactNode,
    value: ReactNode,
    onPress?: () => void,
    label?: string,
  ) {
    const inner = (
      <>
        {mark}
        <View style={{ flex: 1, minWidth: 0 }}>{body}</View>
        {typeof value === 'string' ? <Text style={code}>{value}</Text> : value}
        {!!onPress && <Icon name="right" color={p.muted} size={12} />}
      </>
    );
    const style = {
      ...sep,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      minHeight: 36,
      paddingHorizontal: 16,
      paddingVertical: 6,
    } as const;
    return onPress ? (
      <Pressable
        key={key}
        accessibilityRole="button"
        accessibilityLabel={label}
        disabled={pending}
        onPress={onPress}
        style={({ pressed, hovered }: Press) => ({
          ...style,
          backgroundColor: pressed || hovered ? p.panel : 'transparent',
        })}
      >
        {inner}
      </Pressable>
    ) : (
      <View key={key} style={style}>
        {inner}
      </View>
    );
  }
  const note = (children: ReactNode) => (
    <Text style={{ ...muted, ...sep, paddingHorizontal: 16, paddingVertical: 12 }}>{children}</Text>
  );
  function session(t: Task, pick = false) {
    return item(
      identity(t),
      <StatusMotion bucket={t.bucket} color={tone(t.bucket, p).mark} p={p} />,
      <>
        <Text numberOfLines={compact ? 2 : 1} style={{ ...type.row, color: p.ink }}>
          {t.title}
        </Text>
        <Text numberOfLines={1} style={code}>
          {t.hostLabel || host} · {t.project || t.workspace} · {t.id}
        </Text>
      </>,
      <View style={{ ...row, gap: 6 }}>
        <Button
          label="打开会话"
          trailing="open"
          kind="ghost"
          onPress={() => open(t)}
          disabled={pending}
          p={p}
          small
        />
        {pick && (
          <Button
            label="选择会话"
            onPress={() =>
              act(async () => {
                const v = await reply.prepare(t);
                if (v.receipt) throw Error('这轮已有派发记录，请先查看原会话');
                prepare(v);
                scroll.current?.scrollTo({ y: 0, animated: false });
              })
            }
            disabled={pending}
            p={p}
            small
          />
        )}
      </View>,
    );
  }
  const missing = (part: string) => !x || x.warnings.some((w) => w.includes(part));
  const diffReady = !!(x?.base && x.head && !missing('版本差异'));
  const steady = !!x && x.services.every(aligned) && x.services.length === 3;
  /** 发布分支写在最前面，窄栏截断后仍能分清是哪一次构建。 */
  const buildRow = (r: Live['runs'][number]) => {
    const branch = /(?:release|hotfix)\/\S+/.exec(r.title)?.[0];
    return item(
      r.id,
      glyph(r.status === 'success' ? 'accepted' : r.status === 'failure' ? 'blocked' : 'unknown'),
      link(branch ?? r.title, r.id ? origin + '/actions/runs/' + r.id : origin, {
        name: r.title,
        tail: branch && r.title.replace(branch, '').trim(),
        lines: 1,
      }),
      (r.status === 'success' ? '' : (runWords[r.status] ?? r.status) + ' · ') + day(r.at),
    );
  };
  /** 没有批次记录时要说清是没有，还是这台设备看不到。 */
  const noBatch = local.value ? local.value.warning || '暂无本机发布批次' : local.error || '读取中…';
  const finished = batch?.actions.filter((a) => a.state === '已完成').length ?? 0,
    pointer = batch?.actions.find((a) => a.state !== '已完成');
  const stepBar = !!batch && (
    <View
      accessibilityRole="image"
      accessibilityLabel={'已完成 ' + finished + ' 步，共 ' + batch.actions.length + ' 步'}
      style={{ flexDirection: 'row', gap: 2, height: 8 }}
    >
      {batch.actions.map((a) => (
        <View
          key={a.key}
          style={{
            flex: 1,
            borderRadius: 2,
            backgroundColor: ['未开始', '未执行'].includes(a.state)
              ? p.strong
              : tone(stateOf(a.state).bucket, p).mark,
          }}
        />
      ))}
    </View>
  );
  // 「生产验收」的四个范围：总览里的数字和这里的筛选用同一份清单。
  const scoped: Record<string, Ticket[]> = {
    全部: issues,
    关联待发布改动: issues.filter((i) => included(i, prs)),
    ...(batch ? { [`批次 ${batch.id}`]: issues.filter((i) => included(i, new Set(batch.prs))) } : {}),
  };
  const third = { ...(two ? { flex: 1 } : {}), minWidth: 0 } as const;
  const overview = (
    <>
      <View style={{ paddingHorizontal: compact ? 14 : 20, paddingTop: 16, paddingBottom: 10 }}>
        {width > 0 && (
          <ReleaseRail x={x} ready={diffReady} ok={steady} p={p} onOpen={(only) => go('待发布', only)} />
        )}
      </View>
      {!!batch && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={'发布批次 ' + batch.id}
          onPress={() => go('发布记录')}
          style={({ pressed, hovered }: Press) => ({
            ...sep,
            ...row,
            gap: 12,
            paddingHorizontal: compact ? 14 : 20,
            paddingVertical: 10,
            backgroundColor: pressed || hovered ? p.panel : 'transparent',
          })}
        >
          <Text style={{ ...type.body, color: p.ink, fontWeight: '600' }}>批次 {batch.id}</Text>
          {sign(pointer?.state ?? '已完成')}
          <Text style={{ ...muted, color: p.sub }}>
            {pointer ? (steps[pointer.key] || pointer.key) + ' · ' + pointer.state : '全部步骤都有完成记录'}
          </Text>
          <View style={{ flexGrow: 1, flexBasis: 160 }}>{stepBar}</View>
          <Text style={code}>
            {finished}/{batch.actions.length} 步
          </Text>
          <Icon name="right" color={p.muted} size={12} />
        </Pressable>
      )}
      <View style={{ ...sep, flexDirection: two ? 'row' : 'column' }}>
        <View style={{ ...third, ...(two ? { borderRightWidth: 1, borderRightColor: p.line } : {}) }}>
          <Pane
            title="线上服务"
            note={steady ? '版本、镜像和副本都与部署声明一致' : undefined}
            p={p}
            flush
            last={two}
          >
            <View style={{ marginTop: -1 }}>
              {x?.services.map((s, j) =>
                item(
                  s.name,
                  glyph(aligned(s) ? 'accepted' : 'decision', aligned(s) ? 'accepted' : 'attention'),
                  <>
                    <Text style={text}>
                      {serviceNames[j]}
                      {/* 版本与上面的线上版本相同就不再写。 */}
                      {s.version !== x.base && <Text style={code}> {s.version || '版本未知'}</Text>}
                    </Text>
                    {!aligned(s) && (
                      <Text selectable style={{ ...type.meta, color: tone('decision', p).text }}>
                        待核对 · 部署声明 {s.declared || '未知'} · 已更新 {s.updated}/{s.total}
                        {s.digest !== s.expected
                          ? ' · 摘要不一致或缺失（' + (s.digest.slice(0, 19) || '未知') + '）'
                          : ''}
                      </Text>
                    )}
                  </>,
                  s.total ? s.ready + '/' + s.total : '—',
                ),
              )}
              {!x && note('等待集群和部署仓库数据')}
            </View>
          </Pane>
        </View>
        <View style={{ ...third, ...(two ? { borderRightWidth: 1, borderRightColor: p.line } : {}) }}>
          <Pane title="生产验收" p={p} flush last={two}>
            <View style={{ marginTop: -1 }}>
              {[
                ['未关闭的事项', missing('生产验收') ? '—' : issues.length, '全部'],
                [
                  '关联待发布改动',
                  diffReady && !missing('生产验收') ? scoped['关联待发布改动'].length : '—',
                  '关联待发布改动',
                ],
                ['飞书任务', missing('飞书') ? '—' : todos.length, '飞书'],
              ].map(([name, n, only]) =>
                item(
                  name,
                  null,
                  <Text style={text}>{name}</Text>,
                  <Text style={{ ...type.code, color: p.ink }}>{n}</Text>,
                  () => go('生产验收', String(only)),
                  `${name} ${n}`,
                ),
              )}
            </View>
          </Pane>
        </View>
        <View style={third}>
          <Pane title="最近构建" p={p} flush last>
            <View style={{ marginTop: -1 }}>
              {x?.runs.slice(0, 3).map(buildRow)}
              {!x?.runs.length && note('暂无构建记录')}
            </View>
          </Pane>
        </View>
      </View>
      {!batch && !!local.value?.warning && note('发布批次：' + noBatch)}
    </>
  );
  const chips = (names: { key: string; n?: number }[], right?: ReactNode) => (
    <View style={{ ...row, gap: 6, paddingHorizontal: 12, paddingVertical: 8 }}>
      {names.map(({ key, n }) => (
        <Chip
          key={key}
          label={key}
          text={n === undefined ? key : key + ' ' + n}
          active={kind === key}
          disabled={pending}
          onPress={() => {
            filter(key);
            show(30);
          }}
          p={p}
        />
      ))}
      <View style={{ flex: 1 }} />
      {right}
    </View>
  );
  /** 清单里的一行：编号、标题、右侧附加信息；窄屏把编号和附加信息排到标题下面。 */
  const entry = (key: string | number, number: string, title: ReactNode, extra: ReactNode) =>
    compact ? (
      <View key={key} style={{ ...sep, gap: 4, paddingHorizontal: 14, paddingVertical: 9 }}>
        {title}
        <View style={{ ...row, columnGap: 12, rowGap: 2 }}>
          <Text style={code}>{number}</Text>
          {extra}
        </View>
      </View>
    ) : (
      <View
        key={key}
        style={{
          ...sep,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
          minHeight: 36,
          paddingLeft: 16,
          paddingRight: 10,
          paddingVertical: 4,
        }}
      >
        <Text style={{ ...code, width: 72 }}>{number}</Text>
        <View style={{ flex: 1, minWidth: 0, flexDirection: 'row' }}>{title}</View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flexShrink: 0 }}>{extra}</View>
      </View>
    );
  const rest = (total: number) => (
    <>
      {!total && note(query ? '没有匹配的记录，换个关键词试试。' : '没有记录。')}
      {total > limit && (
        <View style={{ ...sep, padding: 8 }}>
          <Button
            label="再显示 30 条"
            trailing="down"
            kind="ghost"
            onPress={() => show(limit + 30)}
            disabled={pending}
            p={p}
            small
          />
        </View>
      )}
    </>
  );
  const changesShown = changes.filter(
    (c) => (kind === '全部' || kind === c.kind) && matches(c.title + ' ' + c.sha + ' #' + c.pr),
  );
  const pendingList = (
    <>
      {chips(
        [
          { key: '全部', n: changes.length },
          ...kindNames.map((key) => ({ key, n: changes.filter((c) => c.kind === key).length })),
        ],
        <>
          <Text style={muted}>按标题推断分类，可能漏掉迁移；正式范围以决定单为准</Text>
          {diffReady && link('GitHub 对比', origin + '/compare/' + x.base + '...' + x.head, { quiet: true })}
        </>,
      )}
      {changesShown.slice(0, limit).map((c) =>
        entry(
          c.sha,
          c.sha.slice(0, 9),
          link(c.title.replace(/\s*\(#\d+\)$/, ''), origin + (c.pr ? '/pull/' + c.pr : '/commit/' + c.sha)),
          <>
            {c.kind === '数据库相关' && (
              <Tag text="数据库相关" color={tone('decision', p).text} wash={tone('decision', p).wash} p={p} />
            )}
            {c.pr
              ? issues
                  .filter((i) => i.refs.includes(c.pr))
                  .map((t) => <View key={t.number}>{link('验收 #' + t.number, t.url, { quiet: true })}</View>)
              : null}
            {!!c.pr && <Text style={code}>#{c.pr}</Text>}
          </>,
        ),
      )}
      {rest(changesShown.length)}
    </>
  );
  const feishu = kind === '飞书',
    tickets = (scoped[kind] ?? []).filter((t) =>
      matches(t.title + ' #' + t.number + ' ' + t.labels.join(' ')),
    ),
    todosShown = todos.filter((t) => matches(t.title));
  const linked = (i: Ticket) =>
    todos.filter((t) =>
      new RegExp('#' + i.number + '(?![0-9])|/issues/' + i.number + '(?![0-9])').test(t.title),
    );
  /** 标题开头的来源 PR 挪到右侧，还没上线的单独标出。 */
  function origins(i: Ticket) {
    const full = i.title.replace(/^生产验收\s*[：:·]\s*/, ''),
      title = full.replace(/^(?:#\d+\s+)+/, ''),
      named = [...full.slice(0, full.length - title.length).matchAll(/\d+/g)].map((m) => Number(m[0])),
      waiting = diffReady ? i.refs.filter((n) => prs.has(n)) : [];
    return { title, waiting, others: named.filter((n) => !waiting.includes(n)) };
  }
  const numbers = (list: number[]) =>
    list
      .slice(0, 3)
      .map((n) => '#' + n)
      .join(' ') + (list.length > 3 ? ` 等 ${list.length} 个` : '');
  const batchUrls = [...new Set((feishu ? todosShown : tickets).map((t) => t.url))].filter((url) => {
    const status = statusFor(url);
    return url && !status?.busy && !status?.awaitingSync && status?.state !== 'uncertain';
  });
  const unavailable = live.busy || !!live.error || missing(feishu ? '飞书' : '生产验收');
  const acceptance = (
    <>
      {chips([
        ...Object.entries(scoped).map(([key, list]) => ({ key, n: list.length })),
        { key: '飞书', n: todos.length },
      ])}
      <View style={{ ...row, paddingHorizontal: 16, paddingVertical: 10 }}>
        <Button
          label={(feishu ? '全部核查 ' : '全部验收 ') + batchUrls.length + ' 项'}
          icon="checks"
          disabled={pending || unavailable || !batchUrls.length}
          onPress={() =>
            begin(
              (feishu ? '飞书核查' : '生产验收') + ' · ' + kind + ' · ' + batchUrls.length + ' 项',
              batchUrls,
              feishu,
            )
          }
          p={p}
        />
        <Text style={{ ...muted, flexShrink: 1 }}>
          当前筛选 · 新建一个会话 · {feishu ? '只读核查' : '先核对线上版本，未上线的跳过'}
          {batchUrls.length < (feishu ? todosShown : tickets).length
            ? ' · 已排除重复、处理中或送达待核对项'
            : ''}
        </Text>
      </View>
      {feishu
        ? todosShown.slice(0, limit).map((t) =>
            entry(
              t.url,
              '飞书',
              <View style={{ flex: 1 }}>
                {link(t.title, t.url)}
                <DispatchStatus status={statusFor(t.url)} p={p} open={openMade} />
              </View>,
              !!t.due && <Text style={code}>截止 {day(t.due)}</Text>,
            ),
          )
        : tickets.slice(0, limit).map((i) => {
            const { title, others, waiting } = origins(i);
            const dispatch = statusFor(i.url);
            return entry(
              i.number,
              '#' + i.number,
              <View style={{ flex: 1, minWidth: 0 }}>
                {link(title, i.url)}
                <DispatchStatus status={dispatch} p={p} open={openMade} />
              </View>,
              <>
                {i.labels
                  .filter((l) => l !== '生产验收')
                  .map((l) => (
                    <Tag key={l} text={l.replace(/^验收：/, '')} p={p} />
                  ))}
                {linked(i).map((t) => (
                  <View key={t.url}>{link('飞书', t.url, { quiet: true, name: '飞书 · ' + t.title })}</View>
                ))}
                {!!others.length && <Text style={code}>{numbers(others)}</Text>}
                {!!waiting.length && <Text style={{ ...code, color: p.sub }}>待发布 {numbers(waiting)}</Text>}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={'派发执行验收 #' + i.number}
                  disabled={pending || dispatch?.busy}
                  style={{ paddingVertical: 4, paddingHorizontal: 6 }}
                  onPress={() => begin('生产验收 #' + i.number, [i.url])}
                >
                  {({ hovered }: Press) => (
                    <Text style={{ ...type.meta, color: hovered ? p.ink : p.muted }}>
                      {dispatch?.busy
                        ? dispatch.state === 'sent'
                          ? '验收中'
                          : '派发中'
                        : dispatch?.state === 'failed'
                          ? '重试'
                          : dispatch
                            ? '再次派发'
                            : '派发执行验收'}
                    </Text>
                  )}
                </Pressable>
              </>,
            );
          })}
      {rest((feishu ? todosShown : tickets).length)}
    </>
  );
  const lines = (list: string[]) =>
    list.map((s, n) => (
      <Text key={n} style={text}>
        {s}
      </Text>
    ));
  const papers = batch && (
    <View style={{ padding: 16, gap: 22 }}>
      <Section title="Test 验证" p={p} gap={4}>
        {batch.tests.length ? lines(batch.tests) : <Text style={muted}>没有可读的测试记录</Text>}
      </Section>
      <Section title="发布决定单" p={p} gap={6}>
        <LongText
          key={batch.id}
          id={'decision.' + batch.id}
          text={batch.decision || '尚未生成决定单'}
          p={p}
        />
        <Text style={muted}>
          仅展示记录。材料变更后，原同意失效。请在原发布会话核对最新决定单并明确回复。
        </Text>
      </Section>
      <Section title="告警快照" p={p} gap={4}>
        <Text style={text}>{batch.alarms}</Text>
      </Section>
      <Section title="学员体验与次日复查" p={p} gap={4}>
        {batch.learners.length ? lines(batch.learners) : <Text style={muted}>暂无学员统计</Text>}
      </Section>
      <Section title="结果单与遗留事项" p={p} gap={6}>
        <LongText
          key={batch.id}
          id={'result.' + batch.id}
          text={batch.result || '暂无结果单，不能确认完成'}
          p={p}
        />
      </Section>
    </View>
  );
  const timeline = batch && (
    <Pane title="执行与验收" note={finished + ' / ' + batch.actions.length + ' 步完成'} p={p} last={two}>
      <View style={{ gap: 12 }}>
        {stepBar}
        <View>
          {batch.actions.map((a, i) => (
            <View key={a.key} style={{ flexDirection: 'row', gap: 10 }}>
              {i < batch.actions.length - 1 && (
                <View
                  style={{
                    position: 'absolute',
                    left: 6.5,
                    top: 21,
                    bottom: -3,
                    width: 1,
                    backgroundColor: p.strong,
                  }}
                />
              )}
              <View style={{ width: 14, height: 24, justifyContent: 'center' }}>{sign(a.state)}</View>
              <View style={{ flex: 1, minWidth: 0, paddingBottom: 6 }}>
                <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center', minHeight: 24 }}>
                  <Text
                    style={{
                      ...text,
                      flex: 1,
                      color: ['未开始', '未执行'].includes(a.state) ? p.muted : p.ink,
                    }}
                  >
                    {steps[a.key] || a.key}
                  </Text>
                  {/* 已完成由标记表达，只写需要留意的状态。 */}
                  {a.state !== '已完成' && (
                    <Text
                      style={{
                        ...type.meta,
                        color: states[a.state] ? tone(stateOf(a.state).bucket, p).text : p.muted,
                      }}
                    >
                      {a.state}
                    </Text>
                  )}
                </View>
                {!!a.note && (
                  <Text selectable style={muted}>
                    {a.note}
                  </Text>
                )}
                {!!a.at && <Text style={code}>{a.at}</Text>}
              </View>
            </View>
          ))}
        </View>
      </View>
    </Pane>
  );
  const records = (
    <>
      {batches.length > 1 && (
        <View
          style={{
            ...row,
            gap: 6,
            paddingHorizontal: 12,
            paddingVertical: 8,
            borderBottomWidth: 1,
            borderBottomColor: p.line,
          }}
        >
          {batches.map((b) => (
            <Chip
              key={b.id}
              label={b.id}
              text={b.id + ' ' + b.stage}
              active={b.id === batch?.id}
              disabled={pending}
              // 最新一批不记编号，以后出了新批次会跟着换过去。
              onPress={() => select(b.id === batches[0].id ? '' : b.id)}
              p={p}
            />
          ))}
        </View>
      )}
      {batch ? (
        <>
          <View style={{ padding: 16, gap: 6, borderBottomWidth: 1, borderBottomColor: p.line }}>
            <View style={{ ...row, gap: 10 }}>
              <Text
                accessibilityRole="header"
                style={{ ...mono, color: p.ink, fontSize: 18, lineHeight: 26, fontWeight: '600' }}
              >
                {batch.id}
              </Text>
              <Text style={{ ...type.body, color: p.sub, flexGrow: 1 }}>{batch.stage}</Text>
              <Button
                label="核对本批验收项"
                trailing="right"
                onPress={() => go('生产验收', '批次 ' + batch.id)}
                disabled={pending}
                p={p}
                small
              />
            </View>
            <Text selectable style={code}>
              基线 {batch.baseline || '未记录'} → 候选 {batch.candidate}
            </Text>
            {!!batch.warning && (
              <Notice kind="decision" p={p}>
                {batch.warning}
              </Notice>
            )}
          </View>
          {two ? (
            <View style={{ flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: p.line }}>
              <View style={{ flex: 2, minWidth: 0, borderRightWidth: 1, borderRightColor: p.line }}>
                {timeline}
              </View>
              <View style={{ flex: 3, minWidth: 0 }}>{papers}</View>
            </View>
          ) : (
            <>
              {timeline}
              <View style={{ borderBottomWidth: 1, borderBottomColor: p.line }}>{papers}</View>
            </>
          )}
        </>
      ) : (
        <Pane title="发布批次" p={p}>
          <Text style={muted}>{noBatch}</Text>
        </Pane>
      )}
      {!!sessions.length && (
        <Pane title="发布会话" note="按标题和工作区匹配；批准或退回请回原会话" p={p} flush>
          <View style={{ marginTop: -1 }}>{sessions.map((t) => session(t))}</View>
        </Pane>
      )}
      <Pane title="构建" p={p} flush last>
        <View style={{ marginTop: -1 }}>
          {x?.runs.map(buildRow)}
          {!x?.runs.length && note('暂无构建记录')}
        </View>
      </Pane>
    </>
  );
  const options = suitable
    .filter((t) => matches([t.hostLabel, t.project, t.workspace, t.title].join(' ')))
    .sort(
      (a, b) => Number(/botlearn-course/.test(b.workspace)) - Number(/botlearn-course/.test(a.workspace)),
    );
  const searchBox = (placeholder: string) => (
    <SearchBox
      input={finder}
      label="搜索"
      placeholder={placeholder}
      value={query}
      onChange={(s) => {
        search(s);
        show(30);
      }}
      disabled={pending}
      p={p}
      narrow={compact}
    />
  );
  const releaseJob = job?.sources[0] === 'release';
  const availableUrls = new Set((job?.readOnly ? todos : tickets).map((t) => t.url));
  const jobBlocked =
    pending ||
    (releaseJob
      ? release?.state === 'sending'
      : unavailable || !!job?.sources.some((url) => statusFor(url)?.busy || !availableUrls.has(url)));
  const sending = job && (
    <>
      <View style={{ padding: 16, gap: 12 }}>
        <Text accessibilityRole="header" style={{ ...type.heading, color: p.ink }}>
          确认派发范围
        </Text>
        <Text
          selectable
          style={{
            ...text,
            padding: 12,
            borderRadius: 7,
            backgroundColor: p.panel,
            borderWidth: 1,
            borderColor: p.line,
          }}
        >
          {job.prompt}
        </Text>
        <Notice kind="decision" p={p}>
          {releaseJob
            ? '派发会使用该 Agent 的额度，准备发布可能运行 Test 和模型练习。这里不批准生产操作。'
            : job.readOnly
              ? '使用 Agent 额度，只读核查飞书事项。'
              : scopeNotice}
        </Notice>
        <Segmented
          items={[
            { key: 'new', text: '新建会话' },
            { key: 'existing', text: '已有会话' },
          ]}
          value={existing ? 'existing' : 'new'}
          onChange={(way) => {
            reuse(way === 'existing');
            prepare(undefined);
            search('');
            say('');
          }}
          disabled={pending}
          p={p}
        />
        {jobBlocked && !pending && (
          <Text style={muted}>正在同步、派发或清单已变化，请稍后重试或返回核对。</Text>
        )}
        {existing && job.prompt.length > 12000 && (
          <Text style={muted}>已有会话最多发送 12000 字，请新建会话或缩小范围。</Text>
        )}
        {!existing ? (
          <LaunchForm
            p={p}
            launch={launch}
            project={project}
            job={job}
            pending={jobBlocked}
            picked={picked}
            onPick={(change) => pick((old) => ({ ...old, ...change }))}
            start={(site, preset) => {
              if (
                dispatches.launch(
                  job.sources,
                  launch,
                  site,
                  preset,
                  job,
                  releaseJob || job.readOnly ? [] : job.sources,
                )
              )
                back();
            }}
          />
        ) : target ? (
          <>
            <Text style={text}>
              目标 · {target.task.hostLabel} · {target.task.title} · {target.task.id}
            </Text>
            <View style={row}>
              <Button
                label="确认发送给 Agent"
                kind="primary"
                onPress={() => {
                  dispatches.send(
                    job.sources,
                    reply,
                    target,
                    job.prompt,
                    releaseJob || job.readOnly ? undefined : { token: job.key, urls: job.sources },
                  );
                  back();
                }}
                disabled={jobBlocked || job.prompt.length > 12000}
                p={p}
              />
              <Button label="重新选择" onPress={() => prepare(undefined)} disabled={pending} p={p} />
            </View>
          </>
        ) : (
          <>
            <View style={{ flexDirection: 'row' }}>{searchBox('搜索设备、项目、会话')}</View>
            <Text style={muted}>
              {options.length ? '选择有项目权限的会话。' : '没有匹配的可用会话，请在项目中打开会话后重试。'}
            </Text>
          </>
        )}
      </View>
      {existing && !target && options.map((t) => session(t, true))}
      {!existing && job.prompt === prepareText && !!releases.length && (
        <View style={sep}>
          <Pane title="已有的发布会话" note="还没收尾的，回原会话继续" p={p} flush last>
            <View style={{ marginTop: -1 }}>{releases.map((t) => session(t))}</View>
          </Pane>
        </View>
      )}
    </>
  );
  const status = (
    <PageStatus
      p={p}
      narrow={compact}
      busy={live.busy || local.busy}
      sources={[
        {
          key: 'live',
          label: '线上版本、主线与验收事项',
          level: live.error ? 'error' : live.busy ? 'busy' : 'ok',
          word: live.error ? '读取失败' : live.busy ? '同步中' : '已同步',
        },
        {
          key: 'files',
          label: '发布批次 · ' + host,
          level: local.error ? 'error' : local.busy ? 'busy' : 'ok',
          word: local.error
            ? '读取失败'
            : local.busy
              ? '读取中'
              : batches.length
                ? batches.length + ' 个'
                : '没有记录',
          note: batches.length ? undefined : local.value?.warning || undefined,
        },
      ]}
      word={problems.length ? '部分数据缺失' : undefined}
      at={x?.at}
      onRefresh={() => refresh((n) => n + 1)}
      disabled={live.busy || pending}
      keys={keys}
      notes={[
        '确认派发后可执行专用账号验收。发布需在原会话批准，记录验收或关闭事项请到统一待办。',
        '验收事项按 Issue 正文里的来源 PR 关联，匹配一项就列出，是否已上线需核对。飞书按项目、关键词和编号匹配。',
        '构建成功不代表生产验收通过，线上版本以集群为准。',
      ]}
    />
  );
  return (
    <View ref={root} nativeID="wb-prod" onLayout={onWidth} style={{ flex: 1, backgroundColor: p.bg }}>
      <Sheet p={p} scope="wb-prod" />
      {web && status}
      <Toolbar
        p={p}
        narrow={compact && !dispatching}
        tabs={
          dispatching ? (
            <Text style={{ ...type.heading, color: p.ink, height: 32, lineHeight: 32 }}>派发给 Agent</Text>
          ) : (
            <Segmented
              items={tabs.map((key) => ({
                key,
                text: key,
                count:
                  key === '待发布' && diffReady
                    ? x.ahead
                    : key === '生产验收' && !missing('生产验收')
                      ? issues.length
                      : undefined,
              }))}
              value={tab}
              onChange={(name) => go(name)}
              p={p}
            />
          )
        }
      >
        {searchable && searchBox(tab === '待发布' ? '搜索标题或编号' : '搜索标题、编号或标签')}
        {dispatching ? (
          <Button label="取消" onPress={back} disabled={pending} p={p} />
        ) : (
          <Button
            label="准备下一次发布"
            icon="rocket"
            kind="primary"
            onPress={() => begin('生产发布准备 ' + day(Date.now()))}
            disabled={pending || release?.state === 'sending'}
            p={p}
          />
        )}
        {!web && status}
      </Toolbar>
      <RememberedScroll
        id="prod"
        scroller={scroll}
        onScroll={(event) => {
          scrollY.current = event.nativeEvent.contentOffset.y;
        }}
        style={{ flex: 1 }}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          gap: 10,
          padding: compact ? 12 : 16,
          paddingBottom: 40,
          width: '100%',
          maxWidth: dispatching ? 860 : 1480,
          alignSelf: 'center',
        }}
      >
        {!!problems.length && (
          <Notice kind="decision" p={p}>
            {problems.join(' · ')}。缺少数据的项目请在来源核对。
          </Notice>
        )}
        {!dispatching && release && (
          <View style={row}>
            <Text style={muted}>发布准备</Text>
            <DispatchStatus status={release} p={p} open={openMade} />
          </View>
        )}
        {!!message && (
          <Notice kind="running" p={p} alert>
            {message}
          </Notice>
        )}
        <View
          testID="prod-frame"
          style={{
            borderWidth: 1,
            borderColor: p.line,
            borderRadius: 10,
            overflow: 'hidden',
            backgroundColor: p.bg,
          }}
        >
          {tab === '总览' && overview}
          {tab === '待发布' && pendingList}
          {tab === '生产验收' && acceptance}
          {tab === '发布记录' && records}
          {dispatching && sending}
        </View>
      </RememberedScroll>
    </View>
  );
}
