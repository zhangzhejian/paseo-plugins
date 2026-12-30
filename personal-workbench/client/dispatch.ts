import type { Report } from './acceptance';
import { useSyncExternalStore } from 'react';
import { labels, type Task } from '../shared/model';
import { LaunchError, type Made, type LaunchApi, type Site, type Preset, type Job } from './launch';
import type { PreparedReply, ReplyApi } from './reply-api';

type Dispatch = {
  state: 'sending' | 'sent' | 'uncertain' | 'failed';
  text: string;
  made?: Made;
  previous?: string;
  token?: string;
  report?: Report;
  checked?: string;
  retry?: { key: string; host: string; preset: string };
};
type Attempt = Dispatch & { testUrls?: string[] };
type Run = (phase: (text: string) => void) => Promise<Attempt>;

// One store per installation. Keep navigation and progress independent of the form lifetime.
export class Dispatches {
  private records = new Map<string, Dispatch>();
  private listeners = new Set<() => void>();
  snapshot = () => this.records;
  subscribe = (notify: () => void) => {
    this.listeners.add(notify);
    return () => {
      this.listeners.delete(notify);
    };
  };

  start(keys: string[], run: Run, retry?: Dispatch['retry']) {
    if (!keys.length || keys.some((k) => this.records.get(k)?.state === 'sending')) return false;
    let finished = false;
    const update = (record: Attempt) => {
      if (finished) return;
      finished = record.state !== 'sending';
      this.records = new Map(this.records);
      for (const key of keys) {
        const { testUrls, ...entry } = record;
        this.records.set(key, testUrls && !testUrls.includes(key) ? { ...entry, token: undefined } : entry);
      }
      this.listeners.forEach((fn) => fn());
    };
    const phase = (text: string) => update({ state: 'sending', text });
    phase('正在派发…');
    void (async () => {
      try {
        update(await run(phase));
      } catch (error) {
        const failure = error instanceof LaunchError ? error : undefined;
        update({
          state: failure?.made?.agentId ? 'uncertain' : 'failed',
          text: error instanceof Error ? error.message : '派发失败，请核对原会话',
          made: failure?.made,
          retry: failure?.spent ? undefined : retry,
        });
      }
    })();
    return true;
  }

  recordReports(token: string, results: Map<string, Report>, revision: string) {
    let next: Map<string, Dispatch> | undefined;
    for (const [url, record] of this.records) {
      if (record.token !== token) continue;
      const report = results.get(url.split('/').at(-1)!) ?? record.report;
      if (record.report?.text === report?.text && record.checked === revision) continue;
      next ??= new Map(this.records);
      next.set(url, { ...record, report, checked: revision });
    }
    if (!next) return;
    this.records = next;
    this.listeners.forEach((fn) => fn());
  }

  launch(keys: string[], api: LaunchApi, site: Site, preset: Preset, job: Job, testUrls: string[]) {
    return this.start(
      keys,
      async (phase) => ({
        state: 'sent',
        text: '已派发到新会话',
        token: testUrls.length ? job.key : undefined,
        testUrls,
        made: await api.start(site, preset, job, phase),
      }),
      keys.length === 1 ? { key: job.key, host: site.host.id, preset: preset.id } : undefined,
    );
  }

  send(
    keys: string[],
    api: ReplyApi,
    target: PreparedReply,
    prompt: string,
    acceptance?: { token: string; urls: string[] },
  ) {
    return this.start(keys, async () => {
      const state = await api.send(target, prompt);
      return {
        state,
        text: state === 'sent' ? '已发送给 Agent' : '发送结果待核对，请查看原会话，勿重复发送',
        made: {
          hostId: target.task.hostId!,
          workspaceId: target.task.workspaceId ?? '',
          agentId: target.task.id,
        },
        previous: target.task.revision,
        token: acceptance?.token,
        testUrls: acceptance?.urls,
      };
    });
  }
}

export function progress(record: Dispatch, tasks: Task[]) {
  const { made, state, text } = record;
  if (state !== 'sent')
    return {
      text: state === 'failed' ? '派发失败 · ' + text : text,
      busy: state === 'sending',
      warning: state !== 'sending',
    };
  const task = made?.agentId && tasks.find((t) => t.hostId === made.hostId && t.id === made.agentId);
  if (!task || task.stale || task.warning || (task.revision === record.previous && task.bucket !== 'running'))
    return { text: text + ' · 会话状态待同步', busy: false, awaitingSync: true, warning: false };
  if (record.token) {
    const busy = task.bucket === 'running';
    const state = busy
      ? '验收进行中'
      : ['accepted', 'review'].includes(task.bucket)
        ? '验收结果待核对'
        : labels[task.bucket];
    const description = record.report?.text;
    const current =
      !busy && description?.startsWith('实测中') ? description.replace('实测中', state) : description;
    return {
      text: '已派发 · ' + (current ?? state),
      busy,
      warning: record.report?.warning || (!busy && !record.report),
    };
  }
  return {
    text: '已派发 · 会话' + labels[task.bucket],
    busy: task.bucket === 'running',
    warning: ['decision', 'action', 'blocked'].includes(task.bucket),
  };
}

export function useDispatches(store: Dispatches, tasks: Task[]) {
  const records = useSyncExternalStore(store.subscribe, store.snapshot);
  return (key: string) => {
    const record = records.get(key);
    return record && { ...record, ...progress(record, tasks) };
  };
}
