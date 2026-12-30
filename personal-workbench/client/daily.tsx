import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useRpc, openExternalUrl } from '@getpaseo/plugin/client';
import { dailyRead, kinds, names, localDay, type Entry, type Kind } from '../shared/daily';
import type { Bucket } from '../shared/model';
import { Glyph, type Mark } from './icons';
import { StatusMotion } from './motion';
import { useRemembered } from './page-memory';
import { PageStatus } from './page-status';
import { RememberedScroll } from './remembered-scroll';
import { tone, type, web, type Palette } from './theme';
import { GroupBar, Notice, Sheet, selectedState, useOwnWidth, type Press } from './ui';
type Props = {
  online: (id: string) => boolean;
  open: (session: NonNullable<Entry['session']>) => void;
  visible: boolean;
  p: Palette;
};
const faces: Record<Entry['state'], { bucket: Bucket; mark: Mark; text: string }> = {
  ok: { bucket: 'accepted', mark: 'accepted', text: '通过' },
  attention: { bucket: 'decision', mark: 'attention', text: '需关注' },
  pending: { bucket: 'unknown', mark: 'unknown', text: '待确认' },
};
const missing = (kind: Kind) => (kind === 'nightly' ? '未见定时记录' : '未见记录');
/** 一天有多条记录时，格子显示最需要注意的那条；只有手动运行时仍算没有定时记录。 */
const worst = (rows: Entry[]) =>
  rows.some((r) => !r.manual)
    ? (['attention', 'pending', 'ok'] as const).find((state) => rows.some((r) => r.state === state))
    : undefined;
