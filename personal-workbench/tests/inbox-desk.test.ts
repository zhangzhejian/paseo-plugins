import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ages, describeGroup, matches, plansWrite } from '../shared/inbox-desk';
import { Plans } from '../server/inbox-plans';
import type { Item } from '../shared/inbox';

const now = new Date(2026, 11, 28, 12);
const item: Item = {
  id: 'fs:a',
  title: '[以后] sample：验收报表',
  source: '飞书',
  project: 'sample',
  tags: ['以后'],
  revision: 'r',
  url: '',
  due: new Date(2026, 11, 18).toISOString(),
};
const issue: Item = {
  ...item,
  source: 'GitHub',
  id: 'gh:a/sample#1',
  tags: ['生产验收', '验收：缺陷复验'],
  due: '',
};
test('逾期不抬高以后、可选和等外部的优先级，验收看板保留分组', () => {
  for (const tag of ['以后', '可选', '等外部']) {
    const g = describeGroup([issue, { ...item, tags: [tag] }], now, new Map());
    assert.equal(g.today, false);
    assert.ok(matches(g, '到期复查'));
    assert.ok(matches(g, '验收看板'));
    assert.equal(g.stage, tag === '等外部' ? '等外部' : '缺陷复验');
    assert.ok(!matches(g, '待验证'));
  }
});
test('标题去掉已经由标签和分页表达的前缀', () => {
  const titleOf = (title: string, source: Item['source'] = 'GitHub') =>
    describeGroup([{ ...issue, title, source }], now, new Map()).title;
  assert.equal(titleOf('生产验收：#12 导出报表'), '#12 导出报表');
  assert.equal(titleOf('[以后] sample：导出报表', '飞书'), '导出报表');
  assert.equal(titleOf('生产验收清单整理'), '生产验收清单整理');
});
test('按查看设备日历分档，未来日期不进入复查', () => {
  for (const [n, index] of [
    [-1, -1],
    [0, 0],
    [1, 1],
    [7, 1],
    [8, 2],
    [30, 2],
    [31, 3],
  ]) {
    const d = new Date(now);
    d.setDate(d.getDate() - n);
    d.setHours(23);
    assert.equal(describeGroup([{ ...item, due: d.toISOString() }], now, new Map()).age, ages[index] || '');
  }
});
test('延后不隐藏新出现的待决定，过期安排不生效', () => {
  const plans = new Map([[issue.id, { id: issue.id, kind: '延后' as const, until: +now + 100 }]]);
  const waiting = describeGroup([issue], now, plans);
  assert.equal(waiting.today, false);
  assert.equal(describeGroup([issue], new Date(+now + 101), plans).today, true);
  const group = describeGroup([issue, { ...item, source: 'Paseo', tags: ['待你决定'] }], now, plans);
  assert.ok(group.today && group.urgent && !group.paused);
});
test('本地安排限制批量数量，串行写入，重开保留，恢复单项，损坏拒绝覆盖', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'desk-'));
  try {
    const file = join(dir, 'plans.json'),
      store = new Plans(file);
    const input = { kind: '延后' as const, until: Date.now() + 60000, ids: ['a', 'b'] };
    assert.throws(() => plansWrite.input.parse({ ...input, ids: Array(21).fill('x') }));
    await Promise.all([store.update(input), store.update({ ...input, kind: '关注', ids: ['c'] })]);
    await store.update({ ...input, kind: '恢复', ids: ['a'] });
    assert.deepEqual(
      (await new Plans(file).read()).map((x) => x.id),
      ['b', 'c'],
    );
    await writeFile(file, 'broken');
    await assert.rejects(store.update(input));
    assert.equal(await readFile(file, 'utf8'), 'broken');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
