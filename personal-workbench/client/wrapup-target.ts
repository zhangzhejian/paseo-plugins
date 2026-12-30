import type { PluginClientContext, PluginComposer } from '@getpaseo/plugin/client';
import { wrapupRpc } from '../shared/rpc';

// The composer item has no agentId. Match the actual composer object, never the
// focused tab, prompt or model, which can belong to another split pane.
export function wrapupTarget(
  client: PluginClientContext,
  composer: PluginComposer,
  agents: readonly { id: string }[],
  previous?: string,
) {
  if (composer.context !== 'agent') return;
  const matches = (agentId: string) => client.composers({ agentId }).includes(composer);
  if (previous && agents.some((a) => a.id === previous) && matches(previous)) return previous;
  return agents.find((a) => matches(a.id))?.id;
}

export function sendWrapup(client: PluginClientContext, agentId: string, composer: PluginComposer) {
  if (!client.composers({ agentId }).includes(composer)) throw Error('会话已变化，请重试');
  return client.rpc(wrapupRpc, { agentId, requireMessage: true });
}
