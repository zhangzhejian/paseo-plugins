import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useRpc } from '@getpaseo/plugin/client';
import { inboxRead } from '../shared/inbox';
import { acceptanceCount, type Live } from '../shared/prod';
import { useRemembered, useRememberedRef } from './page-memory';
import { dailyRead, localDay, type Kind } from '../shared/daily';
import { age } from '../shared/time';
import { dailySummary, inboxSummary, prodSummary, readInbox, nightlyUntil, type Check, type Reading, type Summary } from './home-sources';
import { tone, type, type Palette } from './theme';
import { Icon } from './icons';
import { useOwnWidth, type Press } from './ui';

// 切到其他分页时，工作台仍挂载在屏幕中，不能让隐藏的首页也在轮询。
export const HomeActive = createContext(true);

function useFeed<T>(read: (active: () => boolean) => Promise<T | undefined>, expires: (data: T) => number) {
  const active = useContext(HomeActive);
  const [value, set] = useState<Reading<T>>();
  const source = useRef({ read, expires });
  source.current = { read, expires };
  useEffect(() => {
    if (!active) return;
    let stopped = false, started = Date.now(), timer: ReturnType<typeof setTimeout>;
    async function poll() {
      let expired = false;
      // 某个 RPC 失联不能让整个概览挂起，迟到的返回值也不再继续分页。
      const timeout = new Promise<null>(resolve => {
        timer = setTimeout(() => { expired = true; resolve(null); }, 45000);
      });
      let data = await Promise.race([source.current.read(() => !stopped && !expired), timeout]).catch(() => null);
      clearTimeout(timer);
      if (stopped) return;
      const now = Date.now();
      if (data === undefined && now - started > 120000) data = null;
      set(data);
      // 只有正在刷新或快照已更换时才短轮询。失败时不强制刷新，沿用服务端冷却时间。
      const delay = data === undefined ? 2000 : data === null ? 60000
        : Math.min(900000, Math.max(30000, source.current.expires(data) - now));
      if (data !== undefined) started = now + delay;
      timer = setTimeout(poll, delay);
    }
    set(undefined);
    void poll();
    return () => { stopped = true; clearTimeout(timer); };
  }, [active]);
  return value;
}

function useDaily(kind: Exclude<Kind, 'nightly'>) {
  const read = useRpc(dailyRead);
  return useFeed(async () => {
    const entry = await read({ kind, force: false });
    if (!entry.busy) return entry;
  }, data => Math.min(data.at + 180000, Date.parse(localDay(Date.now()) + 'T16:00:00Z')));
}

// 夜间结果会查多条提交状态。只在首页缓存 15 分钟，跨北京时间零点重新核对。
// 详情页有更新时优先用该次结果；失败状态也限频，但不会被视为通过。
function useNightly() {
  const read = useRpc(dailyRead);
  const cache = useRememberedRef<{ entry: Check; until: number } | null>('home.nightly', null);
  const [detail] = useRemembered<Check>('daily.nightly', { at: 0, busy: true, error: '', rows: [] });
  return useFeed(async active => {
    const now = Date.now();
    if (!detail.busy && !detail.error && detail.at && nightlyUntil(detail.at) > now &&
      (!cache.current || detail.at > cache.current.entry.at))
      cache.current = { entry: detail, until: nightlyUntil(detail.at) };
    if (cache.current && cache.current.until > now) return cache.current.entry;
    const entry = await read({ kind: 'nightly', force: false });
    if (!entry.busy && active()) {
      cache.current = { entry, until: nightlyUntil(entry.error ? now : entry.at) };
      return entry;
    }
  }, () => cache.current?.until ?? Date.now());
}

export function HomeLinks({ p, now, open }: { p: Palette; now: number; open: (index: number) => void }) {
  const inbox = useRpc(inboxRead), readCount = useRpc(acceptanceCount);
  const count = useFeed(async () => {
    const snapshot = await readCount({});
    if (!snapshot.busy) return snapshot;
  }, data => data.at + 180000);
  const items = useFeed(active => readInbox(inbox, active), data => Math.min(data.github.at, data.lark.at) + 300000);
  const [live] = useRemembered<Live | undefined>('prod.live', undefined);
  const [error] = useRemembered('prod.error.live', '');
  const daily = [useDaily('review'), useDaily('patrol'), useNightly()];
  const root = useRef<View>(null), [width, measure] = useOwnWidth(root), wide = width >= 780;
  const due = useMemo(() => inboxSummary(items, now), [items, now]);
  const links = [
    ['统一待办', 'checks', due],
    ['Prod 发布', 'rocket', prodSummary(count, live, error, now)],
    ['每日检查', 'calendar', dailySummary(daily, now)],
  ] as const;
  function stamp({ at, note }: Summary) {
    return at ? note + ' · ' + age(new Date(at).toISOString(), now) : note;
  }
  return <View ref={root} onLayout={measure} testID="home-sources" style={{
    flexDirection: wide ? 'row' : 'column', borderBottomWidth: 1, borderColor: p.line,
  }}>
    {links.map(([title, icon, item], i) => {
      const ink = item.level === 'error' ? tone('blocked', p).text
        : item.level === 'attention' ? tone('decision', p).text : item.level === 'loading' ? p.muted : p.ink;
      return <Pressable key={title} accessibilityRole="button"
        accessibilityLabel={`${title}，${item.label}，${stamp(item)}`} onPress={() => open(i + 2)}
        style={({ hovered, pressed }: Press) => ({
          flexDirection: 'row', alignItems: 'center', gap: 9, paddingVertical: 10, paddingHorizontal: wide ? 16 : 12,
          backgroundColor: pressed || hovered ? p.raised : p.bg, borderColor: p.line,
          ...(wide ? { flex: 1, minWidth: 0, borderLeftWidth: i ? 1 : 0 } : { borderTopWidth: i ? 1 : 0 }),
        })}>
        <View style={{ flex: 1, gap: 3 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
            <Icon name={icon} color={p.sub} />
            <Text style={{ ...type.body, fontWeight: '600', color: p.ink }}>{title}</Text>
            <Text style={{ ...type.meta, color: p.muted, flex: 1, textAlign: 'right' }}>{stamp(item)}</Text>
          </View>
          <Text style={{ ...type.row, color: ink }}>{item.label}</Text>
        </View>
        <Icon name="right" color={p.muted} />
      </Pressable>;
    })}
  </View>;
}
