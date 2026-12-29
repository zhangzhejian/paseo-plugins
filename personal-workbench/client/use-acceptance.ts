import { useEffect, useSyncExternalStore } from 'react';
import { getPaseoClient } from '@getpaseo/plugin/client';
import type { Task } from '../shared/model';
import { bounded } from './remote-reader';
import { reports, type Report } from './acceptance';
import type { Dispatches } from './dispatch';

// The board omits replies. Read only the dispatched sessions while a relevant page is visible.
export function useAcceptance(store: Dispatches, tasks: Task[], visible: boolean) {
  const records = useSyncExternalStore(store.subscribe, store.snapshot);
  const watched = new Map<string, [string, string, string, string]>();
  if (visible)
    for (const record of records.values()) {
      const { token, made } = record;
      if (!token || !made?.agentId || record.state !== 'sent') continue;
      const task = tasks.find((t) => t.id === made.agentId && t.hostId === made.hostId);
      if (!task || task.stale || task.warning || task.revision === record.previous) continue;
      const revision = task.bucket === 'running' ? '' : task.revision;
      if (!revision || record.checked !== revision)
        watched.set(token, [token, made.hostId, made.agentId, revision]);
    }
  const signature = JSON.stringify([...watched.values()]);
  useEffect(() => {
    let stopped = false;
    const timers = new Set<ReturnType<typeof setTimeout>>();
    async function poll(token: string, host: string, id: string, revision: string) {
      let retry = !revision;
      try {
        const page = await bounded(
          getPaseoClient(host).agents.ref(id).timeline.refetch({ direction: 'tail', limit: 60 }),
        );
        if (stopped) return;
        const messages = [...page.entries]
          .sort((a, b) => a.seqStart - b.seqStart)
          .flatMap((row) => (row.item.type === 'assistant_message' ? [row.item.text] : []));
        const results = new Map<string, Report>();
        for (const message of messages)
          for (const [issue, result] of reports(message, token)) results.set(issue, result);
        store.recordReports(token, results, revision);
      } catch {
        retry = true;
      }
      if (!stopped && retry) {
        const timer = setTimeout(() => {
          timers.delete(timer);
          void poll(token, host, id, revision);
        }, 10000);
        timers.add(timer);
      }
    }
    for (const args of JSON.parse(signature) as [string, string, string, string][]) void poll(...args);
    return () => {
      stopped = true;
      timers.forEach((timer) => clearTimeout(timer));
    };
  }, [store, signature]);
}
