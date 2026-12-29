import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useRpc, openExternalUrl } from '@getpaseo/plugin/client';
import { dailyRead, kinds, names, localDay, type Entry, type Kind } from '../shared/daily';
import type { Palette } from './board';
type Props = {
  online: (id: string) => boolean;
  visible: boolean;
  open: (session: NonNullable<Entry['session']>) => void;
  p: Palette;
};
const line = { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10 } as const;
function DailyCard({
  kind,
  p,
  online,
  open,
  visible,
  tick,
  now,
}: { kind: Kind; tick: number; now: number } & Props) {
  const read = useRpc(dailyRead),
    [data, set] = useState({ at: 0, busy: true, error: '', rows: [] as Entry[] }),
    last = useRef(0);
  const [expanded, expand] = useState(false),
    [failed, warn] = useState('');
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
      if (!stop) timer = setTimeout(load, delay);
    }
    void load();
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [visible, tick, kind, read]);
  const days = Array.from({ length: expanded ? 7 : 1 }, (_, i) => localDay(now - i * 86400000));
  const stale = !!data.error || now - data.at > 360000;
  return (
    <View
      style={{
        gap: 12,
        padding: 16,
        borderWidth: 1,
        borderColor: p.line,
        borderRadius: 14,
        backgroundColor: p.panel,
      }}
    >
      <View style={line}>
        <Text style={{ color: p.ink, fontWeight: '700', fontSize: 17 }}>{names[kind]}</Text>
        <Text style={{ color: p.muted, fontSize: 12 }}>
          {data.busy
            ? '读取中…'
            : data.at
              ? (stale ? '旧数据 · ' : '更新于 ') +
                new Date(data.at + 28800000).toISOString().slice(5, 16).replace('T', ' ')
              : '暂无数据'}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={names[kind] + '历史'}
          onPress={() => expand(!expanded)}
          style={{ marginLeft: 'auto', padding: 6 }}
        >
          <Text style={{ color: p.accent }}>{expanded ? '收起 ↑' : '近 7 天 ↓'}</Text>
        </Pressable>
      </View>
      {!!data.error && <Text style={{ color: p.ink }}>{data.error}</Text>}
      {!!data.at &&
        days.map((day) => {
          const rows = data.rows.filter((r) => r.day === day);
          const missing = !rows.some((r) => !r.manual);
          return (
            <View key={day} style={{ gap: 9, borderTopWidth: 1, borderColor: p.line, paddingTop: 12 }}>
              {missing && (
                <Text style={{ color: p.muted }}>
                  {day.slice(5)}　{kind === 'nightly' ? '未见定时记录' : '未见记录'}
                </Text>
              )}
              {rows.map((r, i) => (
                <View key={i} style={line}>
                  <Text style={{ color: p.muted, fontSize: 13 }}>{day.slice(5)}</Text>
                  <View
                    style={{
                      borderRadius: 6,
                      paddingHorizontal: 8,
                      paddingVertical: 4,
                      backgroundColor:
                        r.state === 'attention' ? '#FFE7CC' : r.state === 'ok' ? '#DDF5E9' : p.tint,
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 13,
                        fontWeight: '600',
                        color: r.state === 'attention' ? '#914309' : r.state === 'ok' ? '#126444' : p.accent,
                      }}
                    >
                      {r.state === 'attention' ? '需关注' : r.state === 'ok' ? '通过' : '待确认'}
                    </Text>
                  </View>
                  <Text style={{ color: p.ink, flexGrow: 1, flexBasis: 280, lineHeight: 21 }}>
                    {r.detail}
                  </Text>
                  {r.session ? (
                    <Pressable
                      accessibilityRole="button"
                      style={{ paddingVertical: 6 }}
                      onPress={async () => {
                        try {
                          warn('');
                          await open(r.session!);
                        } catch (e) {
                          warn(
                            (e instanceof Error ? e.message : '无法打开会话') +
                              ' · ' +
                              r.day +
                              ' · ' +
                              r.session!.agentId,
                          );
                        }
                      }}
                    >
                      <Text style={{ color: p.accent, fontWeight: '600' }}>
                        {r.session.source === 'owner' ? '打开原会话' : '打开匹配会话'}
                      </Text>
                    </Pressable>
                  ) : (
                    kind !== 'nightly' && <Text style={{ color: p.muted, fontSize: 12 }}>未匹配到原会话</Text>
                  )}
                  {r.session && !online(r.session.serverId) && (
                    <View style={{ flexBasis: '100%', gap: 3 }}>
                      <Text style={{ color: p.muted, fontSize: 12 }}>
                        执行机未连接，可能无法打开。可复制会话 ID
                      </Text>
                      <Text selectable style={{ color: p.ink, fontSize: 12 }}>
                        {r.session.agentId}
                      </Text>
                    </View>
                  )}
                  {r.url && (
                    <Pressable
                      accessibilityRole="link"
                      onPress={async () => {
                        try {
                          warn('');
                          await openExternalUrl(r.url!);
                        } catch {
                          warn('打开失败，请复制链接 ' + r.url);
                        }
                      }}
                    >
                      <Text style={{ color: p.accent }}>
                        {kind === 'review' ? '飞书报告 ↗' : '运行详情 ↗'}
                      </Text>
                    </Pressable>
                  )}
                </View>
              ))}
            </View>
          );
        })}
      {!!failed && (
        <Text selectable style={{ color: p.muted }}>
          {failed}
        </Text>
      )}
    </View>
  );
}
export function DailyView({ p, visible, online, open }: Props) {
  const [tick, bump] = useState(0),
    [now, time] = useState(Date.now);
  useEffect(() => {
    if (!visible) return;
    time(Date.now());
    const id = setInterval(() => time(Date.now()), 15000);
    return () => clearInterval(id);
  }, [visible]);
  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 14, gap: 12 }}>
      <View style={line}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontWeight: '700', fontSize: 21, color: p.ink }}>每日检查</Text>
          <Text style={{ color: p.muted, fontSize: 12, marginTop: 5 }}>
            botlearn-course · {localDay(now)} · UTC+8
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            time(Date.now());
            bump((v) => v + 1);
          }}
          style={{ backgroundColor: p.tint, borderRadius: 8, padding: 10 }}
        >
          <Text style={{ color: p.accent, fontWeight: '600' }}>刷新结果</Text>
        </Pressable>
      </View>
      {kinds.map((k) => (
        <DailyCard
          online={online}
          open={open}
          key={k}
          kind={k}
          p={p}
          visible={visible}
          tick={tick}
          now={now}
        />
      ))}
      <Text style={{ color: p.muted, fontSize: 12, lineHeight: 19 }}>
        巡检按执行目录和汇总写入时间匹配会话。夜间检查分别列出每天最近一次定时和手动运行。未见记录不代表漏跑。刷新只读取结果。
      </Text>
    </ScrollView>
  );
}
