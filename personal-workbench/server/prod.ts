import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { PluginServerContext } from '@getpaseo/plugin/server';
import {
  liveSchema,
  filesSchema,
  prodRead,
  acceptanceCount,
  acceptanceLimit,
  repo,
  services,
  type Service,
  type Change,
  type Ticket,
  type Live,
} from '../shared/prod';
import { lark } from './inbox';
import { files } from './prod-files';

type Run = (bin: 'gh' | 'kubectl', args: string[]) => Promise<string>;
const sourceSchema = z.object({
  profile: z.string().min(1),
  context: z.string().min(1),
  namespace: z.string().min(1),
  repository: z.string().regex(/^[\w.-]+\/[\w.-]+$/),
  directory: z.string().regex(/^[\w.-]+(?:\/[\w.-]+)*$/),
});
export async function loadSource(home: string) {
  try {
    return sourceSchema.parse(
      JSON.parse(await readFile(join(home, 'plugin-data', 'personal-workbench', 'prod-source.json'), 'utf8')),
    );
  } catch {
    return undefined;
  }
}
const runner =
  (profile?: string): Run =>
  async (bin, args) => {
    const env = {
      ...process.env,
      PATH: [process.env.PATH, '/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', '/bin']
        .filter(Boolean)
        .join(':'),
      GH_PROMPT_DISABLED: '1',
      ...(bin === 'kubectl' ? { AWS_PROFILE: profile } : {}),
    };
    return (await promisify(execFile)(bin, args, { env, timeout: 30000, maxBuffer: 16000000 })).stdout;
  };
