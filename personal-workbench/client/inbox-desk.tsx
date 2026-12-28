import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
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
import type { Palette } from './board';

type Props = {
  p: Palette;
  groups: Item[][];
  now: Date;
  busy: boolean;
  form: ReactNode;
  notice: ReactNode;
  sync: string;
  history: () => void;
  refresh: () => void;
  card: (i: Item) => ReactNode;
  dispatch: (items: Item[]) => void;
  disabled: (i: Item) => boolean;
};
const row = { flexDirection: 'row', alignItems: 'center', gap: 8 } as const;
const wrap = { ...row, flexWrap: 'wrap' } as const;
const shortDate = (stamp: number) => {
  const d = new Date(stamp);
  return d.getMonth() + 1 + '月' + d.getDate() + '日';
};
const nav = ['今日关注', '验收看板', '到期复查', '已延后', '暂缓与备选', '全部事项'];
function rank(g: Group) {
  return g.urgent ? 0 : g.focus ? 1 : g.age === '今天到期' ? 2 : g.waiting ? 5 : g.stage ? 3 : 4;
}
export function InboxDesk({
  p,
  groups,
  now,
  busy,
  form,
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
  const [width, setWidth] = useState(0),
    [chosen, choose] = useState(''),
    [filters, showFilters] = useState(false),
    [limit, setLimit] = useState(40);
  const [checked, check] = useState<string[]>([]),
    [batch, setBatch] = useState(false),
    [age, setAge] = useState(''),
    [stage, setStage] = useState('');
  const list = useRef<ScrollView>(null),
    detail = useRef<ScrollView>(null),
    version = useRef(0);
  const wide = width >= 1060,
    compact = width < 800,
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
  const muted = { color: p.muted, fontSize: 12, lineHeight: 18 },
    strong = { color: p.ink, fontSize: 14, fontWeight: '600' } as const;
  const border = { borderColor: p.line, borderWidth: 1, borderRadius: 12, backgroundColor: p.panel };
  const dark = p.bg === '#13151F';
  const colors = dark
    ? ['#FF9299', '#F7C36C', '#82BCFF', '#C3A6FF']
    : ['#B93349', '#996009', '#226BC1', '#7351C8'];
  const ink = (name: string) => colors[lanes.findIndex((t) => t === name)] || p.accent;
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
  function btn(text: string, fn: () => void, on = false, off = false) {
    return (
      <Pressable
        key={text}
        accessibilityRole="button"
        accessibilityLabel={text}
        disabled={off || locked}
        onPress={fn}
        style={{
          paddingVertical: 7,
          paddingHorizontal: 10,
          borderRadius: 7,
          backgroundColor: on ? p.accent : p.tint,
          opacity: off ? 0.45 : 1,
        }}
      >
        <Text style={{ fontSize: 12, fontWeight: '600', color: on ? p.onAccent : p.accent }}>{text}</Text>
      </Pressable>
    );
  }
  function menu(text: string, n: number, on: boolean, fn: () => void) {
    return (
      <Pressable
        key={text}
        accessibilityRole="button"
        accessibilityLabel={text}
        disabled={locked}
        onPress={fn}
        style={{
          ...row,
          paddingVertical: 9,
          paddingHorizontal: 10,
          backgroundColor: on ? p.tint : 'transparent',
          borderRadius: 7,
        }}
      >
        <Text
          numberOfLines={1}
          style={{ color: on ? p.accent : p.ink, flex: 1, fontWeight: on ? '700' : '400', fontSize: 13 }}
        >
          {text}
        </Text>
        <Text style={muted}>{n}</Text>
      </Pressable>
    );
  }
  const sidebar = (
    <ScrollView
      style={{ width: wide ? 186 : '100%', maxHeight: wide ? undefined : 260 }}
      contentContainerStyle={{ padding: 10, gap: 2 }}
    >
      {wide && nav.map((n) => menu(n, count(n), view === n, () => go(n)))}
      <Text style={{ ...muted, padding: 9 }}>项目 · {projects.length}</Text>
      {menu('全部项目', scope.length, !project, () => {
        setProject('');
        go('全部事项');
      })}
      {projects.map(([name, n]) =>
        menu(name, n, project === name, () => {
          setProject(name);
          go('全部事项');
        }),
      )}
    </ScrollView>
  );
  function line(g: Group, asCard = false) {
    const selectedNow = selected?.key === g.key,
      marked = checked.includes(g.key);
    const hint =
      g.paused && g.schedule
        ? shortDate(g.schedule.until) + ' 恢复'
        : g.due
          ? g.age === '今天到期'
            ? '今天到期'
            : (g.age ? '逾期 · ' : '') + shortDate(g.due)
          : '';
    const badge = g.status;
    const label = g.items
      .map((i) => i.source + (i.source === 'GitHub' ? ' #' + i.id.split('#').pop() : ''))
      .join(' · ');
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={g.title}
        accessibilityState={{ selected: selectedNow, checked: marked }}
        key={g.key}
        disabled={locked}
        onPress={() => {
          if (batch) {
            if (!marked && checked.length >= 20) return;
            check(marked ? checked.filter((k) => k !== g.key) : [...checked, g.key]);
          } else choose(g.key);
        }}
        style={{
          ...(asCard ? border : { borderBottomWidth: 1, borderBottomColor: p.line }),
          backgroundColor: marked || selectedNow ? p.tint : p.panel,
          borderLeftWidth: 3,
          borderLeftColor: marked || selectedNow ? p.accent : 'transparent',
          paddingHorizontal: 12,
          paddingVertical: 12,
          gap: 6,
        }}
      >
        <View style={row}>
          {batch && <Text style={{ color: p.accent, fontSize: 16 }}>{marked ? '☑' : '☐'}</Text>}
          <View style={{ height: 7, width: 7, borderRadius: 4, backgroundColor: ink(g.lane) }} />
          <Text numberOfLines={asCard || compact ? 2 : 1} style={{ ...strong, flex: 1, lineHeight: 20 }}>
            {g.focus ? '★ ' : ''}
            {g.title}
          </Text>
          {!asCard && (
            <Text numberOfLines={1} style={{ color: ink(g.lane), fontSize: 12, maxWidth: 92 }}>
              {badge}
            </Text>
          )}
        </View>
        <View style={{ ...row, paddingLeft: asCard ? 0 : 15 }}>
          <Text numberOfLines={1} style={{ ...muted, flex: 1 }}>
            {g.project}　{label}
          </Text>
          {!!hint && (
            <Text style={{ ...muted, color: g.age && !g.paused ? ink('到期复查') : p.muted }}>{hint}</Text>
          )}
        </View>
      </Pressable>
    );
  }
  function info(g: Group) {
    const events = g.items
      .flatMap((i) => [
        {
          at: i.source === 'GitHub' ? i.revision : i.created || '',
          label: i.source + (i.source === '飞书' ? ' 创建' : ' 更新'),
        },
        { at: i.due, label: '飞书截止' },
      ])
      .filter((e) => Number.isFinite(Date.parse(e.at)))
      .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
    return (
      <>
        <View style={row}>
          <Text style={{ ...muted, flex: 1 }}>事项详情　{g.project}</Text>
          {(compact || board) && btn('返回列表', () => choose(''))}
        </View>
        <Text selectable style={{ ...strong, fontSize: 18, lineHeight: 26 }}>
          {g.title}
        </Text>
        <View style={{ backgroundColor: p.tint, borderRadius: 9, padding: 12, gap: 5 }}>
          <Text style={{ color: p.accent, fontWeight: '600', fontSize: 13 }}>
            {[...new Set([g.status, g.age, g.stage].filter(Boolean))].join(' · ')}
          </Text>
          <Text style={{ color: p.ink, fontSize: 14, lineHeight: 21 }}>{g.action}</Text>
          {g.paused && <Text style={muted}>{new Date(g.schedule!.until).toLocaleString()} 恢复提醒</Text>}
        </View>
        <View style={wrap}>
          {btn(
            g.focus ? '取消关注' : '加入今日关注',
            () => arrange([g], g.focus ? '恢复' : '关注'),
            !g.focus,
          )}
          {!g.urgent &&
            (g.paused
              ? btn('恢复提醒', () => arrange([g], '恢复'))
              : btn('延后 1 天', () => arrange([g], '延后')))}
        </View>
        <Text style={muted}>安排仅影响本工作台，原截止日期保持不变。</Text>
        {events.length > 0 && (
          <View style={{ gap: 6 }}>
            <Text style={strong}>时间线</Text>
            {events.map((e, j) => (
              <View key={j} style={row}>
                <Text style={{ color: p.accent }}>●</Text>
                <Text style={{ ...muted, flex: 1 }}>{e.label}</Text>
                <Text style={muted}>{new Date(e.at).toLocaleDateString()}</Text>
              </View>
            ))}
          </View>
        )}
        <Text style={strong}>
          {g.items.length > 1 ? '关联事项 · ' + g.items.length + ' 条来源记录' : '来源与操作'}
        </Text>
        {g.items.length > 1 && <Text style={muted}>按标题与编号关联，请核对原文。各来源单独操作。</Text>}
        {g.items.map((i) => (
          <View key={i.id} style={{ paddingTop: 12, borderTopWidth: 1, borderColor: p.line }}>
            {card(i)}
          </View>
        ))}
      </>
    );
  }
  const header = (
    <View style={{ gap: 10 }}>
      <View style={wrap}>
        <Text style={{ ...strong, fontSize: 20, flexGrow: 1 }}>统一待办</Text>
        {!compact && <Text style={muted}>{sync}</Text>}
        {btn('验收记录', history)}
        {btn('刷新', refresh)}
      </View>
      {compact && <Text style={muted}>{sync}</Text>}
      <View style={{ ...row, gap: compact ? 5 : 10 }}>
        {lanes.map((n, j) => (
          <Pressable
            key={n}
            accessibilityRole="button"
            accessibilityLabel={n}
            disabled={locked}
            onPress={() => go(n)}
            style={{
              ...border,
              flex: 1,
              borderColor: view === n ? colors[j] : p.line,
              padding: compact ? 7 : 13,
              gap: 5,
            }}
          >
            <View style={{ ...row, gap: 5 }}>
              {!compact && (
                <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: colors[j] }} />
              )}
              <Text style={{ color: colors[j], fontSize: compact ? 11 : 13, fontWeight: '600' }}>{n}</Text>
            </View>
            <Text
              style={{
                color: p.ink,
                fontWeight: '700',
                fontSize: compact ? 21 : 26,
                fontVariant: ['tabular-nums'],
              }}
            >
              {count(n)}
            </Text>
          </Pressable>
        ))}
      </View>
      {!wide && (
        <ScrollView horizontal style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 6 }}>
          {nav.map((n) => btn(n, () => go(n), view === n))}
        </ScrollView>
      )}
    </View>
  );
  const tools = (
    <ScrollView
      style={{ flexGrow: 0, maxHeight: '66%', borderBottomWidth: 1, borderColor: p.line }}
      contentContainerStyle={{ padding: 12, gap: 9 }}
      keyboardShouldPersistTaps="handled"
    >
      <View style={wrap}>
        <Text numberOfLines={2} style={{ ...strong, flex: 1, minWidth: 82 }}>
          {view} · {visible.length}
        </Text>
        {!!project &&
          btn((project.length > 10 ? project.slice(0, 9) + '…' : project) + ' ×', () => {
            setProject('');
            clear();
          })}
        {btn(
          filters ? '收起筛选' : source === '全部来源' ? '筛选' : source,
          () => showFilters(!filters),
          filters || source !== '全部来源',
        )}
        {!board &&
          btn(
            batch ? '退出多选' : '多选',
            () => {
              setBatch(!batch);
              check([]);
            },
            batch,
          )}
      </View>
      <TextInput
        editable={!locked}
        value={query}
        onChangeText={(s) => {
          if (!query && s && view === '今日关注') go('全部事项');
          else clear();
          setQuery(s);
        }}
        accessibilityLabel="搜索事项"
        placeholder="搜索标题、编号或标签"
        placeholderTextColor={p.muted}
        style={{
          backgroundColor: p.bg,
          borderRadius: 7,
          paddingHorizontal: 12,
          height: 36,
          color: p.ink,
          fontSize: 13,
        }}
      />
      {filters && (
        <>
          <View style={wrap}>
            {['全部来源', 'GitHub', '飞书', 'Paseo'].map((s) =>
              btn(
                s,
                () => {
                  setSource(s);
                  clear();
                },
                source === s,
              ),
            )}
          </View>
          {!wide && sidebar}
        </>
      )}
      {view === '到期复查' && (
        <View style={wrap}>
          {ages.map((a) =>
            btn(
              a + ' ' + pool.filter((g) => g.age === a).length,
              () => {
                clear();
                setAge(a === age ? '' : a);
              },
              a === age,
            ),
          )}
        </View>
      )}
      {board && compact && (
        <View style={wrap}>
          {stages.map((s) =>
            btn(
              s + ' ' + pool.filter((g) => g.stage === s).length,
              () => {
                clear();
                setStage(stage === s ? '' : s);
              },
              stage === s,
            ),
          )}
        </View>
      )}
      {batch && (
        <>
          <Text style={muted}>已选 {targets.length} / 20 组 · 仅调整本地提醒</Text>
          <View style={wrap}>
            {btn('加入今日关注', () => arrange(targets, '关注'), true, !targets.length)}
            {[1, 7].map((n) =>
              btn(
                '延后 ' + n + ' 天',
                () => arrange(targets, '延后', n),
                false,
                !targets.length || targets.some((g) => g.urgent),
              ),
            )}
            {btn(
              '批量核查',
              () => dispatch(external),
              false,
              !targets.length ||
                targets.some((g) => g.items.every((i) => i.source === 'Paseo')) ||
                external.some(disabled),
            )}
          </View>
        </>
      )}
    </ScrollView>
  );
  const center = (
    <View style={{ flex: 1, minWidth: 0, backgroundColor: p.panel }}>
      {tools}
      {board && !compact ? (
        <ScrollView horizontal contentContainerStyle={{ gap: 10, padding: 10, backgroundColor: p.bg }}>
          {stages.map((s) => {
            const col = pool.filter((g) => g.stage === s);
            return (
              <View
                key={s}
                style={{ width: Math.max(204, Math.floor((width - (wide ? 186 : 0) - 100) / 5)), gap: 8 }}
              >
                <Text style={strong}>
                  {s}　{col.length}
                </Text>
                <ScrollView contentContainerStyle={{ gap: 8, paddingBottom: 18 }}>
                  {col.map((g) => line(g, true))}
                </ScrollView>
              </View>
            );
          })}
        </ScrollView>
      ) : (
        <ScrollView ref={list} keyboardShouldPersistTaps="handled">
          {!visible.length && (
            <View style={{ padding: 24, gap: 10 }}>
              <Text style={strong}>这个范围内暂无事项</Text>
              <Text style={muted}>可切换至全部事项，或清除项目、来源与搜索条件。</Text>
              {btn('查看全部事项', () => {
                setQuery('');
                setSource('全部来源');
                setProject('');
                go('全部事项');
              })}
            </View>
          )}
          {visible.slice(0, limit).map((g) => (
            <View key={g.key}>
              {view === '今日关注' && suggested[0] === g && (
                <Text style={{ ...muted, backgroundColor: p.bg, padding: 10 }}>
                  建议核查 · 按标签筛选，最多展示 5 组
                </Text>
              )}
              {line(g)}
            </View>
          ))}
          {view === '今日关注' && suggested.length > 5 && (
            <View style={{ padding: 12 }}>{btn('查看验收看板', () => go('验收看板'))}</View>
          )}
          {visible.length > limit && btn('再显示 40 组', () => setLimit(limit + 40))}
        </ScrollView>
      )}
    </View>
  );
  const side = !!form || (!!selected && !batch);
  return (
    <View
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={{ flex: 1, padding: compact ? 9 : 16, gap: 10 }}
    >
      {!(compact && side) && header}
      {!!problem && <Text style={{ color: p.ink }}>{problem}</Text>}
      {notice}
      <View style={{ ...border, flex: 1, overflow: 'hidden', flexDirection: 'row' }}>
        {wide && <View style={{ borderRightWidth: 1, borderColor: p.line }}>{sidebar}</View>}
        <View style={{ flex: 1, minWidth: 0, display: compact && side ? 'none' : 'flex' }}>{center}</View>
        {side && (
          <ScrollView
            ref={detail}
            style={{
              width: compact ? '100%' : Math.min(405, width * 0.34),
              flexGrow: 0,
              borderLeftWidth: compact ? 0 : 1,
              borderColor: p.line,
            }}
            contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }}
            keyboardShouldPersistTaps="handled"
          >
            {form || (selected && info(selected))}
          </ScrollView>
        )}
      </View>
    </View>
  );
}
