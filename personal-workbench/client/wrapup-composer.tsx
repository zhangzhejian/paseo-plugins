import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  useAgents,
  useComposer,
  useComposers,
  type PluginComposer,
  type PluginClientContext,
  type PluginComposerItemProps,
} from '@getpaseo/plugin/client';
import { Action } from '@getpaseo/plugin/client/ui';
import { sendWrapup, matchesComposer } from './wrapup-target';

export function wrapupComposer(client: PluginClientContext) {
  // The pill slot supplies the visible agent IDs. Render the action in the lower toolbar.
  const visible = new Map<string, number>();
  const listeners = new Set<() => void>();
  let ids: string[] = [];
  function subscribe(fn: () => void) {
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }
  function change(id: string, delta: number) {
    const count = (visible.get(id) ?? 0) + delta;
    if (count) visible.set(id, count);
    else visible.delete(id);
    ids = Array.from(visible.keys());
    listeners.forEach((fn) => fn());
  }
  function Visible({ agentId }: { agentId: string }) {
    useEffect(() => {
      if (!agentId) return;
      change(agentId, 1);
      return () => change(agentId, -1);
    }, [agentId]);
    return null;
  }
  function WrapupAction({ agentId, composer }: { agentId: string; composer: PluginComposer }) {
    const bound = useComposers({ agentId });
    const lock = useRef(false);
    const [sent, setSent] = useState(false);
    useEffect(() => {
      if (!sent) return;
      const timer = setTimeout(() => {
        lock.current = false;
        setSent(false);
      }, 5000);
      return () => clearTimeout(timer);
    }, [sent]);
    if (!matchesComposer(composer, bound)) return null;
    // Paseo supplies the toolbar icon, tooltip, overflow row and pending/error feedback.
    return (
      <Action
        title={sent ? '收尾已发送' : '收尾归档'}
        icon={sent ? 'Check' : 'Archive'}
        disabled={sent}
        onPress={async () => {
          if (lock.current) return;
          lock.current = true;
          try {
            await sendWrapup(client, agentId, composer, bound);
            setSent(true);
          } catch (error) {
            lock.current = false;
            throw error;
          }
        }}
      />
    );
  }
  function Toolbar({ candidates }: { candidates: readonly string[] }) {
    const composer = useComposer();
    if (composer.context !== 'agent') return null;
    return (
      <>
        {candidates.map((id) => (
          <WrapupAction key={id} agentId={id} composer={composer} />
        ))}
      </>
    );
  }
  function Wrapup() {
    const candidates = useSyncExternalStore(subscribe, () => ids);
    return <Toolbar candidates={candidates} />;
  }
  function Legacy({ host }: PluginComposerItemProps) {
    const agents = useAgents({ hosts: [host.id], where: (a) => !a.background });
    return <Toolbar candidates={agents.map((a) => a.id)} />;
  }
  // The minimum supported SDK predates addComposerPillItem.
  const host = client as PluginClientContext & {
    addComposerPillItem?: (item: { id: string; title: string; Component: typeof Visible }) => () => void;
  };
  const off = host.addComposerPillItem?.({ id: 'wrapup-target', title: '收尾归档', Component: Visible });
  const remove = client.addComposerItem({ id: 'wrapup', Component: off ? Wrapup : Legacy });
  return () => {
    remove();
    off?.();
  };
}
