import type { PluginClientContext, PluginComposer } from '@getpaseo/plugin/client';
import { wrapupRpc } from '../shared/rpc';

// Both objects must come from the same React plugin environment. client.composers()
// can return a different wrapper for the same agent on the desktop client.
export function matchesComposer(composer: PluginComposer, bound: readonly PluginComposer[]) {
  return composer.context === 'agent' && bound.includes(composer);
}

export function sendWrapup(
  client: PluginClientContext,
  agentId: string,
  composer: PluginComposer,
  bound: readonly PluginComposer[],
) {
  if (!matchesComposer(composer, bound)) throw Error('会话已变化，请重试');
  return client.rpc(wrapupRpc, { agentId, requireMessage: true });
}
