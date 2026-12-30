import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Pressable, Text, View, type TextInput } from 'react-native';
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
import { kindOf } from '../shared/handoff-view';
import type { Item } from '../shared/inbox';
import type { Bucket, Task } from '../shared/model';
import { Glyph, Icon, type Mark } from './icons';
import { useRemembered, useRememberedRef } from './page-memory';
import { PageStatus, type Source } from './page-status';
import { RememberedScroll } from './remembered-scroll';
import { revealActiveRow } from './task-row';
import { ask, headline, plain } from './task-text';
import { tone, type, web, type Palette } from './theme';
import {
  Button,
  Empty,
  FilterButton,
  Filters,
  GroupBar,
  IconButton,
  Notice,
  SearchBox,
  Section,
  Segmented,
  selectedState,
  Sheet,
  Toolbar,
  useHotkeys,
  useOwnWidth,
  type Filter,
  type Press,
} from './ui';

type Props = {
  p: Palette;
  groups: Item[][];
  business: ReactNode;
  now: Date;
  busy: boolean;
  form: ReactNode;
  /** 右侧不是某条事项时的名称，例如“验收记录”。 */
  place?: string;
  notice: ReactNode;
  sources: Source[];
  syncing: boolean;
  at?: number;
  history: () => void;
  refresh: () => void;
  /** shown、project：界面上已经显示的标题和项目，相同时卡片不再重复。 */
  card: (i: Item, shown?: string, project?: string) => ReactNode;
  progress: (items: Item[]) => ReactNode;
  dispatch: (items: Item[], all?: boolean) => void;
  disabled: (i: Item) => boolean;
  session: (i: Item) => Task | undefined;
  checking: (t: Task) => boolean;
  open: (t: Task) => void;
  /** 去工作收件箱处理这个会话；不带会话时只打开「在等你」。 */
  inbox: (t?: Task) => void;
};
const row = { flexDirection: 'row', alignItems: 'center', gap: 8 } as const;
const wrap = { ...row, flexWrap: 'wrap' } as const;
const views = ['今日关注', '验收看板', '到期复查', '全部'] as const;
type ViewName = (typeof views)[number];
type Scope = { source: string; project: string; lane: string; part: string; query: string };
const everything: Scope = { source: '', project: '', lane: '', part: '', query: '' };
type Part = { title: string; note?: string; rows: Group[] };
/** 每条泳道沿用会话状态的标记和颜色，两个页面里同一种颜色意思相同。 */
const faces: Record<string, { bucket: Bucket; mark: Mark }> = {
  需要我处理: { bucket: 'decision', mark: 'decision' },
  待验证: { bucket: 'review', mark: 'review' },
  等外部: { bucket: 'unknown', mark: 'unknown' },
  到期复查: { bucket: 'blocked', mark: 'overdue' },
  已延后: { bucket: 'unknown', mark: 'overdue' },
};
/** 要用户动手的事项与收件箱用同一个图标，不和待决定混在一起。 */
const face = (g: Group): { bucket: Bucket; mark: Mark } =>
  g.lane === '需要我处理' && g.status === '待你操作'
    ? { bucket: 'action', mark: 'action' }
    : (faces[g.lane] ?? { bucket: 'unknown', mark: 'unknown' });
const sourceLabel = (i: Item, short: boolean) =>
  i.source === 'GitHub'
    ? (short ? '' : 'GitHub ') + '#' + i.id.split('#').pop()
    : i.source === 'Paseo'
      ? '会话'
      : i.source;
