import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { PluginServerContext } from '@getpaseo/plugin/server';
import { dailyRead, entry, localDay, type Entry, type Kind } from '../shared/daily';
import { repo, origin } from '../shared/prod';
import { reader } from './daily-reader';
function command(bin: string, args: string[], input = ''): Promise<any> {
  return new Promise((resolve, reject) => {
    const p = execFile(
      bin,
      args,
      {
        timeout: 16000,
        maxBuffer: 2000000,
        env: {
          ...process.env,
          PATH: '/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin',
          GH_PROMPT_DISABLED: '1',
        },
      },
      (err, out) => {
        if (err) return reject(err);
        try {
          resolve(JSON.parse(out));
        } catch (e) {
          reject(e);
        }
      },
    );
    p.stdin?.on('error', reject);
    p.stdin?.end(input);
  });
}
type Run = {
  databaseId: number;
  createdAt: string;
  event: string;
  headSha: string;
  conclusion: string;
  status: string;
};
type Check = { target_url: string; context: string; state: string };
export function nightlyRow(r: Run, checks: Check[]): Entry {
  const url = origin + '/actions/runs/' + r.databaseId,
    manual = r.event !== 'schedule';
  const stamp = new Date(Date.parse(r.createdAt) + 28800000).toISOString();
  const results = ['interface', 'pages'].map(
    (k) => checks.find((c) => c.target_url === url && c.context === 'nightly-checks/' + k)?.state,
  );
  const label = (v?: string) =>
    v === 'success' ? '通过' : v === 'failure' || v === 'error' ? '失败' : '待确认';
  const failed =
    r.status === 'completed' && (r.conclusion !== 'success' || results.some((v) => label(v) === '失败'));
  const state = failed
    ? 'attention'
    : r.conclusion === 'success' && results.every((v) => v === 'success')
      ? 'ok'
      : 'pending';
  return {
    url,
    manual,
    day: stamp.slice(0, 10),
    state,
    detail: [
      stamp.slice(11, 16),
      manual ? '手动' : '定时',
      r.status !== 'completed' ? '运行未结束' : r.conclusion !== 'success' ? '流程未成功' : '',
      '接口' + label(results[0]),
      '页面' + label(results[1]),
    ]
      .filter(Boolean)
      .join(' · '),
  };
}
async function nightly(now: number) {
  const runs: Run[] = await command('gh', [
    'run',
    'list',
    '-R',
    repo,
    '-w',
    'Nightly Checks',
    '-L',
    '50',
    '--json',
    'databaseId,createdAt,event,headSha,conclusion,status',
  ]);
  const seen = new Set<string>(),
    cache = new Map<string, Promise<Check[]>>();
  const chosen = runs.filter((r) => {
    const day = localDay(Date.parse(r.createdAt)),
      key = day + r.event;
    if (
      day < localDay(now - 6 * 86400000) ||
      seen.has(key) ||
      !['schedule', 'workflow_dispatch'].includes(r.event)
    )
      return false;
    seen.add(key);
    return true;
  });
  return Promise.all(
    chosen.map(async (r) => {
      if (!/^[a-f0-9]{40}$/.test(r.headSha)) throw Error();
      if (!cache.has(r.headSha))
        cache.set(
          r.headSha,
          command('gh', [
            'api',
            'repos/' + repo + '/commits/' + r.headSha + '/statuses?per_page=100',
            '--jq',
            '[.[]|{target_url,context,state}]',
          ]).catch(() => []),
        );
      return nightlyRow(r, await cache.get(r.headSha)!);
    }),
  );
}
export async function collect(home: string, kind: Kind, now: number) {
  if (kind === 'nightly') return nightly(now);
  const source = JSON.parse(
    await readFile(join(home, 'plugin-data', 'personal-workbench', 'daily-source.json'), 'utf8'),
  );
  // 工作台就装在执行机上：直接读本机记录，不需要给自己配 SSH。
  if (source.local === true) return command('/usr/bin/python3', ['-', kind, localDay(now)], reader);
  const { sshHost } = source;
  if (typeof sshHost !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,126}$/.test(sshHost)) throw Error();
  return command(
    '/usr/bin/ssh',
    [
      '-oBatchMode=yes',
      '-oStrictHostKeyChecking=yes',
      '-oConnectTimeout=6',
      '-oClearAllForwardings=yes',
      sshHost,
      'python3 - ' + kind + ' ' + localDay(now),
    ],
    reader,
  );
}
export function registerDaily(server: PluginServerContext, home: string) {
  const fresh = () => ({ rows: [] as Entry[], at: 0, error: '', busy: false, attempt: 0 });
  const cache = { review: fresh(), patrol: fresh(), nightly: fresh() };
  server.handle(dailyRead, ({ kind, force }) => {
    const s = cache[kind],
      now = Date.now();
    if (!s.busy && (now - s.attempt >= (force ? 5000 : 180000) || localDay(now) !== localDay(s.attempt))) {
      s.busy = true;
      s.attempt = now;
      void collect(home, kind, now)
        .then((rows) => {
          s.rows = entry.array().max(14).parse(rows);
          s.at = now;
          s.error = '';
        })
        .catch(() => {
          s.error =
            kind === 'nightly'
              ? 'GitHub 读取失败，请检查 gh 登录和网络'
              : '执行机读取失败，请检查 daily-source.json、记录文件和 SSH（本机读取时不用 SSH）';
        })
        .finally(() => {
          s.busy = false;
        });
    }
    return { rows: s.rows, at: s.at, error: s.error, busy: s.busy };
  });
}
