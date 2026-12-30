import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, utimes, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { reader } from '../server/daily-reader';
import { nightlyRow } from '../server/daily';
import { entry, localDay } from '../shared/daily';
test('夜间检查只接受本次运行的两个检查结果', () => {
  const run = {
    databaseId: 123,
    createdAt: '2026-01-01T19:00:00Z',
    event: 'workflow_dispatch',
    headSha: '',
    conclusion: 'success',
    status: 'completed',
  };
  const pending = nightlyRow(run, []);
  assert.equal(pending.day, '2026-01-02');
  assert.equal(pending.manual, true);
  assert.equal(pending.state, 'pending');
  const checks = ['interface', 'pages'].map((k) => ({
    context: 'nightly-checks/' + k,
    target_url: pending.url!,
    state: 'success',
  }));
  assert.equal(nightlyRow(run, checks).state, 'ok');
  checks[1].state = 'failure';
  assert.equal(nightlyRow(run, checks).state, 'attention');
  checks[1].target_url += '4';
  assert.equal(nightlyRow(run, checks).state, 'pending');
  assert.equal(localDay(Date.parse('2026-01-01T16:00Z')), '2026-01-02');
});
test('只读取近七天汇总，区分无需验收、部分验收和中断', async (t) => {
  const home = await mkdtemp(join(tmpdir(), 'daily-test-'));
  t.after(() => rm(home, { recursive: true, force: true }));
  const dir = join(home, '.paseo/maintenance/adversarial-review-test');
  await mkdir(dir, { recursive: true });
  const id = '11111111-2222-4333-8444-555555555555';
  await writeFile(join(home, '.paseo/server-id'), 'srv_example');
  const cwd = join(home, 'botlearn-course-patrol');
  const folder = join(home, '.paseo/agents', cwd.slice(1).replaceAll('/', '-'));
  await mkdir(folder, { recursive: true });
  const add = async (agent: string) =>
    writeFile(
      join(folder, agent + '.json'),
      JSON.stringify({
        id: agent,
        cwd,
        createdAt: '2026-01-04T01:00:00Z',
        lastActivityAt: '2026-01-04T01:10:00Z',
      }),
    );
  await add(id);
  const events = ['not_applicable', 'partial', ''].map((acceptance, i) => ({
    event: acceptance ? 'run_finished' : 'run_started',
    owner_session: id,
    status: 'completed',
    stages: { review: 'complete', repair: 'not_applicable', acceptance },
    run_id: '2026010' + (i + 1) + 'T190000Z',
    report_url: 'https://invalid.example/docx/abc',
  }));
  await writeFile(join(dir, 'ledger.jsonl'), events.map((x) => JSON.stringify(x)).join('\n'));
  const read = (kind: string) =>
    entry.array().parse(
      JSON.parse(
        execFileSync('python3', ['-', kind, '2026-01-04'], {
          env: { ...process.env, HOME: home },
          input: reader,
          encoding: 'utf8',
        }),
      ),
    );
  const rows = read('review');
  assert.deepEqual(
    rows.map((x) => x.state),
    ['pending', 'attention', 'ok'],
  );
  assert.deepEqual(rows[0].session, { agentId: id, serverId: 'srv_example', source: 'owner' });
  assert.equal(rows[1].session?.agentId, id);
  assert.equal(rows[0].day, '2026-01-04');
  assert.equal(rows[1].url, undefined);
  assert.match(rows[2].detail, /无需验收/);
  const root = join(home, 'botlearn-patrol/2026-01-04');
  await mkdir(root, { recursive: true });
  assert.equal(read('patrol')[0].state, 'pending');
  const data = {
    status: 'completed',
    judge_complete: false,
    tasks: [{ passed: true, transcript: 'private' }],
  };
  await writeFile(join(root, 'summary.json'), JSON.stringify(data));
  assert.equal(read('patrol')[0].state, 'attention');
  data.judge_complete = true;
  await writeFile(join(root, 'summary.json'), JSON.stringify(data));
  assert.equal(read('patrol')[0].state, 'ok');
  const stamp = new Date('2026-01-04T01:05:00Z');
  await utimes(join(root, 'summary.json'), stamp, stamp);
  assert.deepEqual(read('patrol')[0].session, { agentId: id, serverId: 'srv_example', source: 'matched' });
  await add('21111111-2222-4333-8444-555555555555');
  assert.equal(read('patrol')[0].session, undefined);
  assert.ok(!JSON.stringify(read('patrol')).includes('private'));
});

test('SQLite 优先于旧目录，审查可关联归档会话，巡检只关联唯一有效会话', async (t) => {
  const home = await mkdtemp(join(tmpdir(), 'daily-db-'));
  t.after(() => rm(home, { recursive: true, force: true }));
  const paseo = join(home, '.paseo');
  const dir = join(paseo, 'maintenance/adversarial-review-test');
  const root = join(home, 'botlearn-patrol/2026-01-04');
  const legacy = join(paseo, 'agents/old');
  for (const folder of [dir, root, legacy]) await mkdir(folder, { recursive: true });
  await writeFile(join(paseo, 'server-id'), 'srv_example');
  const owner = '11111111-2222-4333-8444-555555555555';
  const patrol = '21111111-2222-4333-8444-555555555555';
  const old = '31111111-2222-4333-8444-555555555555';
  await writeFile(join(legacy, old + '.json'), '{}');
  await writeFile(join(dir, 'ledger.jsonl'), [owner, old].map((owner_session, i) =>
    JSON.stringify({ event: 'run_finished', owner_session, run_id: '20260104T01000' + i + 'Z' }),
  ).join('\n'));
  const summary = join(root, 'summary.json');
  await writeFile(summary, JSON.stringify({ tasks: [] }));
  const stamp = new Date('2026-01-04T01:05:00Z');
  await utimes(summary, stamp, stamp);
  const env = { ...process.env, HOME: home };
  const sql = (statement: string) => execFileSync('python3', ['-', owner, patrol, old], {
    env,
    input: `
import pathlib,sqlite3,sys
home=pathlib.Path.home()
with sqlite3.connect(str(home/'.paseo'/'paseo.db')) as db:
    def add(aid,internal=0,archived=None):
        db.execute('INSERT INTO agents VALUES (?,?,?,?,?,?)',
            (aid,str(home/'botlearn-course-patrol'),internal,archived,'2026-01-04T01:00:00Z','2026-01-04T01:10:00Z'))
    ${statement}
`,
  });
  sql(`db.execute('CREATE TABLE agents(id TEXT PRIMARY KEY,cwd,internal,archived_at,created_at,last_activity_at)')
    add(sys.argv[1],archived='2026-01-04T02:00:00Z')
    add(sys.argv[2])
    add(sys.argv[3]+'0',internal=1)`);
  const read = (kind: string) => entry.array().parse(JSON.parse(
    execFileSync('python3', ['-', kind, '2026-01-04'], { env, input: reader, encoding: 'utf8' }),
  ));
  assert.deepEqual(read('review').map(row => row.session?.agentId), [undefined, owner]);
  assert.equal(read('patrol')[0].session?.agentId, patrol);
  sql('add(sys.argv[3])');
  assert.equal(read('patrol')[0].session, undefined);
  sql("db.execute('DROP TABLE agents')");
  assert.equal(read('review')[0].session?.agentId, old);
});