export function deployment(name: string, row: any, yaml: string): Service {
  const image = String(row?.spec.template.spec.containers[0].image || '');
  const version = image.match(/:(v[\w.-]+)(?:@|$)/)?.[1] || '',
    digest = image.split('@')[1] || '';
  const target =
    yaml.split(/^- name: /m).find((block) => block.startsWith('candidate-' + name + '-containers-0\n')) || '';
  const declared = target.match(/newTag:\s*(\S+)/)?.[1] || '',
    expected = target.match(/digest:\s*(\S+)/)?.[1] || '';
  const total = row?.spec.replicas || 0,
    ready = row?.status.readyReplicas || 0,
    updated = row?.status.updatedReplicas || 0;
  const stable =
    total > 0 &&
    ready === total &&
    updated === total &&
    row.status.replicas === total &&
    row.status.observedGeneration === row.metadata.generation &&
    row.status.availableReplicas === total;
  return { name, version, digest, declared, expected, ready, total, updated, stable };
}
export function change(c: any): Change {
  const text = String(c.commit.message),
    title = text.split('\n')[0].slice(0, 240);
  const pr = Number(title.match(/(?:^Merge pull request #|\(#)(\d+)/)?.[1] || 0);
  const display = /^Merge pull request/.test(title)
    ? text
        .split('\n')
        .slice(1)
        .find((x) => x.trim())
        ?.slice(0, 240) || title
    : title;
  const kind = /migration|数据库|迁移|\bsql\b/i.test(display)
    ? '数据库相关'
    : /^(docs|test|ci)\b/i.test(display)
      ? '文档与检查'
      : /^fix\b/i.test(display)
        ? '缺陷修复'
        : /^feat\b/i.test(display)
          ? '新增功能'
          : '其他改动';
  return { sha: c.sha, title: display, pr, kind };
}
export function ticket(t: any): Ticket {
  const text = String(t.body || '');
  const refs = [...text.matchAll(/github\.com\/botlearn-ai\/botlearn-course\/pull\/(\d+)/gi)].map((m) =>
    Number(m[1]),
  );
  for (const line of text.split('\n').filter((l) => /^(?:[-* ]*)?(?:来源合并请求|来源 PR|关联 PR)/i.test(l)))
    for (const m of line.matchAll(/#(\d+)/g)) refs.push(+m[1]);
  return {
    title: t.title,
    number: t.number,
    labels: t.labels.map((l: any) => l.name),
    url: t.url,
    refs: [...new Set(refs)],
  };
}
const issueList = ['issue', 'list', '-R', repo, '-l', '生产验收', '--state', 'open', '--limit', String(acceptanceLimit), '--json'];
const numbers = z.array(z.object({ number: z.number().int().positive() })).max(acceptanceLimit);
// 只列生产验收单编号，不采集集群、日志、正文或版本差异。同一主机所有客户端共享一次采集。
export function acceptanceCounter(exec: Run, now = Date.now) {
  let at = 0, busy = false, count: number | null = null;
  return {
    read() {
      const start = now();
      if (!busy && (!at || start - at >= 180000)) {
        busy = true;
        at = start;
        count = null;
        void exec('gh', [...issueList, 'number'])
          .then(raw => {
            const rows = numbers.parse(JSON.parse(raw));
            if (at === start && new Set(rows.map(row => row.number)).size === rows.length) count = rows.length;
          })
          .catch(() => {}) // 不向客户端传递命令输出。失败时 count 保持为空。
          .finally(() => { busy = false; });
      }
      return { at, count, busy };
    },
    observe(live: Live) {
      if (live.at > at && !live.warnings.some(w => w.includes('生产验收'))) {
        at = live.at;
        count = live.issues.length;
      }
    },
  };
}

export async function collect(exec: Run, tasks = lark, source?: z.infer<typeof sourceSchema>): Promise<Live> {
  const live: Live = {
    at: Date.now(),
    base: '',
    head: '',
    ahead: 0,
    services: [],
    runs: [],
    changes: [],
    issues: [],
    warnings: [],
    checks: [],
    todos: [],
  };
  const gh = (...args: string[]) => exec('gh', args).then((x) => JSON.parse(x));
  const api = (path: string) => gh('api', 'repos/' + repo + '/' + path);
  async function tryRead(label: string, fn: () => Promise<void>) {
    try {
      await fn();
    } catch {
      live.warnings.push(label + '读取失败');
    }
  }
  await Promise.all([
    (async () => {
      let rows: any[] = [];
      const desired: Record<string, string> = {};
      await Promise.all([
        tryRead('生产集群', async () => {
          if (!source) return;
          rows = JSON.parse(
            await exec('kubectl', [
              '--request-timeout=12s',
              '--context',
              source.context,
              '-n',
              source.namespace,
              'get',
              'deploy',
              ...services,
              '-o',
              'json',
            ]),
          ).items;
        }),
        ...services.map((name) =>
          tryRead(name + ' 部署声明', async () => {
            if (!source) return;
            const res = await gh(
              'api',
              'repos/' +
                source.repository +
                '/contents/' +
                source.directory +
                '/' +
                name +
                '/kustomization.yaml',
            );
            desired[name] = Buffer.from(res.content, 'base64').toString();
          }),
        ),
        tryRead('主线', async () => {
          live.head = (await api('commits/main')).sha;
        }),
      ]);
      live.services = services.map((name) =>
        deployment(
          name,
          rows.find((x) => x.metadata.name === name),
          desired[name] || '',
        ),
      );
      const base = live.services[0].version;
      if (!source) live.warnings.push('本机 prod-source.json 缺失或格式无效，无法核对生产版本');
      else if (!base || !live.services.every((x) => x.version === base && x.stable))
        live.warnings.push('服务版本不统一或尚未就绪，暂停计算待发布差异');
      else live.base = base;
      if (!live.head) return;
      await Promise.all([
        tryRead('主线检查', async () => {
          const info = await api('commits/' + live.head + '/status');
          live.checks = info.statuses
            .filter((s: any) => s.context.startsWith('nightly-checks/'))
            .map((s: any) => s.context.split('/').pop() + ' · ' + s.state);
        }),
        tryRead('版本差异', async () => {
          if (!live.base) return;
          const rows: Change[] = [];
          for (let page = 1; page <= 10; page++) {
            const result = await api('compare/' + base + '...' + live.head + '?per_page=100&page=' + page);
            if (result.behind_by > 0) {
              live.warnings.push('生产与主线有分叉，需单独确认热修差异');
            }
            live.ahead = result.ahead_by;
            rows.push(...result.commits.map(change));
            if (rows.length >= live.ahead || !result.commits.length) break;
          }
          live.changes = rows.reverse();
          if (rows.length !== live.ahead) live.warnings.push('提交清单不完整');
        }),
      ]);
    })(),
    ...['release-by-codebuild.yml', 'release.yml'].map((flow) =>
      tryRead(flow + ' 构建记录', async () => {
        const runs = await gh(
          'run',
          'list',
          '-R',
          repo,
          '-w',
          flow,
          '-L',
          '6',
          '--json',
          'databaseId,displayTitle,status,conclusion,createdAt',
        );
        live.runs.push(
          ...runs.map((r: any) => ({
            id: r.databaseId,
            title: r.displayTitle,
            at: r.createdAt,
            status: r.conclusion || r.status,
          })),
        );
      }),
    ),
    tryRead('生产验收 Issue', async () => {
      const issues = await gh(...issueList, 'number,title,body,labels,url');
      live.issues = issues.map(ticket);
      if (issues.length === acceptanceLimit) live.warnings.push(`验收列表达到 ${acceptanceLimit} 条上限`);
    }),
    tryRead('飞书', async () => {
      live.todos = (await tasks())
        .filter(
          (t) =>
            /^(botlearn-ai\/)?botlearn-course$/i.test(t.project) &&
            /生产|上线|验收|发布|复验|prod\b/i.test(t.title),
        )
        .map((t) => ({ url: t.url, title: t.title, due: t.due }));
    }),
  ]);
  live.runs.sort((a, b) => b.at.localeCompare(a.at));
  live.warnings = [...new Set(live.warnings)];
  return liveSchema.parse(live);
}
export function registerProd(server: PluginServerContext, home: string) {
  const cache = () => ({ at: 0, id: 0, value: '', busy: false, error: '' });
  const states = { live: cache(), files: cache() };
  const counter = acceptanceCounter(runner());
  server.handle(acceptanceCount, () => counter.read());
  server.handle(prodRead, ({ kind, offset, force }) => {
    const state = states[kind];
    if (
      !offset &&
      !state.busy &&
      Date.now() - state.at >= (force ? 5000 : kind === 'live' ? 180000 : 10000)
    ) {
      state.busy = true;
      state.at = Date.now();
      void (
        kind === 'live'
          ? loadSource(home).then((source) => collect(runner(source?.profile), lark, source))
          : files().then((x) => filesSchema.parse(x))
      )
        .then((result) => {
          if ('issues' in result) counter.observe(result);
          state.value = JSON.stringify(result);
          state.id++;
          state.error = '';
        })
        .catch(() => {
          state.error = '采集异常，保留上次快照，请刷新核对';
        })
        .finally(() => {
          state.busy = false;
        });
    }
    const end = offset + 4600;
    return {
      id: state.id,
      busy: state.busy,
      error: state.error,
      chunk: state.value.slice(offset, end),
      more: end < state.value.length,
    };
  });
}
