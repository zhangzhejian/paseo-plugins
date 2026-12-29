import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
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
  const events = ['not_applicable', 'partial', ''].map((acceptance, i) => ({
    event: acceptance ? 'run_finished' : 'run_started',
    status: 'completed',
    stages: { review: 'complete', repair: 'not_applicable', acceptance },
    run_id: '2026010' + (i + 1) + 'T190000Z',
    report_url: 'https://invalid.example/docx/abc',
  }));
  await writeFile(join(dir, 'ledger.jsonl'), events.map((x) => JSON.stringify(x)).join('\n'));
  const read = (kind: string) =>
    entry
      .array()
      .parse(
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
  assert.ok(!JSON.stringify(read('patrol')).includes('private'));
});
