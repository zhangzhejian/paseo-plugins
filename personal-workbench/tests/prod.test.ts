import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, mkdir, writeFile, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { aligned, filesSchema, included, prepareNotice, prepareText, services } from '../shared/prod';
import { files } from '../server/prod-files';
import { change, collect, deployment, ticket } from '../server/prod';
const version = 'v2026.12.25-2',
  digest = 'sha256:123456';
function deploy(name: string, tag = version) {
  return {
    metadata: { name, generation: 5 },
    spec: {
      replicas: 2,
      template: { spec: { containers: [{ image: 'sample/' + name + ':' + tag + '@' + digest }] } },
    },
    status: {
      readyReplicas: 2,
      availableReplicas: 2,
      updatedReplicas: 2,
      observedGeneration: 5,
      replicas: 2,
    },
  };
}
const manifest = (name: string) =>
  'images:\n- name: candidate-' +
  name +
  '-static-previous\n  newTag: old\n- name: candidate-' +
  name +
  '-containers-0\n  newTag: ' +
  version +
  '\n  digest: ' +
  digest +
  '\n';
test('线上版本只用主容器，不把旧版静态资源或有旧副本残留视为一致', () => {
  const row = deploy(services[2]),
    yaml = manifest(services[2]);
  assert.ok(aligned(deployment(services[2], row, yaml)));
  assert.ok(!aligned(deployment(services[2], row, yaml.replace(digest, 'sha256:other'))));
  row.status.replicas = 3;
  assert.ok(!aligned(deployment(services[2], row, yaml)));
});
test('关联多条来源 PR，不直接用同号 Issue 或标题猜测', () => {
  const t = ticket({
    body: '来源合并请求：#22、#33\nhttps://github.com/botlearn-ai/botlearn-course/pull/44\n关联问题 #88',
    number: 55,
    labels: [],
    title: '#77',
  });
  assert.deepEqual([...t.refs].sort(), [22, 33, 44]);
  assert.ok(included(t, new Set([33])));
  assert.ok(!included(t, new Set([55, 77, 88])));
  assert.equal(
    change({ commit: { message: 'Merge pull request #103 from demo/branch\n\nfix: 课件布局' } }).kind,
    '缺陷修复',
  );
  assert.equal(change({ commit: { message: 'fix: test (#103)' } }).pr, 103);
  assert.equal(change({ commit: { message: 'fix: fixes #103' } }).pr, 0);
});
test('生产版本混用时不计算差异，外部来源失败分别提示', async () => {
  const calls: string[] = [];
  const live = await collect(
    async (bin, args) => {
      calls.push(args.join(' '));
      if (bin === 'kubectl')
        return JSON.stringify({ items: services.map((n, i) => deploy(n, i === 1 ? 'v2' : version)) });
      if (args[0] === 'run') return '[]';
      if (args[1].endsWith('commits/main')) return JSON.stringify({ sha: 'a'.repeat(40) });
      throw Error('private');
    },
    async () => [],
    {
      context: 'sample',
      namespace: 'example',
      profile: 'demo',
      repository: 'demo/config',
      directory: 'manifests',
    },
  );
  assert.ok(calls.some((c) => c.includes('sample')));
  assert.equal(live.base, '');
  assert.ok(live.warnings.length > 1);
  assert.ok(!calls.some((x) => x.includes('compare/')));
  assert.ok(!JSON.stringify(live).includes('private'));
});
test('无本地发布目录时不伪造验收，缺失或链接文件不泄露其他内容', async () => {
  const root = await mkdtemp(join(tmpdir(), 'prod-test-'));
  try {
    assert.match((await files(join(root, 'missing'))).warning, /未知/);
    const id = join(root, '2026-12-28');
    await mkdir(id);
    await writeFile(join(root, 'private'), 'private');
    await symlink(join(root, 'private'), join(id, 'release.json'));
    const result = await files(root);
    assert.equal(result.records.length, 0);
    assert.ok(result.warning);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
test('决定单变更、暂停、回退、告警和次日统计有独立证据', async () => {
  const root = await mkdtemp(join(tmpdir(), 'prod-test-'));
  try {
    const dir = join(root, '2026-12-28-2');
    await mkdir(join(dir, 'prod'), { recursive: true });
    await mkdir(join(dir, 'checks'));
    const put = (file: string, data: unknown) =>
      writeFile(join(dir, file), typeof data === 'string' ? data : JSON.stringify(data));
    await put('release.json', {
      candidate: 'b'.repeat(40),
      actions: [{ key: 'api' }, { key: 'check_5' }],
      changes: [{ pulls: [11, 12] }],
      not_felt: { 13: 'other' },
      results: ['checks/test.json'],
    });
    await put('decision.json', { sheet: 'new', number: 2, advice: 'test', untested: ['关键流程'] });
    await put('checks/test.json', {
      suite: 'api',
      source_sha: 'old',
      complete: true,
      items: [{ id: 'x', status: 'passed' }],
    });
    await put('prod/alarms.json', { read_at: '10:00', alarms: { api: { state: 'OK', rang: ['09:50'] } } });
    await put('prod/learners-2026-12-28.json', {
      schema: 'release-learners/1',
      name: '2026-12-28',
      said: '模拟统计',
      trouble: [],
    });
    const events = [
      { type: 'approved', number: 1, sheet: 'old', words: 'private' },
      { type: 'start', step: 'api' },
      { type: 'hold', why: '版本变化' },
    ];
    const log = events.map((e) => JSON.stringify(e)).join('\n');
    await put('progress.jsonl', log);
    const result = filesSchema.parse(await files(root)),
      r = result.records[0];
    assert.match(r.stage, /暂停/);
    assert.match(r.warning, /无法对应/);
    assert.match(r.decision, /补测/);
    assert.match(r.alarms, /需核查/);
    assert.match(r.tests[0], /版本不一致/);
    assert.match(r.learners[0], /模拟统计/);
    assert.deepEqual(r.prs, [11, 12, 13]);
    assert.ok(!JSON.stringify(r).includes('private'));
    await put('progress.jsonl', log + '\n{"type":"resume"}\n{"type":"undone","step":"api"}\n{');
    await put('result.md', '回退报告');
    const back = (await files(root)).records[0];
    assert.match(back.stage, /退回/);
    assert.match(back.warning, /不完整/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('未配置时不连接默认集群', async () => {
  const commands: string[] = [];
  const result = await collect(
    async (bin, args) => {
      commands.push(bin);
      throw Error('offline');
    },
    async () => [],
  );
  assert.ok(!commands.includes('kubectl'));
  assert.match(result.warnings.join(' '), /prod-source/);
});

test('准备发布止于决定单；会合并修复、作废旧批次这两件事，确认框里先说明', () => {
  assert.match(prepareText, /做到决定单为止。这不是发布批准：不推发布分支，不做正式构建，不建部署单，不改生产/);
  assert.match(prepareText, /回退每次都要先经我同意/);
  for (const side of [/修复分支.*合并并部署 Test/, /作废/]) {
    assert.match(prepareText, side);
    assert.match(prepareNotice, side);
  }
  assert.match(prepareNotice, /不批准生产操作/);
});