const stamp = (at: number) => new Date(at + 28800000).toISOString().slice(5, 16).replace('T', ' ');
/** 每项检查各自轮询：平时 30 秒，服务端正在读取时 1.5 秒。 */
function useCheck(kind: Kind, visible: boolean, tick: number) {
  const read = useRpc(dailyRead),
    [data, set] = useRemembered('daily.' + kind, { at: 0, busy: true, error: '', rows: [] as Entry[] }),
    [checked, mark] = useState(false),
    last = useRef(0);
  useEffect(() => {
    if (!visible) return;
    let stop = false,
      timer: ReturnType<typeof setTimeout>;
    async function load() {
      let delay = 30000;
      try {
        const result = await read({ kind, force: last.current !== tick });
        if (stop) return;
        last.current = tick;
        set(result);
        if (result.busy) delay = 1500;
      } catch {
        if (!stop) set((old) => ({ ...old, busy: false, error: '无法连接工作台服务' }));
      }
      if (stop) return;
      mark(true);
      timer = setTimeout(load, delay);
    }
    void load();
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [visible, tick, kind, read]);
  // 重新打开时先显示上次的结果，核对完之前算作正在读取。
  return checked ? data : { ...data, busy: true };
}
export function DailyView({ p, visible, online, open }: Props) {
  const [tick, bump] = useState(0),
    [now, time] = useState(Date.now);
  // 默认看今天三项的结果；点日期换一天，点检查名看它的 7 天。
  const [pick, choose] = useRemembered<{ day?: string; kind?: Kind }>('daily.pick', {}),
    [failed, warn] = useState('');
  const checks = {
    review: useCheck('review', visible, tick),
    patrol: useCheck('patrol', visible, tick),
    nightly: useCheck('nightly', visible, tick),
  };
  const root = useRef<View>(null),
    [width, onWidth] = useOwnWidth(root),
    compact = width < 750;
  useEffect(() => {
    if (!visible) return;
    time(Date.now());
    const id = setInterval(() => time(Date.now()), 15000);
    return () => clearInterval(id);
  }, [visible]);
  const week = Array.from({ length: 7 }, (_, i) => localDay(now - (6 - i) * 86400000)),
    today = week[6],
    day = pick.day && week.includes(pick.day) ? pick.day : today;
  // 正在刷新时右上角已经在转圈，读完就是新的，不标旧数据。
  const old = ({ at, error, busy }: { at: number; error: string; busy: boolean }) =>
    !!at && (!!error || (!busy && now - at > 360000));
  /** 上次读取早于这一天时，还不能说这天没有记录。 */
  const known = (kind: Kind, on: string) => !!checks[kind].at && localDay(checks[kind].at) >= on;
  const state = (kind: Kind, on: string) => worst(checks[kind].rows.filter((r) => r.day === on));
  const word = (kind: Kind, on: string) => {
    const s = state(kind, on);
    return s ? faces[s].text : known(kind, on) ? missing(kind) : checks[kind].busy ? '读取中' : '没有数据';
  };
  const muted = { ...type.meta, color: p.muted },
    code = { ...type.code, color: p.muted };
  const choice =
    (on: boolean) =>
    ({ pressed, hovered }: Press) => ({
      borderRadius: 7,
      backgroundColor: on || pressed || hovered ? p.raised : 'transparent',
    });
  /** 一条结果后面的入口；打不开时在清单下面写明原因和会话 ID。 */
  const go = (label: string, run: () => unknown, failure: (e: unknown) => string) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      style={{ minHeight: 24, justifyContent: 'center' }}
      onPress={async () => {
        try {
          warn('');
          await run();
        } catch (e) {
          warn(failure(e));
        }
      }}
    >
      {({ hovered }: Press) => (
        <Text style={{ ...type.body, color: p.ink, textDecorationLine: hovered ? 'underline' : 'none' }}>
          {label} <Text style={{ color: p.muted }}>↗</Text>
        </Text>
      )}
    </Pressable>
  );
  function line(key: string, mark: ReactNode, label: string, children: ReactNode, below?: ReactNode) {
    return (
      <View
        key={key}
        style={{
          flexDirection: 'row',
          gap: 10,
          paddingHorizontal: compact ? 14 : 16,
          paddingVertical: 9,
          borderBottomWidth: 1,
          borderBottomColor: p.line,
        }}
      >
        <View style={{ width: 14, height: 24, justifyContent: 'center' }}>{mark}</View>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <View
            style={{
              flexDirection: 'row',
              flexWrap: 'wrap',
              alignItems: 'center',
              columnGap: 12,
              minHeight: 24,
            }}
          >
            <Text style={{ ...type.body, color: p.ink, fontWeight: '600', width: 84 }}>{label}</Text>
            {children}
          </View>
          {below}
        </View>
      </View>
    );
  }
  function results(kind: Kind, on: string, label: string) {
    const check = checks[kind],
      rows = check.rows.filter((r) => r.day === on);
    const nothing = (text: string) =>
      line(
        kind + on,
        known(kind, on) || !check.busy ? (
          <Glyph mark="unknown" color={p.faint} cut={p.bg} />
        ) : (
          <StatusMotion bucket="running" color={tone('running', p).mark} p={p} />
        ),
        label,
        <Text style={{ ...type.body, color: p.muted }}>{text}</Text>,
      );
    if (!known(kind, on) && !rows.length) return [nothing(check.busy ? '读取中…' : '没有数据')];
    return [
      ...(rows.some((r) => !r.manual) ? [] : [nothing(missing(kind))]),
      ...rows.map((r, i) =>
        line(
          kind + on + i,
          <Glyph mark={faces[r.state].mark} color={tone(faces[r.state].bucket, p).mark} cut={p.bg} />,
          label,
          <>
            <Text style={{ ...type.body, width: 44, color: tone(faces[r.state].bucket, p).text }}>
              {faces[r.state].text}
            </Text>
            <Text style={{ ...type.body, color: p.ink, flexGrow: 1, flexShrink: 1, flexBasis: 240 }}>
              {r.detail}
            </Text>
            {!!r.url &&
              go(
                kind === 'review' ? '飞书报告' : '运行详情',
                () => openExternalUrl(r.url!),
                () => '打开失败，请复制链接 ' + r.url,
              )}
            {r.session
              ? go(
                  r.session.source === 'owner' ? '打开原会话' : '打开匹配会话',
                  () => open(r.session!),
                  (e) =>
                    [e instanceof Error ? e.message : '无法打开会话', r.day, r.session!.agentId].join(' · '),
                )
              : kind !== 'nightly' && <Text style={muted}>未匹配到原会话</Text>}
          </>,
          !!r.session && !online(r.session.serverId) && (
            <Text selectable style={muted}>
              执行机未连接，可能打不开 · <Text style={code}>{r.session.agentId}</Text>
            </Text>
          ),
        ),
      ),
    ];
  }
  const broken = kinds.filter((k) => checks[k].error),
    errors = [...new Set(broken.map((k) => checks[k].error))],
    behind = kinds.filter((k) => old(checks[k])),
    read = kinds.map((k) => checks[k].at).filter(Boolean),
    busy = kinds.some((k) => checks[k].busy);
  const head = { height: 26, justifyContent: 'center' } as const,
    slot = { height: 36, justifyContent: 'center' } as const;
  const status = (
    <PageStatus
      p={p}
      narrow={width < 700}
      busy={busy}
      sources={kinds.map((k) => ({
        key: k,
        label: names[k],
        level: checks[k].error ? 'error' : checks[k].busy ? 'busy' : old(checks[k]) ? 'off' : 'ok',
        word: checks[k].at ? '更新于 ' + stamp(checks[k].at) : checks[k].busy ? '读取中' : '没有数据',
        note: {
          review: undefined,
          patrol: '按执行目录和汇总写入时间匹配会话',
          nightly: '每天各取最近一次定时和手动运行',
        }[k],
      }))}
      word={broken.length ? '读取失败' : behind.length ? '有旧数据' : undefined}
      at={read.length ? Math.min(...read) : undefined}
      onRefresh={() => {
        time(Date.now());
        bump((v) => v + 1);
      }}
      notes={['botlearn-course，日期按 UTC+8。', '未见记录不代表漏跑。刷新只读取结果，不会触发检查。']}
    />
  );
  return (
    <View ref={root} nativeID="wb-daily" onLayout={onWidth} style={{ flex: 1, backgroundColor: p.bg }}>
      <Sheet p={p} scope="wb-daily" />
      {web ? status : <View style={{ alignItems: 'flex-end', padding: 8 }}>{status}</View>}
      <RememberedScroll
        id="daily"
        style={{ flex: 1 }}
        contentContainerStyle={{
          padding: compact ? 12 : 16,
          paddingBottom: 40,
          gap: 10,
          width: '100%',
          maxWidth: 1080,
          alignSelf: 'center',
        }}
      >
        {errors.map((error) => (
          <Notice key={error} kind="blocked" p={p} alert>
            {broken
              .filter((k) => checks[k].error === error)
              .map((k) => names[k])
              .join('、')}
            ：{error}
          </Notice>
        ))}
        <View
          style={{
            borderWidth: 1,
            borderBottomWidth: 0,
            borderColor: p.line,
            borderRadius: 10,
            overflow: 'hidden',
          }}
        >
          <View
            style={{
              flexDirection: 'row',
              gap: 2,
              padding: compact ? 6 : 12,
              borderBottomWidth: 1,
              borderBottomColor: p.line,
            }}
          >
            <View style={{ width: compact ? 88 : 168 }}>
              <View style={head} />
              {kinds.map((k) => (
                <Pressable
                  key={k}
                  accessibilityRole="button"
                  accessibilityLabel={names[k] + '，看近 7 天'}
                  {...selectedState(pick.kind === k)}
                  onPress={() => choose({ kind: k })}
                  style={(s: Press) => ({
                    ...slot,
                    ...choice(pick.kind === k)(s),
                    paddingHorizontal: compact ? 5 : 8,
                  })}
                >
                  <Text style={{ ...type.body, color: p.ink, fontWeight: '600' }}>{names[k]}</Text>
                  {old(checks[k]) && (
                    <Text
                      numberOfLines={1}
                      style={{ ...type.code, fontSize: 11, lineHeight: 14, color: tone('decision', p).text }}
                    >
                      旧数据{compact ? '' : ' · ' + stamp(checks[k].at)}
                    </Text>
                  )}
                </Pressable>
              ))}
            </View>
            {week.map((on) => {
              const active = !pick.kind && on === day,
                short = on === today ? '今天' : on.slice(compact ? 8 : 5);
              return (
                <Pressable
                  key={on}
                  accessibilityRole="button"
                  accessibilityLabel={
                    (on === today ? '今天' : on.slice(5)) +
                    '：' +
                    kinds.map((k) => names[k] + word(k, on)).join('，')
                  }
                  {...selectedState(active)}
                  // 今天不记日期，第二天再打开看的是当天。
                  onPress={() => choose(on === today ? {} : { day: on })}
                  style={(s: Press) => ({
                    ...choice(active)(s),
                    flex: 1,
                    minWidth: 0,
                    paddingHorizontal: compact ? 2 : 4,
                  })}
                >
                  <View style={head}>
                    <Text
                      numberOfLines={1}
                      style={{
                        ...type.code,
                        fontSize: 11.5,
                        textAlign: 'center',
                        color: active || on === today ? p.ink : p.muted,
                      }}
                    >
                      {short}
                    </Text>
                  </View>
                  {kinds.map((k) => {
                    const s = state(k, on),
                      color = s && tone(faces[s].bucket, p);
                    return (
                      <View key={k} style={slot}>
                        <View
                          testID="daily-cell"
                          style={{
                            height: 28,
                            borderRadius: 5,
                            alignItems: 'center',
                            justifyContent: 'center',
                            backgroundColor: color ? color.wash : 'transparent',
                            borderWidth: 1,
                            borderColor: color ? color.edge : p.line,
                          }}
                        >
                          {s && <Glyph mark={faces[s].mark} color={color!.mark} cut={p.bg} />}
                        </View>
                      </View>
                    );
                  })}
                </Pressable>
              );
            })}
          </View>
          <GroupBar
            title={pick.kind ? names[pick.kind] : day === today ? '今天' : day.slice(5)}
            note={pick.kind ? '近 7 天' : day === today ? day.slice(5) : undefined}
            p={p}
          />
          {pick.kind
            ? checks[pick.kind].at
              ? [...week]
                  .reverse()
                  .flatMap((on) => results(pick.kind!, on, on === today ? '今天' : on.slice(5)))
              : results(pick.kind, today, '今天')
            : kinds.flatMap((k) => results(k, day, names[k]))}
        </View>
        {!!failed && (
          <Text selectable style={muted}>
            {failed}
          </Text>
        )}
      </RememberedScroll>
    </View>
  );
}
