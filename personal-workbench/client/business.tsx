import { useEffect, useState } from 'react';
import { View, Text } from 'react-native';
import { useRpc, openExternalUrl } from '@getpaseo/plugin/client';
import { businessRead, type Signal } from '../shared/business';
import { type, type Palette } from './theme';
import { Button } from './ui';

export function Business({ p, tick }: { p: Palette; tick: number }) {
  const read = useRpc(businessRead);
  const [rows, setRows] = useState<Signal[]>([]);
  const [error, setError] = useState('');
  useEffect(() => {
    let stopped = false,
      timer: ReturnType<typeof setTimeout>;
    async function sync(force: boolean) {
      try {
        const data = await read({ force });
        if (!stopped) {
          setRows(data);
          setError('');
        }
      } catch {
        if (!stopped) {
          setRows([]);
          setError('业务台账读取失败，请刷新重试');
        }
      } finally {
        if (!stopped) timer = setTimeout(() => void sync(false), 300000);
      }
    }
    void sync(tick > 0);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [read, tick]);
  const [expanded, expand] = useState(false);
  if (!rows.length && !error) return null;
  return (
    <View
      style={{
        paddingHorizontal: 16,
        paddingVertical: 10,
        gap: 5,
        borderBottomWidth: 1,
        borderBottomColor: p.line,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Text style={{ ...type.row, color: p.ink, flex: 1 }}>BotLearn · 飞书台账</Text>
        {rows.length > 0 && (
          <Button
            label={expanded ? '收起' : '口径与来源'}
            kind="ghost"
            small
            p={p}
            onPress={() => expand(!expanded)}
          />
        )}
      </View>
      {!!error && <Text style={{ ...type.body, color: p.sub }}>{error}</Text>}
      {rows.map((r) => (
        <View key={r.name} style={{ gap: 3 }}>
          <Text selectable style={{ ...type.body, color: p.ink }}>
            {r.name} · {r.summary}
          </Text>
          {!!r.detail && (
            <Text selectable style={{ ...type.meta, color: p.sub }}>
              {r.detail}
            </Text>
          )}
          {expanded && !!r.basis && (
            <Text selectable style={{ ...type.meta, color: p.sub }}>
              {r.basis}
            </Text>
          )}
          {expanded && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <Text style={{ ...type.meta, color: p.muted }}>读取于 {new Date(r.at).toLocaleString()}</Text>
              {!!r.url && (
                <Button
                  p={p}
                  small
                  label="打开台账"
                  trailing="open"
                  onPress={() => void openExternalUrl(r.url).catch(() => setError('无法打开台账'))}
                />
              )}
            </View>
          )}
        </View>
      ))}
    </View>
  );
}
