import { useEffect, useRef, useState } from 'react';
import {
  useAgents,
  useComposer,
  type PluginClientContext,
  type PluginComposerItemProps,
} from '@getpaseo/plugin/client';
import { usePalette } from './theme';
import { Button } from './ui';
import { sendWrapup, wrapupTarget } from './wrapup-target';

export function wrapupComposer(client: PluginClientContext) {
  function Wrapup({ host, theme }: PluginComposerItemProps) {
    const p = usePalette(theme);
    const composer = useComposer();
    const agents = useAgents({ hosts: [host.id], where: (a) => !a.background });
    const previous = useRef<string | undefined>(undefined);
    const agentId = wrapupTarget(client, composer, agents, previous.current);
    useEffect(() => {
      previous.current = agentId;
    }, [agentId]);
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
    if (!agentId) return null;
    async function send(id: string) {
      if (lock.current) return;
      lock.current = true;
      setMessage('发送中…');
      try {
        await sendWrapup(client, id, composer);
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
  return client.addComposerItem({ id: 'wrapup', Component: Wrapup });
}
