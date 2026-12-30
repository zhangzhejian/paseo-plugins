import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { businessReader, summarize } from '../server/business';
import { groupItems, type Item } from '../shared/inbox';
import { describeGroup } from '../shared/inbox-desk';

test('实付排除测试、退款与未知性质，缺失时间不算逾期', () => {
  const now = Date.parse('2026-12-30T00:00:00Z');
  const x = summarize(
    'orders',
    [
      [['已兑换'], 18.1, ['真实客户']],
      ['已发码', 0.2, '真实客户', null, '2026-12-23T00:00:00Z'],
      ['已发码', 1, '真实客户'],
      ['已退款', 99, '真实客户'],
      ['已兑换', 28, '内部测试'],
      ['已发货', 2, null],
    ],
    now,
  );
  assert.match(x.summary, /¥19.30/);
  assert.match(x.detail, /1 笔发码已满/);
  assert.match(x.detail, /1 笔缺发码时间/);
  assert.match(summarize('orders', [['已发货', null, '真实客户']], now).summary, /未知/);
  assert.match(summarize('feedback', [], now).summary, /暂无可见/);
});
test('台账按列名跨页合并，来源异常隔离，不输出原始错误', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'biz-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, 'source.json');
  await writeFile(
    file,
    JSON.stringify({ orders: { base: 'b', table: 'tbl1' }, feedback: { base: 'b', table: 'tbl2' } }),
  );
  let calls = 0;
  const read = businessReader(file, async (_, args) => {
    calls++;
    if (args.includes('tbl1')) throw Error('private');
    const first = args.includes('0');
    return JSON.stringify({
      ok: true,
      data: {
        rev: 2,
        has_more: first,
        fields: ['是否转人工', '是否已回访用户', '是否已解决'],
        data: [[['是'], ['待回访'], ['未解决']]],
        record_id_list: [String(first)],
      },
    });
  });
  const x = await read(false);
  assert.match(x[0].summary, /未取得/);
  assert.match(x[1].summary, /未解决 2 · 待回访 2/);
  assert.ok(!JSON.stringify(x).includes('private'));
  await read(false);
  assert.equal(calls, 3);
});
const issue: Item = {
  id: 'gh:a/demo#7',
  title: '导出',
  source: 'GitHub',
  project: 'a/demo',
  tags: [],
  url: '',
  revision: '1',
  due: '',
};
const session: Item = {
  ...issue,
  source: 'Paseo',
  id: 'one',
  project: 'demo',
  title: '核查 #7',
  originalTitle: 'https://github.com/a/demo/issues/7',
  tags: ['进行中'],
};
test('重复编号只关联一次，跨库、跨编号冲突不合并', () => {
  assert.equal(groupItems([issue, session])[0][1].linkReason, 'short');
  for (const originalTitle of ['b/demo#7', '#8'])
    assert.equal(groupItems([issue, { ...session, originalTitle }]).length, 2);
});
test('并行提醒排除离线，已交付不代表已关闭', () => {
  const describe = (items: Item[]) => describeGroup(items, new Date(), new Map());
  assert.equal(describe([issue, session, { ...session, id: 'two' }]).parallel, 2);
  assert.equal(describe([issue, session, { ...session, id: 'two', stale: true }]).parallel, 0);
  assert.match(describe([issue, { ...session, tags: ['已交付'] }]).insight, /仍开放/);
});
