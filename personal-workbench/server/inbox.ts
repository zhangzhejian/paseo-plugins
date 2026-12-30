import { businessReader } from './business';
import { businessRead } from '../shared/business';
import { Plans } from './inbox-plans';
import { plansRead, plansWrite } from '../shared/inbox-desk';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile, rename, unlink } from 'node:fs/promises';
import { dirname } from 'node:path';
import { z } from 'zod';
import {
  inboxRead,
  inboxFinish,
  inboxReview,
  inboxHistory,
  recordSchema,
  recordInput,
  target,
  type Item,
  type Review,
} from '../shared/inbox';
import type { PluginServerContext } from '@getpaseo/plugin/server';

type Run = (bin: 'gh' | 'lark-cli', args: string[]) => Promise<string>;
const run: Run = async (bin, args) => {
  const env = {
    ...process.env,
    PATH: [process.env.PATH, '/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', '/bin']
      .filter(Boolean)
      .join(':'),
    GH_PROMPT_DISABLED: '1',
    LARKSUITE_CLI_NO_UPDATE_NOTIFIER: '1',
    LARKSUITE_CLI_NO_SKILLS_NOTIFIER: '1',
  };
  const { stdout } = await promisify(execFile)(bin, args, { timeout: 60000, maxBuffer: 16000000, env });
  return stdout;
};
function hash(...parts: unknown[]) {
  return createHash('sha256').update(JSON.stringify(parts)).digest('hex');
}
const githubSchema = z.array(
  z.object({
    number: z.number().int().positive(),
    repository: z.object({ nameWithOwner: z.string().regex(/^[a-z0-9_.-]+\/[a-z0-9_.-]+$/i) }),
    title: z.string(),
    updatedAt: z.string(),
    labels: z.array(z.object({ name: z.string() })),
  }),
);
export async function github(exec = run): Promise<Item[]> {
  const items = new Map<string, Item>();
  for (const filter of ['--author=@me', '--assignee=@me']) {
    const rows = githubSchema.parse(
      JSON.parse(
        await exec('gh', [
          'search',
          'issues',
          filter,
          '--state=open',
          '--limit',
          '1000',
          '--json',
          'number,repository,title,updatedAt,labels',
        ]),
      ),
    );
    if (rows.length >= 1000) throw Error('达到 GitHub 搜索上限');
    for (const row of rows) {
      const project = row.repository.nameWithOwner,
        id = 'gh:' + project.toLowerCase() + '#' + row.number;
      items.set(id, {
        id,
        source: 'GitHub',
        project,
        title: row.title,
        tags: row.labels.map((l) => l.name),
        url: 'https://github.com/' + project + '/issues/' + row.number,
        due: '',
        revision: row.updatedAt,
      });
    }
  }
  return [...items.values()];
}
const larkSchema = z.object({
  ok: z.literal(true),
  data: z.object({
    has_more: z.literal(false),
    items: z.array(
      z.object({
        guid: z.string().uuid(),
        created_at: z.string().nullish(),
        completed: z.boolean(),
        due_at: z.string().nullable().optional(),
        summary: z.string(),
        url: z.string().regex(/^https:\/\/applink\.(feishu\.cn|larksuite\.com)\//),
      }),
    ),
  }),
});
export async function lark(exec = run): Promise<Item[]> {
  const rows = larkSchema.parse(
    JSON.parse(
      await exec('lark-cli', [
        'task',
        '+get-my-tasks',
        '--as',
        'user',
        '--complete=false',
        '--page-all',
        '--format',
        'json',
      ]),
    ),
  ).data.items;
  return rows
    .filter((r) => !r.completed)
    .map((r) => {
      const title = r.summary,
        due = r.due_at || '',
        tag = title.match(/^\[(以后|等外部|可选)\]/)?.[1];
      const project =
        title.replace(/^\[[^\]]+\]\s*/, '').match(/^([\w./\u4e00-\u9fff-]+)\s*[:：]/)?.[1] || '未分类';
      return {
        id: 'fs:' + r.guid,
        title,
        project,
        due,
        source: '飞书',
        url: r.url,
        tags: [tag || '待办'],
        revision: hash(title, due),
        created: r.created_at || undefined,
      };
    });
}
function feed() {
  return { items: [] as Item[], busy: false, at: 0, error: '', attempt: 0 };
}
export class Inbox {
  private feeds = { github: feed(), lark: feed() };
  private generation = 0;
  private pending = new Set<string>();
  private queue: Promise<unknown> = Promise.resolve();
  constructor(
    private file: string,
    private exec: Run = run,
  ) {}
  private refresh(key: keyof Inbox['feeds'], force: boolean) {
    const f = this.feeds[key];
    if (f.busy || this.pending.size || Date.now() - f.attempt < (force ? 5000 : 300000)) return;
    f.busy = true;
    f.attempt = Date.now();
    void (key === 'github' ? github : lark)(this.exec)
      .then((items) => {
        f.items = items;
        f.at = Date.now();
        f.error = '';
      })
      .catch((e) => {
        f.error =
          e.message === '达到 GitHub 搜索上限'
            ? e.message
            : '同步失败，请检查安装主机的 ' + (key === 'github' ? 'gh' : 'lark-cli') + ' 登录、权限和网络';
      })
      .finally(() => {
        f.busy = false;
        this.generation++;
      });
  }
  read({ offset, force }: { offset: number; force: boolean }) {
    if (!offset) {
      this.refresh('github', force);
      this.refresh('lark', force);
    }
    const { github: g, lark: l } = this.feeds;
    const items = g.items.concat(l.items),
      page: Item[] = [];
    let size = 0;
    for (const i of items.slice(offset)) {
      size += Buffer.byteLength(JSON.stringify(i)) + 1;
      if (size > 26000 && page.length) break;
      page.push(i);
    }
    const status = ({ busy, at, error }: ReturnType<typeof feed>) => ({ busy, at, error });
    return {
      items: page,
      github: status(g),
      lark: status(l),
      more: offset + page.length < items.length,
      generation: this.generation,
    };
  }
  private current(input: z.infer<typeof target>) {
    const f = input.id.startsWith('gh:') ? this.feeds.github : this.feeds.lark;
    const item = f.items.find((i) => i.id === input.id);
    if (
      !item ||
      item.revision !== input.revision ||
      f.busy ||
      f.error ||
      Date.now() - f.at > 600000 ||
      this.pending.has(input.id)
    )
      throw Error('来源已变化或不可用，请刷新后确认');
    return { item, f };
  }
  async finish(input: z.infer<typeof target>) {
    const { item: i, f } = this.current(input);
    this.pending.add(i.id);
    let writing = false;
    try {
      if (i.source === '飞书') {
        const guid = i.id.slice(3);
        const res = JSON.parse(
          await this.exec('lark-cli', [
            'task',
            'tasks',
            'get',
            '--params',
            JSON.stringify({ task_guid: guid }),
            '--as',
            'user',
          ]),
        );
        const t = res.data?.task;
        if (
          !res.ok ||
          t?.guid !== guid ||
          t.status !== 'todo' ||
          t.summary !== i.title ||
          Number(t.due?.timestamp || 0) !== (i.due ? Date.parse(i.due) : 0)
        )
          throw Error();
        writing = true;
        const r = JSON.parse(
          await this.exec('lark-cli', ['task', '+complete', '--as', 'user', '--task-id', guid]),
        );
        if (!r.ok || r.data?.status !== 'done' || !(Number(r.data.completed_at) > 0)) throw Error();
      } else {
        const check = async () =>
          JSON.parse(await this.exec('gh', ['issue', 'view', i.url, '--json', 'url,title,state,updatedAt']));
        const t = await check();
        if (t.url !== i.url || t.title !== i.title || t.state !== 'OPEN' || t.updatedAt !== i.revision)
          throw Error();
        writing = true;
        await this.exec('gh', ['issue', 'close', i.url, '--reason', 'completed']);
        if ((await check()).state !== 'CLOSED') throw Error();
      }
      f.items = f.items.filter((row) => row.id !== i.id);
      this.generation++;
      return { done: true };
    } catch {
      f.attempt = 0;
      f.error = writing ? '写入结果未确认，请查看原文后刷新' : '来源核对失败，请刷新';
      throw Error(f.error);
    } finally {
      this.pending.delete(i.id);
    }
  }
  async history(offset: number) {
    let text: string;
    try {
      text = await readFile(this.file, 'utf8');
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return [];
      throw Error('验收记录读取失败');
    }
    return recordSchema.array().parse(JSON.parse(text)).slice(offset);
  }
  review(input: z.infer<typeof recordInput>) {
    const work = this.queue.then(async () => {
      const history = await this.history(0);
      const { item } = this.current(input);
      const entry: Review = { ...input, title: item.title, url: item.url, at: new Date().toISOString() };
      await mkdir(dirname(this.file), { recursive: true, mode: 0o700 });
      const tmp = this.file + '.' + randomUUID();
      try {
        await writeFile(tmp, JSON.stringify([entry, ...history]), { flag: 'wx', mode: 0o600 });
        await rename(tmp, this.file);
      } finally {
        await unlink(tmp).catch(() => {});
      }
      return entry;
    });
    this.queue = work.catch(() => {});
    return work;
  }
}
export function registerInbox(server: PluginServerContext, file: string) {
  const business = businessReader(dirname(file) + '/business-source.json', run);
  server.handle(businessRead, ({ force }) => business(force));
  const inbox = new Inbox(file);
  const plans = new Plans(file + '.plans.json');
  server.handle(plansRead, async ({ offset }) => (await plans.read()).slice(offset, offset + 10));
  server.handle(plansWrite, (input) => plans.update(input));
  server.handle(inboxRead, (input) => inbox.read(input));
  server.handle(inboxFinish, (input) => inbox.finish(input));
  server.handle(inboxReview, (input) => inbox.review(input));
  server.handle(inboxHistory, async (input) => (await inbox.history(input.offset)).slice(0, 3));
}
