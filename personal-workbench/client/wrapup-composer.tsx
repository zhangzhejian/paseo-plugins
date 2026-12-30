import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  useAgents,
  useComposer,
  useComposers,
  type PluginComposer,
  type PluginClientContext,
  type PluginComposerItemProps,
} from '@getpaseo/plugin/client';
import { usePalette } from './theme';
import { Button } from './ui';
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
  function Action({
    agentId,
    composer,
    theme,
  }: {
    agentId: string;
    composer: PluginComposer;
    theme: PluginComposerItemProps['theme'];
  }) {
    const p = usePalette(theme);
    const bound = useComposers({ agentId });
    const lock = useRef(false);
    const [message, setMessage] = useState('');
    useEffect(() => {
      if (!message || message === '发送中…') return;
      const timer = setTimeout(() => {
        lock.current = false;
        setMessage('');
      }, 5000);
      return () => clearTimeout(timer);
    }, [message]);
    if (!matchesComposer(composer, bound)) return null;
    async function send(id: string) {
      if (lock.current) return;
      lock.current = true;
      setMessage('发送中…');
      try {
        await sendWrapup(client, id, composer, bound);
        setMessage('收尾已发送');
      } catch (error) {
        setMessage(error instanceof Error ? error.message.split('\n')[0] : '发送结果待核对');
      }
    }
    return (
      <Button
        label={message || '收尾归档'}
        icon="archive"
        small
        kind="ghost"
        p={p}
        disabled={!!message}
        onPress={() => void send(agentId)}
      />
    );
  }
  function Toolbar({
    theme,
    candidates,
  }: Pick<PluginComposerItemProps, 'theme'> & { candidates: readonly string[] }) {
    const composer = useComposer();
    if (composer.context !== 'agent') return null;
    return (
      <>
        {candidates.map((id) => (
          <Action key={id} agentId={id} composer={composer} theme={theme} />
        ))}
      </>
    );
  }
  function Wrapup({ theme }: PluginComposerItemProps) {
    const candidates = useSyncExternalStore(subscribe, () => ids);
    return <Toolbar theme={theme} candidates={candidates} />;
  }
  function Legacy({ theme, host }: PluginComposerItemProps) {
    const agents = useAgents({ hosts: [host.id], where: (a) => !a.background });
    return <Toolbar theme={theme} candidates={agents.map((a) => a.id)} />;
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
