import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, Text, View, type TextInput } from 'react-native';
import { useRpc } from '@getpaseo/plugin/client';
import {
  ages,
  describeGroup,
  lanes,
  matches,
  plansRead,
  plansWrite,
  stages,
  type Group,
  type Plan,
} from '../shared/inbox-desk';
import type { Item } from '../shared/inbox';
import type { Bucket } from '../shared/model';
import { Glyph, Icon, type IconName, type Mark } from './icons';
import { revealActiveRow } from './task-row';
import { tone, type, type Palette } from './theme';
import {
  Button,
  Chip,
  Empty,
  Hint,
  IconButton,
  NavRow,
  NavTitle,
  Notice,
  SearchBox,
  Section,
  selectedState,
  Sheet,
  StatusBar,
  sticky,
  useHotkeys,
  useOwnWidth,
  type Press,
} from './ui';

type Props = {
  p: Palette;
  groups: Item[][];
  now: Date;
  busy: boolean;
  form: ReactNode;
  /** 右侧不是某条事项时的名称，例如“验收记录”。 */
  place?: string;
  notice: ReactNode;
  sync: string;
  history: () => void;
  refresh: () => void;
  /** shown：界面上已经显示的标题，相同时卡片不再重复。 */
  card: (i: Item, shown?: string) => ReactNode;
  dispatch: (items: Item[]) => void;
  disabled: (i: Item) => boolean;
};
const row = { flexDirection: 'row', alignItems: 'center', gap: 8 } as const;
const wrap = { ...row, flexWrap: 'wrap' } as const;
const views = [
  ['今日关注', 'star'],
  ['验收看板', 'board'],
  ['全部事项', 'list'],
] as const satisfies readonly (readonly [string, IconName])[];
/** 每条泳道沿用会话状态的标记和颜色，两个页面里同一种颜色意思相同。 */
const faces: Record<string, { bucket: Bucket; mark: Mark }> = {
  需要我处理: { bucket: 'decision', mark: 'decision' },
  待验证: { bucket: 'review', mark: 'review' },
  等外部: { bucket: 'unknown', mark: 'unknown' },
  到期复查: { bucket: 'blocked', mark: 'overdue' },
  已延后: { bucket: 'unknown', mark: 'overdue' },
};
const face = (lane: string) => faces[lane] ?? { bucket: 'unknown', mark: 'unknown' };
/** 要用户动手的事项与收件箱用同一个图标，不和待决定混在一起。 */
const groupFace = (g: Group): { bucket: Bucket; mark: Mark } =>
  g.lane === '需要我处理' && g.status === '待你操作' ? { bucket: 'action', mark: 'action' } : face(g.lane);