const shortDate = (stamp: number) => {
  const d = new Date(stamp);
  return d.getMonth() + 1 + '月' + d.getDate() + '日';
};
const keys = [
  [['J', 'K'], '上一条、下一条'],
  [['/'], '搜索'],
  [['1–4'], '切换分页'],
] as const;
function rank(g: Group) {
  return g.urgent ? 0 : g.focus ? 1 : g.age === '今天到期' ? 2 : g.waiting ? 5 : g.stage ? 3 : 4;
}
export function InboxDesk({
  p,
  groups,
  business,
  now,
  busy,
  form,
  place,
  notice,
  sources,
  syncing,
  at,
  history,
  refresh,
  card,
  progress,
  dispatch,
  disabled,
  session,
  checking,
  open,
  inbox,
}: Props) {
  const read = useRpc(plansRead),
    write = useRpc(plansWrite);
  const [plans, setPlans] = useRemembered('inbox.plans', () => new Map<string, Plan>()),
    [problem, setProblem] = useState(''),
    [saving, setSaving] = useRemembered('inbox.saving', false);
  const [view, setView] = useRemembered<ViewName>('inbox.view', '今日关注'),
    [scope, setScope] = useRemembered('inbox.scope', everything),
    [chosen, choose] = useRemembered('inbox.chosen', ''),
    [filtersOpen, showFilters] = useRemembered('inbox.filtersOpen', false),
    [limit, setLimit] = useRemembered('inbox.limit', 40);
  const [checked, check] = useRemembered<string[]>('inbox.checked', []),
    [batch, setBatch] = useRemembered('inbox.batch', false);
  const root = useRef<View>(null),
    search = useRef<TextInput>(null),
    [width, onWidth] = useOwnWidth(root);
  // 分页或筛选变了，列表和看板从头看起。
  const version = useRememberedRef('inbox.version', 0),
    listed = JSON.stringify([view, scope]);
  const narrow = width < 700,
    stacked = width < 760,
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
  /** 单独一个会话（没有和 Issue、飞书任务合并）时返回它。 */
  const alone = (g: Group) => (g.items.length === 1 ? session(g.items[0]) : undefined);
  const titleOf = (g: Group) => {
    const task = alone(g);
    return plain(task ? headline(task) : g.title);
  };
  // 在等你的会话由工作收件箱处理，这里只用一行带过，两边的数量用同一个规则。
  const waits = (g: Group) => {
    const task = alone(g);
    return !g.focus && !!task && kindOf(task, now.getTime(), checking(task)) === 'needs';
  };
  const found = (skip?: keyof Scope) => {
    const want = { ...scope, ...(skip ? { [skip]: '' } : {}) },
      text = want.query.trim().toLowerCase();
    return rows.filter(
      (g) =>
        (!want.source || g.items.some((i) => i.source === want.source)) &&
        (!want.project || g.project === want.project) &&
        (!want.lane || g.lane === want.lane) &&
        (!text ||
          [titleOf(g), ...g.items.flatMap((i) => [i.title, i.id, i.project, ...i.tags])]
            .join(' ')
            .toLowerCase()
            .includes(text)),
    );
  };
  function partsOf(name: ViewName, from: Group[]): Part[] {
    if (name === '今日关注') {
      const rest = from.filter((g) => !waits(g));
      return [
        { title: '需要我处理', rows: rest.filter((g) => g.urgent && !g.focus) },
        { title: '已关注', rows: rest.filter((g) => g.focus) },
        { title: '今天到期', rows: rest.filter((g) => g.today && !g.urgent && !g.focus && !!g.age) },
        {
          title: '建议核查',
          note: '优先显示多会话并行的事项，最多 5 条',
          rows: rest
            .filter((g) => g.today && !g.urgent && !g.focus && !g.age)
            .sort((a, b) => b.parallel - a.parallel)
            .slice(0, 5),
        },
      ];
    }
    const pool = from.filter((g) => matches(g, name));
    if (name === '到期复查')
      return ages.map((title) => ({
        title,
        rows: pool.filter((g) => g.age === title).sort((a, b) => (b.due || 0) - (a.due || 0)),
      }));
    if (name === '验收看板')
      return stages.map((title) => ({ title, rows: pool.filter((g) => g.stage === title) }));
    return [{ title: '', rows: pool }];
  }
  /** 一个分页里的全部事项，包括只用一行带过的会话。 */
  const membersOf = (name: ViewName, from: Group[]) => [
    ...(name === '今日关注' ? from.filter(waits) : []),
    ...partsOf(name, from).flatMap((x) => x.rows),
  ];
  const current = found(),
    parts = partsOf(view, current).filter((x) => !scope.part || x.title === scope.part),
    visible = parts.flatMap((x) => x.rows),
    waiting = view === '今日关注' ? current.filter(waits).length : 0;
  const selected = visible.find((g) => g.key === chosen) ?? (!compact && !board ? visible[0] : undefined);
  const task = selected && alone(selected);

  const targets = visible.filter((g) => checked.includes(g.key));
  const all = [
    ...new Map(
      visible
        .flatMap((g) => g.items)
        .filter((i) => i.source !== 'Paseo' && (!scope.source || i.source === scope.source) && i.url)
        .map((i) => [i.url, i]),
    ).values(),
  ];
  const ready = all.filter((i) => !disabled(i));
  const external = targets.flatMap((g) => g.items.filter((i) => i.source !== 'Paseo'));
  const muted = { ...type.meta, color: p.muted };
  const position = selected ? visible.findIndex((g) => g.key === selected.key) : -1;
  function clear() {
    choose('');
    check([]);
    setBatch(false);
    setLimit(40);
  }
  function patch(change: Partial<Scope>) {
    clear();
    setScope((s) => ({ ...s, ...change }));
  }
  function go(name: ViewName) {
    if (locked || name === view) return;
    patch({ part: '' });
    setView(name);
  }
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
  const side = !!form || (!!selected && !batch),
    covered = compact && side;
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
    '/': covered ? undefined : () => search.current?.focus(),
    ...Object.fromEntries(views.map((name, n) => [n + 1, () => go(name)])),
    Escape: form
      ? undefined
      : chosen && (compact || board)
        ? () => choose('')
        : filtersOpen
          ? () => showFilters(false)
          : undefined,
  });
  function line(g: Group, asCard = false) {
    const marked = checked.includes(g.key),
      active = batch ? marked : selected?.key === g.key,
      title = titleOf(g),
      own = alone(g),
      said = own ? plain(ask(own)) : '';
    const hint =
      g.paused && g.schedule
        ? shortDate(g.schedule.until) + ' 恢复'
        : g.due
          ? g.age === '今天到期'
            ? '今天'
            : (g.age && view !== '到期复查' ? '逾期 ' : '') + shortDate(g.due)
          : '';
    const due = !!hint && (
      <Text
        style={{
          ...type.code,
          lineHeight: 21,
          // 逾期只标红一次：行首已经是红色时钟时，日期用普通颜色。
          color:
            g.age && !g.paused && (asCard || face(g).mark !== 'overdue') ? tone('blocked', p).text : p.muted,
        }}
      >
        {hint}
      </Text>
    );
    return (
      <Pressable
        testID="task-row"
        accessibilityRole="button"
        accessibilityLabel={title}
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
                paddingHorizontal: 10,
                paddingVertical: 8,
              }
            : {
                borderBottomWidth: 1,
                borderBottomColor: p.line,
                paddingLeft: 16,
                paddingRight: 14,
                paddingVertical: 10,
              }),
          backgroundColor: active ? p.raised : pressed || hovered ? p.panel : 'transparent',
        })}
      >
        {active && !asCard && (
          <View
            style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 2, backgroundColor: p.ink }}
          />
        )}
        {!asCard && (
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
              <Glyph mark={face(g).mark} color={tone(face(g).bucket, p).mark} cut={p.bg} />
            )}
          </View>
        )}
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text
            numberOfLines={asCard ? 3 : 2}
            style={{ ...type.row, ...(asCard ? { fontSize: 13, lineHeight: 20 } : {}), color: p.ink }}
          >
            {title}
          </Text>
          {!!g.insight && <Text style={{ ...type.meta, color: p.sub }}>{g.insight}</Text>}
          {progress(g.items)}
          <View style={{ ...row, justifyContent: 'space-between' }}>
            <Text numberOfLines={1} style={{ ...type.meta, color: p.sub, flex: 1, minWidth: 0 }}>
              <Text style={{ ...type.code, color: p.muted }}>
                {[
                  view === '全部' ? g.status : '',
                  g.project,
                  ...new Set(g.items.map((i) => sourceLabel(i, asCard))),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
              {said ? `　${said}` : ''}
            </Text>
            {asCard && due}
          </View>
        </View>
        {!asCard && g.focus && view !== '今日关注' && (
          <View style={{ height: 21, justifyContent: 'center' }}>
            <Icon name="star" color={p.sub} size={13} />
          </View>
        )}
        {!asCard && due}
      </Pressable>
    );
  }
  const info = (g: Group) =>
    alone(g) ? (
      card(g.items[0])
    ) : (
      <>
        <View style={{ gap: 6 }}>
          <Text accessibilityRole="header" selectable style={{ ...type.title, color: p.ink }}>
            {titleOf(g)}
          </Text>
          <Text style={{ ...type.body, color: p.muted }}>
            {g.insight || g.action}
            {g.paused && g.schedule ? `，${shortDate(g.schedule.until)} 恢复提醒` : ''}
          </Text>
        </View>
        {g.items.length > 1 ? (
          <Section title={g.items.length + ' 条来源记录'} p={p} gap={0}>
            <Text style={muted}>
              {g.items.some((i) => i.linkReason === 'short')
                ? '含项目短名推断，请核对仓库。'
                : '按仓库和 Issue 编号关联。'}
              各来源单独操作。
            </Text>
            {g.items.map((i) => (
              <View
                key={i.id}
                style={{ marginTop: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: p.line }}
              >
                {card(i, g.title, g.project)}
              </View>
            ))}
          </Section>
        ) : (
          card(g.items[0], g.title, g.project)
        )}
      </>
    );
  const status = (
    <PageStatus
      p={p}
      narrow={narrow}
      busy={syncing}
      sources={sources}
      word={sources.some((s) => s.level === 'error') ? '部分来源不可用' : undefined}
      at={at}
      onRefresh={refresh}
      disabled={locked}
      keys={keys}
      notes={[
        'GitHub Issue、飞书任务和 Paseo 会话合并显示，标题里编号相同的归为一条。',
        '关注和延后只存在本工作台，不改原截止日期。',
      ]}
    />
  );
  // 选项后面的数量按当前分页统计，点了就能看到这么多条。
  const facet = (
    key: 'source' | 'lane' | 'project',
    of: (g: Group) => string[],
    fixed?: readonly string[],
  ): Filter['options'] => {
    const counts = new Map<string, number>(fixed?.map((x) => [x, 0]));
    if (filtersOpen)
      for (const g of membersOf(view, found(key)))
        for (const x of new Set(of(g))) if (!fixed || counts.has(x)) counts.set(x, (counts.get(x) ?? 0) + 1);
    if (scope[key] && !counts.has(scope[key])) counts.set(scope[key], 0);
    const all = [...counts];
    if (!fixed) all.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    const name = { source: '来源', lane: '状态', project: '项目' }[key];
    return [
      { key: '', text: '全部' },
      ...all.map(([x, n]) => ({ key: x, text: filtersOpen ? `${x} ${n}` : x, label: `${name}：${x}` })),
    ];
  };
  const pages = partsOf(view, current),
    parted = view === '到期复查' || (board && compact);
  const filters: Filter[] = [
    {
      key: 'source',
      label: '来源',
      options: facet('source', (g) => g.items.map((i) => i.source), ['GitHub', '飞书', 'Paseo']),
      value: scope.source,
      none: '',
      onChange: (source) => patch({ source }),
    },
    {
      key: 'lane',
      label: '状态',
      options: facet('lane', (g) => [g.lane], [...lanes, '已延后', '暂缓与备选']),
      value: scope.lane,
      none: '',
      onChange: (lane) => patch({ lane }),
    },
    ...(parted
      ? [
          {
            key: 'part',
            label: board ? '阶段' : '到期',
            options: [
              { key: '', text: '全部' },
              ...pages.map((x) => ({
                key: x.title,
                text: filtersOpen ? `${x.title} ${x.rows.length}` : x.title,
                label: x.title,
              })),
            ],
            value: scope.part,
            none: '',
            onChange: (part: string) => patch({ part }),
          },
        ]
      : []),
    {
      key: 'project',
      label: '项目',
      options: facet('project', (g) => [g.project]),
      value: scope.project,
      none: '',
      onChange: (project) => patch({ project }),
    },
  ];
  const reset = () => patch(everything),
    filtered = Object.values(scope).some(Boolean);
  const toolbar = (
    <Toolbar
      p={p}
      narrow={stacked}
      tabs={
        <Segmented
          items={views.map((name) => ({ key: name, text: name, count: membersOf(name, current).length }))}
          value={view}
          onChange={go}
          disabled={locked}
          p={p}
        />
      }
    >
      <SearchBox
        input={search}
        label="搜索事项"
        placeholder="搜索标题、编号或标签"
        value={scope.query}
        onChange={(query) => patch({ query })}
        disabled={locked}
        p={p}
        narrow={stacked}
      />
      <FilterButton
        filters={filters}
        open={filtersOpen}
        onPress={() => showFilters(!filtersOpen)}
        p={p}
        disabled={locked}
      />
      {board ? (
        <Button label="验收记录" icon="history" onPress={history} disabled={locked} p={p} />
      ) : (
        <Button
          label={batch ? '退出多选' : '多选'}
          icon="checks"
          selected={batch}
          onPress={() => {
            setBatch(!batch);
            check([]);
          }}
          disabled={locked}
          p={p}
        />
      )}
      {!web && status}
    </Toolbar>
  );
  const bar = {
    ...wrap,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: p.line,
    backgroundColor: p.panel,
  } as const;
  const batchBar = batch && (
    <View style={bar}>
      <Text style={{ ...type.code, color: p.sub, flexGrow: 1 }}>已选 {targets.length} / 20 组</Text>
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
    <RememberedScroll
      id="inbox.board"
      of={listed}
      horizontal
      style={{ flex: 1 }}
      contentContainerStyle={{ flexGrow: 1 }}
    >
      {parts.map((x, n) => (
        <View
          key={x.title}
          testID="kanban-column"
          // 定宽起步、等分余量；不能用 flexBasis: 0，横向滚动容器会按最长标题把列撑开。
          style={{
            flexGrow: 1,
            width: 210,
            borderRightWidth: n < parts.length - 1 ? 1 : 0,
            borderRightColor: p.line,
          }}
        >
          <View style={{ ...row, height: 36, paddingHorizontal: 12 }}>
            <Text style={{ color: p.ink, fontSize: 12.5, lineHeight: 18, fontWeight: '600' }}>{x.title}</Text>
            <Text style={{ ...type.code, color: p.muted }}>{x.rows.length}</Text>
          </View>
          <RememberedScroll
            id={'inbox.column.' + x.title}
            of={listed}
            contentContainerStyle={{ gap: 6, paddingHorizontal: 8, paddingBottom: 18 }}
          >
            {x.rows.map((g) => line(g, true))}
          </RememberedScroll>
        </View>
      ))}
    </RememberedScroll>
  );
  let left = limit;
  const listing = (
    <RememberedScroll id="inbox.list" of={listed} style={{ flex: 1 }} keyboardShouldPersistTaps="handled">
      {view === '今日关注' && !filtered && business}
      {!!waiting && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${waiting} 个会话在等你，去收件箱处理`}
          disabled={locked}
          onPress={() => inbox()}
          style={({ pressed, hovered }: Press) => ({
            ...row,
            gap: 10,
            height: 44,
            paddingLeft: 16,
            paddingRight: 14,
            borderBottomWidth: 1,
            borderBottomColor: p.line,
            backgroundColor: pressed || hovered ? p.panel : 'transparent',
          })}
        >
          <Glyph mark="decision" color={tone('decision', p).mark} cut={p.bg} />
          <Text style={{ ...type.row, color: p.ink, flex: 1 }}>{waiting} 个会话在等你</Text>
          <Text style={muted}>去收件箱处理</Text>
          <Icon name="right" color={p.muted} size={12} />
        </Pressable>
      )}
      {parts.map((x) => {
        const shown = x.rows.slice(0, Math.max(0, left));
        left -= x.rows.length;
        return (
          !!shown.length && (
            <View key={x.title}>
              {!!x.title && <GroupBar title={x.title} count={x.rows.length} note={x.note} p={p} />}
              {shown.map((g) => line(g))}
            </View>
          )
        );
      })}
      {!visible.length && !waiting && (
        <Empty
          title={
            syncing && !filtered
              ? '正在读取事项…'
              : filtered
                ? '没有匹配的事项'
                : view === '今日关注'
                  ? '今天没有要关注的事项'
                  : '这里暂时没有事项'
          }
          note={filtered && view !== '全部' && current.length ? '别的分页里有匹配的事项。' : undefined}
          p={p}
        >
          <View style={{ ...row, paddingTop: 8 }}>
            {view !== '全部' && !!current.length && (
              <Button
                label={`查看全部 ${current.length} 条`}
                onPress={() => go('全部')}
                disabled={locked}
                p={p}
                small
              />
            )}
            {filtered && (
              <Button label="清除筛选" kind="ghost" onPress={reset} disabled={locked} p={p} small />
            )}
          </View>
        </Empty>
      )}
      {visible.length > limit && (
        <View style={{ padding: 8 }}>
          <Button
            label="再显示 40 条"
            trailing="down"
            kind="ghost"
            onPress={() => setLimit(limit + 40)}
            disabled={locked}
            p={p}
            small
          />
        </View>
      )}
    </RememberedScroll>
  );
  const closable = compact || board;
  const inspector = side && (
    <View
      testID="desk-detail"
      style={{
        ...(compact ? { flex: 1 } : board ? { width: 400 } : { flex: 1.3 }),
        minWidth: 0,
        backgroundColor: p.bg,
        borderLeftWidth: compact ? 0 : 1,
        borderLeftColor: p.line,
      }}
    >
      <View
        style={{
          ...row,
          gap: 7,
          height: 44,
          paddingLeft: closable && !form ? 8 : 28,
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
        {!form && !!selected && (
          <>
            <Glyph mark={face(selected).mark} color={tone(face(selected).bucket, p).mark} cut={p.bg} />
            <Text
              numberOfLines={1}
              style={{
                color: tone(face(selected).bucket, p).text,
                fontSize: 12.5,
                lineHeight: 18,
                fontWeight: '600',
              }}
            >
              {board ? selected.stage : selected.lane === '到期复查' ? selected.age : selected.status}
            </Text>
          </>
        )}
        <Text numberOfLines={1} style={{ ...type.code, color: p.muted, flex: 1, minWidth: 0 }}>
          {place ?? selected?.project}
        </Text>
        {!form && ordered && position >= 0 && (
          <>
            <Text style={{ ...type.code, color: p.muted }}>
              {position + 1} / {visible.length}
            </Text>
            <View style={{ flexDirection: 'row' }}>
              <IconButton label="上一条" icon="up" onPress={() => step(-1)} disabled={position < 1} p={p} />
              <IconButton
                label="下一条"
                icon="down"
                onPress={() => step(1)}
                disabled={position >= visible.length - 1}
                p={p}
              />
            </View>
          </>
        )}
      </View>
      <RememberedScroll
        id="inbox.detail"
        of={form ? 'form' : selected?.key}
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingHorizontal: compact || board ? 16 : 28,
          paddingTop: compact ? 16 : 22,
          paddingBottom: 28,
          gap: 20,
          width: '100%',
          maxWidth: 840,
        }}
        keyboardShouldPersistTaps="handled"
      >
        {form || (selected && info(selected))}
      </RememberedScroll>
      {!form && !!selected && (
        <View style={bar}>
          {!!task && (
            <>
              <Button
                label="在收件箱处理"
                onPress={() => inbox(task)}
                disabled={locked || !!task.stale}
                p={p}
                kind="primary"
              />
              <Button label="打开会话" trailing="open" onPress={() => open(task)} disabled={locked} p={p} />
            </>
          )}
          <Button
            label={selected.focus ? '取消关注' : '加入今日关注'}
            icon="star"
            onPress={() => arrange([selected], selected.focus ? '恢复' : '关注')}
            disabled={locked}
            p={p}
          />
          {!selected.urgent && (
            <Button
              label={selected.paused ? '恢复提醒' : '延后提醒 1 天'}
              icon="clock"
              onPress={() => arrange([selected], selected.paused ? '恢复' : '延后')}
              disabled={locked}
              p={p}
            />
          )}
        </View>
      )}
    </View>
  );
  return (
    <View ref={root} nativeID="wb-desk" onLayout={onWidth} style={{ flex: 1, backgroundColor: p.bg }}>
      <Sheet p={p} scope="wb-desk" />
      {web && status}
      {!covered && toolbar}
      {!covered && <Filters filters={filters} open={filtersOpen} onReset={reset} p={p} disabled={locked} />}
      {!!problem && (
        <View style={{ paddingHorizontal: 12, paddingTop: 10 }}>
          <Notice kind="blocked" p={p} alert>
            {problem}
          </Notice>
        </View>
      )}
      {notice}
      <View style={{ flex: 1, minHeight: 0, flexDirection: 'row' }}>
        <View style={{ flex: 1, minWidth: 0, display: covered ? 'none' : 'flex' }}>
          {!batch && !!all.length && (
            <View style={bar}>
              <Button
                label={'全部核查 ' + ready.length + ' 项'}
                icon="checks"
                p={p}
                small
                disabled={locked || syncing || !ready.length}
                onPress={() => dispatch(ready, true)}
              />
              <Text style={{ ...muted, flexShrink: 1 }}>
                当前筛选的 GitHub 和飞书事项
                {all.length > ready.length
                  ? ' · 已排除 ' + (all.length - ready.length) + ' 项不可派发记录'
                  : ''}
              </Text>
            </View>
          )}
          {board && !compact ? kanban : listing}
          {batchBar}
        </View>
        {inspector}
      </View>
    </View>
  );
}
