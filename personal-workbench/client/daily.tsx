import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useRpc, openExternalUrl } from '@getpaseo/plugin/client';
import { dailyRead, kinds, names, localDay, type Entry, type Kind } from '../shared/daily';
import type { Bucket } from '../shared/model';
import { Glyph, type Mark } from './icons';
import { StatusMotion } from './motion';
import { tone, type, type Palette } from './theme';
import { Button, Notice, Pane, Sheet, StatusBar, useOwnWidth, type Press } from './ui';
type Props = {
  online: (id: string) => boolean;
  open: (session: NonNullable<Entry['session']>) => void;
  visible: boolean;
  p: Palette;
};
const row = { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 } as const;
const faces: Record<Entry['state'], { bucket: Bucket; mark: Mark; text: string }> = {
  ok: { bucket: 'accepted', mark: 'accepted', text: '通过' },
  attention: { bucket: 'decision', mark: 'attention', text: '需关注' },
  pending: { bucket: 'unknown', mark: 'unknown', text: '待确认' },
};
/** 一天有多条记录时，格子显示最需要注意的那条。 */
const worst = (rows: Entry[]) =>
  (['attention', 'pending', 'ok'] as const).find((state) => rows.some((r) => r.state === state));
function DailyCard({
  kind,
  online,
  open,
  p,
  visible,
  tick,
  now,
  last: bottom,
}: { kind: Kind; tick: number; now: number; last: boolean } & Props) {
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
  const week = Array.from({ length: 7 }, (_, i) => localDay(now - i * 86400000)),
    days = expanded ? week : week.slice(0, 1);
  const stale = !!data.error || now - data.at > 360000;
  const stamp = data.at ? new Date(data.at + 28800000).toISOString().slice(5, 16).replace('T', ' ') : '';
  const missing = kind === 'nightly' ? '未见定时记录' : '未见记录';
  const date = { ...type.code, color: p.muted, width: 44, lineHeight: 21 } as const;
  const line = (key: string, mark: ReactNode, children: ReactNode) => (
    <View
      key={key}
      style={{ flexDirection: 'row', gap: 10, paddingVertical: 8, borderTopWidth: 1, borderTopColor: p.line }}
    >
      <View style={{ width: 14, height: 21, justifyContent: 'center' }}>{mark}</View>
      <View style={{ ...row, flex: 1, minWidth: 0, columnGap: 12, rowGap: 0 }}>{children}</View>
    </View>
  );
  return (
    <Pane
      title={names[kind]}
      note={data.busy ? '读取中…' : data.at ? (stale ? '旧数据 · ' : '更新于 ') + stamp : '暂无数据'}
      right={
        <Button
          label={names[kind] + '历史'}
          text={expanded ? '收起' : '近 7 天明细'}
          trailing={expanded ? 'up' : 'down'}
          expanded={expanded}
          kind="ghost"
          onPress={() => expand(!expanded)}
          p={p}
          small
        />
      }
      p={p}
      last={bottom}
    >
      <View style={{ gap: 12 }}>
        {!!data.error && (
          <Notice kind="blocked" p={p} alert>
            {data.error}
          </Notice>
        )}
        <View style={{ flexDirection: 'row', gap: 4 }}>
          {[...week].reverse().map((day, i) => {
            const rows = data.rows.filter((r) => r.day === day),
              seen = rows.some((r) => !r.manual),
              state = seen ? worst(rows) : undefined,
              color = state && tone(faces[state].bucket, p);
            return (
              <View
                key={day}
                testID="daily-cell"
                accessibilityRole="image"
                accessibilityLabel={day.slice(5) + ' ' + (state ? faces[state].text : missing)}
                style={{ flex: 1, minWidth: 0, gap: 4 }}
              >
                <View
                  style={{
                    height: 30,
                    borderRadius: 5,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: color ? color.wash : 'transparent',
                    borderWidth: 1,
                    borderColor: color ? color.edge : p.line,
                  }}
                >
                  {state && <Glyph mark={faces[state].mark} color={color!.mark} cut={p.bg} />}
                </View>
                <Text
                  numberOfLines={1}
                  style={{
                    ...type.code,
                    fontSize: 11,
                    lineHeight: 16,
                    textAlign: 'center',
                    color: i === 6 ? p.ink : p.muted,
                  }}
                >
                  {i === 6 ? '今天' : day.slice(5)}
                </Text>
              </View>
            );
          })}
        </View>
        {!data.at && data.busy && (
          <View style={{ ...row, height: 21 }}>
            <StatusMotion bucket="running" color={tone('running', p).mark} p={p} />
            <Text style={{ ...type.meta, color: p.muted }}>正在读取最近 7 天的结果</Text>
          </View>
        )}
        {!!data.at && (
          <View>
            {days.flatMap((day) => {
              const rows = data.rows.filter((r) => r.day === day);
              return [
                ...(rows.some((r) => !r.manual)
                  ? []
                  : [
                      line(
                        day,
                        <Glyph mark="unknown" color={p.faint} cut={p.bg} />,
                        <>
                          <Text style={date}>{day.slice(5)}</Text>
                          <Text style={{ ...type.body, color: p.muted }}>{missing}</Text>
                        </>,
                      ),
                    ]),
                ...rows.map((r, i) =>
                  line(
                    day + i,
                    <Glyph
                      mark={faces[r.state].mark}
                      color={tone(faces[r.state].bucket, p).mark}
                      cut={p.bg}
                    />,
                    <>
                      <Text style={date}>{day.slice(5)}</Text>
                      <Text
                        style={{
                          ...type.body,
                          width: 46,
                          fontWeight: '600',
                          color: tone(faces[r.state].bucket, p).text,
                        }}
                      >
                        {faces[r.state].text}
                      </Text>
                      <Text
                        style={{ ...type.body, color: p.ink, flexGrow: 1, flexShrink: 1, flexBasis: 240 }}
                      >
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
                          <Text style={{ color: p.ink, fontWeight: '600' }}>
                            {r.session.source === 'owner' ? '打开原会话' : '打开匹配会话'}
                          </Text>
                        </Pressable>
                      ) : (
                        kind !== 'nightly' && (
                          <Text style={{ color: p.muted, fontSize: 12 }}>未匹配到原会话</Text>
                        )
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
                          {({ hovered }: Press) => (
                            <Text
                              style={{
                                ...type.meta,
                                lineHeight: 21,
                                color: p.sub,
                                textDecorationLine: hovered ? 'underline' : 'none',
                              }}
                            >
                              {kind === 'review' ? '飞书报告 ↗' : '运行详情 ↗'}
                            </Text>
                          )}
                        </Pressable>
                      )}
                    </>,
                  ),
                ),
              ];
            })}
          </View>
        )}
        {!!failed && (
          <Text selectable style={{ ...type.meta, color: p.muted }}>
            {failed}
          </Text>
        )}
      </View>
    </Pane>
  );
}
export function DailyView({ p, visible, online, open }: Props) {
  const [tick, bump] = useState(0),
    [now, time] = useState(Date.now);
  const root = useRef<View>(null),
    [width, onWidth] = useOwnWidth(root);
  useEffect(() => {
    if (!visible) return;
    time(Date.now());
    const id = setInterval(() => time(Date.now()), 15000);
    return () => clearInterval(id);
  }, [visible]);
  const about =
    '巡检按执行目录和汇总写入时间匹配会话。夜间检查分别列出每天最近一次定时和手动运行。未见记录不代表漏跑。刷新只读取结果。';
  return (
    <View ref={root} nativeID="wb-daily" onLayout={onWidth} style={{ flex: 1, backgroundColor: p.bg }}>
      <Sheet p={p} scope="wb-daily" />
      <View
        style={{
          ...row,
          flexWrap: 'nowrap',
          paddingLeft: 16,
          paddingRight: 12,
          paddingVertical: 7,
          borderBottomWidth: 1,
          borderBottomColor: p.line,
        }}
      >
        <Text accessibilityRole="header" style={{ ...type.heading, color: p.ink }}>
          每日检查
        </Text>
        <Text numberOfLines={1} style={{ ...type.code, color: p.muted, flex: 1, minWidth: 0 }}>
          botlearn-course · {localDay(now)} · UTC+8
        </Text>
        <Button
          label="刷新结果"
          icon="refresh"
          onPress={() => {
            time(Date.now());
            bump((v) => v + 1);
          }}
          p={p}
        />
      </View>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          padding: width < 750 ? 12 : 16,
          gap: 12,
          width: '100%',
          maxWidth: 1080,
          alignSelf: 'center',
        }}
      >
        <View style={{ borderWidth: 1, borderColor: p.line, borderRadius: 10, overflow: 'hidden' }}>
          {kinds.map((k, i) => (
            <DailyCard
              online={online}
              open={open}
              key={k}
              kind={k}
              p={p}
              visible={visible}
              tick={tick}
              now={now}
              last={i === kinds.length - 1}
            />
          ))}
        </View>
        {width < 1080 && <Text style={{ ...type.meta, color: p.muted }}>{about}</Text>}
      </ScrollView>
      {width >= 1080 && <StatusBar text={about} p={p} />}
    </View>
  );
}
