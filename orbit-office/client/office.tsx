import { useEffect, useRef, useState } from 'react';
import { View, Text, Pressable, Platform } from 'react-native';
import { AgentChat, ScrollView } from '@getpaseo/plugin/client/ui';
import { usePaseo, type PluginScreenProps } from '@getpaseo/plugin/client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { mount } from './web';
import { loadPrefs, savePrefs } from './prefs';
import { type AgentRow, listAgents, summary } from './agents';

export function Office(props: PluginScreenProps) {
  return <HostOffice key={props.host.id} {...props} />;
}
function HostOffice({ theme, host, layout, navigation }: PluginScreenProps) {
  const api = usePaseo();
  const queries = useQueryClient();
  const [selected, select] = useState<AgentRow | null>(null);
  const [fallback, showList] = useState(Platform.OS !== 'web');
  const node = useRef<View>(null);
  const open = (row: AgentRow) => {
    if (typeof AgentChat === 'function') select(row);
    else navigation?.openAgent({ agentId: row.id, serverId: host.id });
  };
  const current = useRef(open);
  current.current = open;
  const rows = useQuery({
    queryKey: ['orbit-office', host.id, 'agents'],
    queryFn: () => listAgents(api),
    enabled: fallback,
    refetchInterval: fallback ? 30000 : false,
    retry: false,
  });
  useEffect(() => {
    if (fallback) return;
    let active = true;
    const allowed = new Map<string, AgentRow>();
    const busy = new Set<string>();
    async function handle(path: string, body: unknown) {
      if (!active) throw Error();
      if (path === 'agents') {
        const agents = await queries.fetchQuery({
          queryKey: ['orbit-office', host.id, 'agents'],
          queryFn: () => listAgents(api),
          staleTime: 0,
          retry: false,
        });
        allowed.clear();
        for (const row of agents) allowed.set(row.id, row);
        return agents;
      }
      if (path === 'prefs') return body === undefined ? loadPrefs(host.id) : savePrefs(host.id, body);
      const [action, id, other] = path.split('/');
      const row = allowed.get(id);
      if (!row || other !== undefined) throw Error();
      if (action === 'chat') {
        current.current(row);
        return true;
      }
      if (action === 'read') {
        const text = await queries.fetchQuery({
          queryKey: ['orbit-office', host.id, 'summary', id],
          queryFn: () => summary(api, id),
          retry: false,
          staleTime: 6000,
          gcTime: 20000,
        });
        return { messages: text ? [{ role: 'assistant', text }] : [] };
      }
      if (action === 'send' && !busy.has(id)) {
        const msg = body as { confirm?: string; text?: string };
        if (msg?.confirm !== id || typeof msg.text !== 'string' || !msg.text.trim() || msg.text.length > 3000)
          throw Error();
        busy.add(id);
        try {
          await api.agents.ref(id).send(msg.text.trim(), { activeTurnBehavior: 'queue' });
          return { ok: true };
        } finally {
          busy.delete(id);
        }
      }
      throw Error();
    }
    const destroy = mount(node.current, handle, () => showList(true));
    return () => {
      active = false;
      destroy();
    };
  }, [host.id, api, queries, fallback]);

  const c = theme.colors,
    size = theme.fontSize?.base ?? 14;
  const label = { color: c.foreground, fontSize: size };
  const padding = layout.compact ? 12 : 20;
  return (
    <View style={{ flex: 1, backgroundColor: c.surface0 }}>
      {!fallback ? (
        <View ref={node} collapsable={false} style={{ flex: 1, overflow: 'hidden' }} />
      ) : (
        <ScrollView style={{ flex: 1 }}>
          <View style={{ padding, gap: 12 }}>
            <Text style={label}>{host.label} · 会话目录</Text>
            <Text style={{ color: c.foregroundMuted, fontSize: size }}>
              当前使用列表视图。三维场景需要支持图形加速的桌面客户端。
            </Text>
            {Platform.OS === 'web' && (
              <Pressable onPress={() => showList(false)}>
                <Text style={{ color: c.accent, fontSize: size }}>重新载入场景</Text>
              </Pressable>
            )}
            {rows.isPending && <Text style={label}>正在连接…</Text>}
            {rows.isError && (
              <Pressable onPress={() => void rows.refetch()}>
                <Text style={label}>读取失败，点击重试</Text>
              </Pressable>
            )}
            {rows.data?.map((a) => (
              <Pressable
                key={a.id}
                onPress={() => open(a)}
                style={{ padding, borderRadius: 10, backgroundColor: c.surface1 }}
              >
                <Text style={label}>{a.name}</Text>
                <Text style={{ color: c.foregroundMuted, fontSize: size }}>
                  {a.project} · {a.provider}
                </Text>
              </Pressable>
            ))}
          </View>
        </ScrollView>
      )}
      {selected && (
        <View style={{ position: 'absolute', inset: 0, backgroundColor: c.surface0 }}>
          <View style={{ padding, gap: 14, alignItems: 'center', flexDirection: 'row' }}>
            <Pressable onPress={() => select(null)}>
              <Text style={{ color: c.accent, fontSize: size }}>返回办公室</Text>
            </Pressable>
            <Text numberOfLines={1} style={[label, { flex: 1 }]}>
              {selected.name}
            </Text>
            {navigation && (
              <Pressable onPress={() => navigation.openAgent({ agentId: selected.id, serverId: host.id })}>
                <Text style={label}>在工作区打开</Text>
              </Pressable>
            )}
          </View>
          <View style={{ flex: 1 }}>
            <AgentChat agentId={selected.id} hostId={host.id} composer={false} />
          </View>
        </View>
      )}
    </View>
  );
}