const sourceLabel = (i: Item) => i.source + (i.source === 'GitHub' ? ' #' + i.id.split('#').pop() : '');
const shortDate = (stamp: number) => {
  const d = new Date(stamp);
  return d.getMonth() + 1 + '月' + d.getDate() + '日';
};
const nav = [...views.map(([name]) => name), ...lanes, '已延后', '暂缓与备选'];
function rank(g: Group) {
  return g.urgent ? 0 : g.focus ? 1 : g.age === '今天到期' ? 2 : g.waiting ? 5 : g.stage ? 3 : 4;
}
export function InboxDesk({
  p,
  groups,
  now,
  busy,
  form,
  place,
  notice,
  sync,
  history,
  refresh,
  card,
  dispatch,
  disabled,
}: Props) {
  const read = useRpc(plansRead),
    write = useRpc(plansWrite);
  const [plans, setPlans] = useState(new Map<string, Plan>()),
    [problem, setProblem] = useState(''),
    [saving, setSaving] = useState(false);
  const [view, setView] = useState('今日关注'),
    [source, setSource] = useState('全部来源'),
    [project, setProject] = useState(''),
    [query, setQuery] = useState('');
  const [chosen, choose] = useState(''),
    [filters, showFilters] = useState(false),
    [limit, setLimit] = useState(40);
  const [checked, check] = useState<string[]>([]),
    [batch, setBatch] = useState(false),
    [age, setAge] = useState(''),
    [stage, setStage] = useState('');
  const root = useRef<View>(null),
    search = useRef<TextInput>(null),
    [width, onWidth] = useOwnWidth(root);
  const list = useRef<ScrollView>(null),
    detail = useRef<ScrollView>(null),
    version = useRef(0);
  const wide = width >= 1080,
    compact = width < 860,
    board = view === '验收看板',
    locked = saving || busy || !!form;
  async function load() {
    const n = ++version.current;
    try {
      const all: Plan[] = [];
      for (;;) {
        const page = await read({ offset: all.length });
        all.push(...page);
        if (page.length < 10) break;
      }
      if (n === version.current) {
        setPlans(new Map(all.map((x) => [x.id, x])));
        setProblem('');
      }
    } catch {
      if (n === version.current) setProblem('本地安排加载失败，请刷新重试');
    }
  }
  useEffect(() => {
    void load();
    return () => {
      version.current++;
    };
  }, [read, now]);
  const rows = useMemo(
    () =>
      groups
        .map((g) => describeGroup(g, now, plans))
        .sort((a, b) => rank(a) - rank(b) || (b.due || 0) - (a.due || 0)),
    [groups, now, plans],
  );
  const counts = new Map<string, number>();
  const scope = rows.filter(
    (g) =>
      (source === '全部来源' || g.items.some((i) => i.source === source)) &&
      g.items.some((i) =>
        [i.title, i.id, i.project, ...i.tags].join(' ').toLowerCase().includes(query.trim().toLowerCase()),
      ),
  );
  for (const g of scope) counts.set(g.project, (counts.get(g.project) || 0) + 1);
  const projects = [...counts].sort((a, b) => b[1] - a[1]);
  const current = scope.filter((g) => !project || g.project === project);
  const suggested = current.filter((g) => g.today && !g.urgent && !g.focus && !g.age);
  const today = current
    .filter((g) => g.urgent || g.focus || (g.today && !!g.age))
    .concat(suggested.slice(0, 5));
  const count = (name: string) =>
    name === '今日关注' ? today.length : current.filter((g) => matches(g, name)).length;
  const pool = view === '今日关注' ? today : current.filter((g) => matches(g, view));
  const visible = pool.filter((g) => (!age || g.age === age) && (!stage || g.stage === stage));
  const selected = visible.find((g) => g.key === chosen) ?? (!compact && !board ? visible[0] : undefined);

  const targets = visible.filter((g) => checked.includes(g.key));
  const external = targets.flatMap((g) => g.items.filter((i) => i.source !== 'Paseo'));
  const muted = { ...type.meta, color: p.muted };
  const position = selected ? visible.findIndex((g) => g.key === selected.key) : -1;
  function clear() {
    choose('');
    check([]);
    setBatch(false);
    setLimit(40);
    setAge('');
    setStage('');
    list.current?.scrollTo({ y: 0, animated: false });
  }
  function go(name: string) {
    clear();
    setView(name);
    showFilters(false);
  }
  useEffect(() => {
    detail.current?.scrollTo({ y: 0, animated: false });
  }, [selected?.key, form ? 1 : 0]);
  async function arrange(gs: Group[], kind: Plan['kind'] | '恢复', days = 1) {
    if (!gs.length || saving || gs.length > 20) return;
    const ids = [...new Set(gs.map((g) => g.schedule?.id || g.key))];
    const until = new Date();
    if (kind === '关注') until.setHours(24, 0, 0, 0);
    else until.setDate(until.getDate() + days);
    setSaving(true);
    version.current++;
    try {
      await write({ ids, kind, until: until.getTime() });
      await load();
      check([]);
      setBatch(false);
    } catch {
      setProblem('本地安排没有保存，请刷新后重试');
    } finally {
      setSaving(false);
    }
  }
  const side = !!form || (!!selected && !batch);
  function step(delta: number) {
    const next = visible[position + delta];
    if (!next || locked) return;
    if (position + delta >= limit) setLimit(limit + 40);
    choose(next.key);
    setTimeout(() => revealActiveRow(root.current), 60);
  }
  // 宽屏看板按列排布，没有唯一的上下顺序。
  const ordered = !board || compact,
    walking = ordered && !batch && !form && (!compact || !!selected);
  useHotkeys(root, {
    j: walking ? () => step(1) : undefined,
    k: walking ? () => step(-1) : undefined,
    '/': compact && side ? undefined : () => search.current?.focus(),
    Escape: !form && chosen && (compact || board) ? () => choose('') : undefined,
  });
  const menu = (text: string, n: number, active: boolean, fn: () => void, mark: ReactNode) => (
    <NavRow
      key={text}
      label={text}
      text={text}
      count={n}
      active={active}
      dim={!n}
      disabled={locked}
      onPress={fn}
      p={p}
      mark={mark}
    />
  );
  const sign = (name: string, dim: boolean) => (
    <Glyph mark={face(name).mark} color={dim ? p.faint : tone(face(name).bucket, p).mark} cut={p.panel} />
  );
  const projectMenu = (
    <>
      <NavTitle p={p}>项目</NavTitle>
      {menu(
        '全部项目',
        scope.length,
        !project,
        () => {
          setProject('');
          go('全部事项');
        },
        <Icon name="folder" color={p.muted} size={13} />,
      )}
      {projects.map(([name, n]) =>
        menu(
          name,
          n,
          project === name,
          () => {
            setProject(name);
            go('全部事项');
          },
          <Icon name="folder" color={p.muted} size={13} />,
        ),
      )}
    </>
  );
  const sources = ['全部来源', 'GitHub', '飞书', 'Paseo'].map((s) => (
    <Chip
      key={s}
      text={s}
      active={source === s}
      disabled={locked}
      onPress={() => {
        setSource(s);
        clear();
      }}
      p={p}
    />
  ));
  function line(g: Group, asCard = false) {
    const marked = checked.includes(g.key),
      active = batch ? marked : selected?.key === g.key,
      color = tone(groupFace(g).bucket, p);
    const hint =
      g.paused && g.schedule
        ? shortDate(g.schedule.until) + ' 恢复'
        : g.due
          ? g.age === '今天到期'
            ? '今天到期'
            : (g.age ? '逾期 · ' : '') + shortDate(g.due)
          : '';
    const due = !!hint && (
      <Text style={{ ...type.code, color: g.age && !g.paused ? tone('blocked', p).text : p.muted }}>{hint}</Text>
    );
    return (
      <Pressable
        testID="task-row"
        accessibilityRole="button"
        accessibilityLabel={g.title}
        {...selectedState(active)}
        key={g.key}
        disabled={locked}
        onPress={() => {
          if (batch) {
            if (!marked && checked.length >= 20) return;
            check(marked ? checked.filter((k) => k !== g.key) : [...checked, g.key]);
          } else choose(g.key);
        }}
        style={({ pressed, hovered }: Press) => ({
          flexDirection: 'row',
          gap: 10,
          ...(asCard
            ? {
                borderWidth: 1,
                borderRadius: 7,
                borderColor: active ? p.ink : p.line,
                paddingHorizontal: 11,
                paddingVertical: 9,
              }
            : {
                borderBottomWidth: 1,
                borderBottomColor: p.line,
                paddingLeft: 16,
                paddingRight: 14,
                paddingVertical: 11,
              }),
          backgroundColor: active ? p.raised : pressed || hovered ? p.panel : 'transparent',
        })}
      >
        {active && !asCard && (
          <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 2, backgroundColor: p.ink }} />
        )}
        <View style={{ width: 14, height: 21, justifyContent: 'center' }}>
          {batch ? (
            <View
              style={{
                width: 14,
                height: 14,
                borderRadius: 3,
                borderWidth: 1.5,
                borderColor: marked ? p.ink : p.muted,
                backgroundColor: marked ? p.ink : 'transparent',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {marked && <Icon name="check" color={p.bg} size={10} />}
            </View>
          ) : (
            <Glyph mark={groupFace(g).mark} color={color.mark} cut={p.bg} />
          )}
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Text numberOfLines={asCard ? 3 : 2} style={{ ...type.row, color: p.ink, flex: 1, minWidth: 0 }}>
              {g.title}
            </Text>
            {g.focus && (
              <View style={{ height: 21, justifyContent: 'center' }}>
                <Icon name="star" color={p.sub} size={13} />
              </View>
            )}
            {!asCard && <View style={{ height: 21, justifyContent: 'center' }}>{due}</View>}
          </View>
          <Text numberOfLines={1} style={{ ...type.code, color: p.muted }}>
            {[asCard ? '' : g.status, g.project, ...g.items.map(sourceLabel)].filter(Boolean).join(' · ')}
          </Text>
          {asCard && due}
        </View>
      </Pressable>
    );
  }
  function info(g: Group) {
    const color = tone(groupFace(g).bucket, p);
    const events = g.items
      .flatMap((i) => [
        {
          at: i.source === 'GitHub' ? i.revision : i.created || '',
          label: i.source + (i.source === '飞书' ? ' 创建' : ' 更新'),
          due: false,
        },
        { at: i.due, label: '飞书截止', due: true },
      ])
      .filter((e) => Number.isFinite(Date.parse(e.at)))
      .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
    return (
      <>
        <View style={{ gap: 8 }}>
          <View style={{ ...wrap, gap: 7 }}>
            <Glyph mark={groupFace(g).mark} color={color.mark} cut={p.bg} />
            <Text style={{ color: color.text, fontSize: 12.5, lineHeight: 18, fontWeight: '600' }}>
              {[...new Set([g.status, g.age, g.stage].filter(Boolean))].join(' · ')}
            </Text>
          </View>
          <Text accessibilityRole="header" selectable style={{ ...type.title, color: p.ink }}>
            {g.title}
          </Text>
        </View>
        <View style={{ borderWidth: 1, borderColor: p.strong, borderRadius: 8 }}>
          <View style={{ paddingHorizontal: 14, paddingVertical: 12, gap: 2 }}>
            <Text style={{ color: p.sub, fontSize: 12.5, lineHeight: 18, fontWeight: '600' }}>下一步</Text>
            <Text style={{ ...type.body, color: p.ink }}>{g.action}</Text>
            {g.paused && <Text style={muted}>{new Date(g.schedule!.until).toLocaleString()} 恢复提醒</Text>}
          </View>
          <View style={{ ...wrap, padding: 10, borderTopWidth: 1, borderTopColor: p.line }}>
            <Button
              label={g.focus ? '取消关注' : '加入今日关注'}
              icon="star"
              onPress={() => arrange([g], g.focus ? '恢复' : '关注')}
              disabled={locked}
              p={p}
              small
            />
            {!g.urgent && (
              <Button
                label={g.paused ? '恢复提醒' : '延后 1 天'}
                icon="clock"
                onPress={() => arrange([g], g.paused ? '恢复' : '延后')}
                disabled={locked}
                p={p}
                small
              />
            )}
            <Text style={{ ...muted, paddingLeft: 4 }}>只影响本工作台，原截止日期不变</Text>
          </View>
        </View>
        <Section
          title={g.items.length > 1 ? '关联事项 · ' + g.items.length + ' 条来源记录' : '来源与操作'}
          p={p}
        >
          {g.items.length > 1 && <Text style={muted}>按标题与编号关联，请核对原文。各来源单独操作。</Text>}
          {g.items.map((i) => (
            <View key={i.id} style={{ paddingTop: 12, borderTopWidth: 1, borderTopColor: p.line }}>
              {card(i, g.title)}
            </View>
          ))}
        </Section>
        {events.length > 0 && (
          <Section title="时间线" p={p} gap={4}>
            {events.map((e, j) => (
              <View key={j} style={{ flexDirection: 'row', gap: 10, height: 28 }}>
                <View style={{ width: 14, alignItems: 'center' }}>
                  <View style={{ width: 1, height: 10, backgroundColor: j ? p.strong : 'transparent' }} />
                  <View
                    style={{
                      width: 7,
                      height: 7,
                      borderRadius: 4,
                      borderWidth: 1.5,
                      borderColor: e.due && g.age ? tone('blocked', p).mark : p.muted,
                    }}
                  />
                  <View
                    style={{
                      width: 1,
                      flex: 1,
                      backgroundColor: j < events.length - 1 ? p.strong : 'transparent',
                    }}
                  />
                </View>
                <Text style={{ ...type.code, lineHeight: 28, color: p.muted, width: 84 }}>
                  {new Date(e.at).toLocaleDateString()}
                </Text>
                <Text numberOfLines={1} style={{ ...type.meta, lineHeight: 28, color: p.sub, flex: 1 }}>
                  {e.label}
                </Text>
              </View>
            ))}
          </Section>
        )}
      </>
    );
  }
  const actions = (
    <View style={{ ...row, gap: 4, marginLeft: 'auto', flexShrink: 1, minWidth: 0 }}>
      <Text numberOfLines={1} style={{ ...type.code, color: p.muted, flexShrink: 1, marginRight: 4 }}>
        {sync}
      </Text>
      <Button label="验收记录" icon="history" kind="ghost" onPress={history} disabled={locked} p={p} />
      <IconButton label="刷新" icon="refresh" onPress={refresh} disabled={locked} p={p} size={30} />
    </View>
  );
  const toolbar = (
    <View
      style={{
        ...row,
        flexWrap: 'wrap',
        paddingHorizontal: 12,
        paddingVertical: 7,
        borderBottomWidth: 1,
        borderBottomColor: p.line,
      }}
    >
      {compact && actions}
      <View
        style={{
          ...row,
          flexGrow: 1,
          flexShrink: 1,
          flexBasis: compact ? '100%' : 260,
          maxWidth: compact ? undefined : 380,
          minWidth: 0,
        }}
      >
        <SearchBox
          input={search}
          label="搜索事项"
          placeholder="搜索标题、编号或标签"
          value={query}
          onChange={(text) => {
            if (!query && text && view === '今日关注') go('全部事项');
            else clear();
            setQuery(text);
          }}
          disabled={locked}
          p={p}
        />
        {!wide && (
          <Button
            label={filters ? '收起筛选' : source === '全部来源' ? '筛选' : source}
            icon="filter"
            onPress={() => showFilters(!filters)}
            selected={filters || source !== '全部来源'}
            expanded={filters}
            disabled={locked}
            p={p}
          />
        )}
      </View>
      {wide && <View style={{ ...row, gap: 6 }}>{sources}</View>}
      {!compact && actions}
    </View>
  );
  const strip = (children: ReactNode) => (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={{ flexGrow: 0, flexShrink: 0, borderBottomWidth: 1, borderBottomColor: p.line }}
      contentContainerStyle={{ gap: 6, paddingHorizontal: 12, paddingVertical: 7 }}
    >
      {children}
    </ScrollView>
  );
  const chip = (text: string, active: boolean, fn: () => void, label = text) => (
    <Chip key={text} text={text} label={label} active={active} disabled={locked} onPress={fn} p={p} />
  );
  const head = (
    <View
      style={{
        ...row,
        minHeight: 40,
        paddingLeft: 16,
        paddingRight: 10,
        borderBottomWidth: 1,
        borderBottomColor: p.line,
      }}
    >
      <Text
        accessibilityRole="header"
        accessibilityLabel={view + ' · ' + visible.length}
        numberOfLines={1}
        style={{ ...type.heading, color: p.ink }}
      >
        {view}
      </Text>
      <Text style={{ ...type.code, color: p.muted }}>{visible.length}</Text>
      <View style={{ flex: 1 }} />
      <View style={{ flexDirection: 'row', gap: 6 }}>
        {!!project && !wide && (
          <Button
            label={'清除项目 ' + project}
            text={project.length > 12 ? project.slice(0, 11) + '…' : project}
            trailing="close"
            onPress={() => {
              setProject('');
              clear();
            }}
            disabled={locked}
            p={p}
            small
          />
        )}
        {!board && (
          <Button
            label={batch ? '退出多选' : '多选'}
            icon="checks"
            kind="ghost"
            selected={batch}
            onPress={() => {
              setBatch(!batch);
              check([]);
            }}
            disabled={locked}
            p={p}
            small
          />
        )}
      </View>
    </View>
  );
  const batchBar = batch && (
    <View
      style={{
        ...wrap,
        gap: 6,
        paddingLeft: 16,
        paddingRight: 10,
        paddingVertical: 9,
        borderTopWidth: 1,
        borderTopColor: p.line,
        backgroundColor: p.panel,
      }}
    >
      <Text style={{ ...type.code, color: p.sub, flexGrow: 1 }}>
        已选 {targets.length} / 20 组 · 仅调整本地提醒
      </Text>
      {[1, 7].map((n) => (
        <Button
          key={n}
          label={'延后 ' + n + ' 天'}
          onPress={() => arrange(targets, '延后', n)}
          disabled={locked || !targets.length || targets.some((g) => g.urgent)}
          p={p}
          small
        />
      ))}
      <Button
        label="批量核查"
        onPress={() => dispatch(external)}
        disabled={
          locked ||
          !targets.length ||
          targets.some((g) => g.items.every((i) => i.source === 'Paseo')) ||
          external.some(disabled)
        }
        p={p}
        small
      />
      <Button
        label="加入今日关注"
        kind="primary"
        onPress={() => arrange(targets, '关注')}
        disabled={locked || !targets.length}
        p={p}
        small
      />
    </View>
  );
  const kanban = (
    <ScrollView horizontal style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1 }}>
      {stages.map((s, n) => {
        const col = pool.filter((g) => g.stage === s);
        return (
          <View
            key={s}
            testID="kanban-column"
            // 定宽起步、等分余量；不能用 flexBasis: 0，横向滚动容器会按最长标题把列撑开。
            style={{
              flexGrow: 1,
              width: 240,
              borderRightWidth: n < stages.length - 1 ? 1 : 0,
              borderRightColor: p.line,
            }}
          >
            <View style={{ ...row, height: 36, paddingHorizontal: 12 }}>
              <Text style={{ color: p.ink, fontSize: 12.5, lineHeight: 18, fontWeight: '600' }}>{s}</Text>
              <Text style={{ ...type.code, color: p.muted }}>{col.length}</Text>
            </View>
            <ScrollView contentContainerStyle={{ gap: 6, paddingHorizontal: 8, paddingBottom: 18 }}>
              {col.map((g) => line(g, true))}
            </ScrollView>
          </View>
        );
      })}
    </ScrollView>
  );
  const listing = (
    <ScrollView ref={list} style={{ flex: 1 }} keyboardShouldPersistTaps="handled">
      {!visible.length && (
        <Empty title="这个范围内暂无事项" note="可切换至全部事项，或清除项目、来源与搜索条件。" p={p}>
          <View style={{ paddingTop: 10 }}>
            <Button
              label="查看全部事项"
              onPress={() => {
                setQuery('');
                setSource('全部来源');
                setProject('');
                go('全部事项');
              }}
              disabled={locked}
              p={p}
            />
          </View>
        </Empty>
      )}
      {visible.slice(0, limit).map((g) => (
        <View key={g.key}>
          {view === '今日关注' && suggested[0] === g && (
            <View
              style={{
                ...sticky(),
                ...row,
                height: 30,
                paddingHorizontal: 16,
                backgroundColor: p.panel,
                borderBottomWidth: 1,
                borderBottomColor: p.line,
              }}
            >
              <Text style={{ color: p.sub, fontSize: 12.5, lineHeight: 18, fontWeight: '600' }}>建议核查</Text>
              <Text style={muted}>按标签筛选，最多展示 5 组</Text>
            </View>
          )}
          {line(g)}
        </View>
      ))}
      <View style={{ padding: 8 }}>
        {view === '今日关注' && suggested.length > 5 && (
          <Button
            label="查看验收看板"
            trailing="right"
            kind="ghost"
            onPress={() => go('验收看板')}
            disabled={locked}
            p={p}
            small
          />
        )}
        {visible.length > limit && (
          <Button
            label="再显示 40 组"
            trailing="down"
            kind="ghost"
            onPress={() => setLimit(limit + 40)}
            disabled={locked}
            p={p}
            small
          />
        )}
      </View>
    </ScrollView>
  );
  const closable = compact || board;
  const inspector = side && (
    <View
      testID="desk-detail"
      style={{
        ...(compact ? { flex: 1 } : board ? { width: 400 } : { flex: 1.2 }),
        minWidth: 0,
        backgroundColor: p.bg,
        borderLeftWidth: compact ? 0 : 1,
        borderLeftColor: p.line,
      }}
    >
      <View
        style={{
          ...row,
          gap: 4,
          height: 44,
          paddingLeft: closable && !form ? 8 : 24,
          paddingRight: 10,
          borderBottomWidth: 1,
          borderBottomColor: p.line,
        }}
      >
        {!form && closable && (
          <IconButton
            label="返回列表"
            icon={compact ? 'left' : 'close'}
            onPress={() => choose('')}
            disabled={locked}
            p={p}
            size={32}
          />
        )}
        <Text numberOfLines={1} style={{ ...type.code, color: p.muted, flex: 1, minWidth: 0 }}>
          {place ?? '事项详情'}
          {!place && !!selected && (
            <>
              <Text style={{ color: p.faint }}> / </Text>
              {selected.project}
            </>
          )}
        </Text>
        {!form && ordered && position >= 0 && (
          <>
            <Text style={{ ...type.code, color: p.muted, marginRight: 4 }}>
              {position + 1} / {visible.length}
            </Text>
            <IconButton label="上一条" icon="up" onPress={() => step(-1)} disabled={position < 1} p={p} />
            <IconButton
              label="下一条"
              icon="down"
              onPress={() => step(1)}
              disabled={position >= visible.length - 1}
              p={p}
            />
          </>
        )}
      </View>
      <ScrollView
        ref={detail}
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingHorizontal: compact || board ? 16 : 24,
          paddingTop: compact ? 16 : 20,
          paddingBottom: 40,
          gap: 20,
          width: '100%',
          maxWidth: 760,
        }}
        keyboardShouldPersistTaps="handled"
      >
        {form || (selected && info(selected))}
      </ScrollView>
    </View>
  );
  const covered = compact && side;
  return (
    <View
      ref={root}
      nativeID="wb-desk"
      onLayout={onWidth}
      style={{ flex: 1, backgroundColor: p.bg }}
    >
      <Sheet p={p} scope="wb-desk" />
      {!covered && toolbar}
      {!covered &&
        !wide &&
        strip(nav.map((n) => chip(n + ' ' + count(n), view === n, () => go(n), n)))}
      {!covered && !wide && filters && (
        <ScrollView
          style={{ flexGrow: 0, maxHeight: 300, borderBottomWidth: 1, borderBottomColor: p.line }}
          contentContainerStyle={{ paddingHorizontal: 8, paddingTop: 10, paddingBottom: 8, gap: 1 }}
        >
          <View style={{ ...wrap, gap: 6, paddingHorizontal: 4 }}>{sources}</View>
          {projectMenu}
        </ScrollView>
      )}
      {!!problem && (
        <View style={{ paddingHorizontal: 12, paddingTop: 10 }}>
          <Notice kind="blocked" p={p} alert>
            {problem}
          </Notice>
        </View>
      )}
      {notice}
      <View style={{ flex: 1, minHeight: 0, flexDirection: 'row' }}>
        {wide && (
          <ScrollView
            testID="desk-rail"
            style={{
              width: 216,
              flexGrow: 0,
              backgroundColor: p.panel,
              borderRightWidth: 1,
              borderRightColor: p.line,
            }}
            contentContainerStyle={{ paddingHorizontal: 8, paddingBottom: 16, gap: 1 }}
          >
            <NavTitle p={p}>视图</NavTitle>
            {views.map(([name, icon]) =>
              menu(
                name,
                count(name),
                view === name && !(name === '全部事项' && project),
                () => go(name),
                <Icon name={icon} color={p.muted} size={13} />,
              ),
            )}
            <NavTitle p={p}>状态</NavTitle>
            {nav
              .slice(views.length)
              .map((name) => menu(name, count(name), view === name, () => go(name), sign(name, !count(name))))}
            {projectMenu}
          </ScrollView>
        )}
        <View style={{ flex: 1, minWidth: 0, display: covered ? 'none' : 'flex' }}>
          {head}
          {view === '到期复查' &&
            strip(
              ages.map((a) =>
                chip(a + ' ' + pool.filter((g) => g.age === a).length, a === age, () => {
                  clear();
                  setAge(a === age ? '' : a);
                }),
              ),
            )}
          {board &&
            compact &&
            strip(
              stages.map((s) =>
                chip(s + ' ' + pool.filter((g) => g.stage === s).length, stage === s, () => {
                  clear();
                  setStage(stage === s ? '' : s);
                }),
              ),
            )}
          {board && !compact ? kanban : listing}
          {batchBar}
        </View>
        {inspector}
      </View>
      {wide && (
        <StatusBar text="GitHub Issue、飞书任务和 Paseo 会话合并显示；关注和延后只存在本工作台" p={p}>
          {!batch && !board && <Hint keys={['J', 'K']} text="上下移动" p={p} />}
          <Hint keys={['/']} text="搜索" p={p} />
        </StatusBar>
      )}
    </View>
  );
}
