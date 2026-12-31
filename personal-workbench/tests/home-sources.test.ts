import assert from 'node:assert/strict';
import test from 'node:test';
import { setImmediate as settle } from 'node:timers/promises';
import { acceptanceCounter } from '../server/prod';
import { acceptanceCount, acceptanceLimit, repo } from '../shared/prod';
import { localDay, type Entry } from '../shared/daily';
import type { Live } from '../shared/prod';
import type { Item } from '../shared/inbox';
import { dailySummary, inboxSummary, prodSummary, readInbox, nightlyUntil } from '../client/home-sources';

const at = Date.parse('2026-12-31T16:05:00Z');
const synced = { at, busy: false, error: '' };
const first = { generation: 8, github: synced, lark: synced, more: true };
const active = () => true;
function task(id: string): Item {
  return { source: '飞书', id, title: '验收', project: '', revision: 'a', url: '', tags: [], due: new Date(at - 7200000).toISOString() };
}
const live: Live = {
  at, issues: [{ number: 1, title: '验收', url: '', refs: [], labels: [] }],
  base: '', head: '', ahead: 0, runs: [], changes: [], services: [], todos: [], checks: [], warnings: [],
};

test('首页读完所有待办再数到期项，版本变化、刷新中和切出时不计半份', async () => {
  const read = async ({ offset, force }: { offset: number; force: boolean }) => {
    assert.equal(force, false);
    return { ...first, items: [task('fs:' + offset)], more: !offset };
  };
  assert.equal(inboxSummary(await readInbox(read, active), at).label, '2 项到期或逾期');
  assert.equal(await readInbox(async r => ({ ...await read(r), generation: r.offset }), active), undefined);
  assert.equal(await readInbox(async r => ({ ...await read(r), lark: { ...synced, busy: true } }), active), undefined);
  assert.equal(await readInbox(read, () => false), undefined);
  await assert.rejects(readInbox(async () => ({ ...first, items: [] }), active));
});

test('失败来源的旧待办不参与计数，已读来源仍报告到期项', () => {
  const failed = { ...synced, error: '不可用' };
  const data = { ...first, items: [task('fs:1')], more: false };
  assert.match(inboxSummary({ ...data, github: failed }, at).label, /1 项到期/);
  assert.match(inboxSummary({ ...data, lark: failed }, at).note, /飞书 未核对/);
  assert.doesNotMatch(inboxSummary({ ...data, lark: failed }, at).label, /0 项/);
  assert.equal(inboxSummary(null, at).level, 'error');
  assert.equal(inboxSummary(undefined, at).level, 'loading');
});

test('首页只读课程仓库未关闭生产验收单的编号，跨客户端复用，更近的发布快照可更新计数', async () => {
  const calls: string[][] = [];
  let now = at;
  const counter = acceptanceCounter(async (bin, args) => {
    calls.push([bin, ...args]);
    return JSON.stringify([{ number: 123 }, { number: 456 }]);
  }, () => now);
  assert.equal(counter.read().busy, true);
  assert.equal(counter.read().busy, true);
  await settle();
  assert.deepEqual(calls, [['gh', 'issue', 'list', '-R', repo, '-l', '生产验收', '--state', 'open', '--limit', '1000', '--json', 'number']]);
  const data = acceptanceCount.output.parse(counter.read());
  assert.equal(prodSummary(data, undefined, '', now).label, '2 项待验收');
  assert.equal(prodSummary(data, undefined, '', now).note, '构建未核对');
  now += 30000;
  counter.observe({ ...live, at: now, warnings: ['生产验收 Issue读取失败'] });
  assert.equal(counter.read().count, 2);
  counter.observe({ ...live, at: now });
  assert.equal(counter.read().count, 1);
  assert.equal(calls.length, 1);
  now += 180000;
  counter.read();
  await settle();
  assert.equal(calls.length, 2);
});

test('验收单达到上限、重复编号、格式错误或命令失败时不误报零，空列表才算零', async () => {
  const rows = Array.from({ length: acceptanceLimit }, (_, i) => ({ number: i + 1 }));
  for (const [data, label] of [[rows, '1000+ 项待验收'], [[], '0 项待验收'], [null, '验收单未核对'],
    [[{}, {}], '验收单未核对'], [[rows[0], rows[0]], '验收单未核对']] as const) {
    const counter = acceptanceCounter(async () => {
      if (!data) throw Error('private');
      return JSON.stringify(data);
    });
    assert.equal(prodSummary(counter.read(), undefined, '', at).level, 'loading');
    await settle();
    assert.equal(prodSummary(counter.read(), undefined, '', at).label, label);
  }
});

test('生产快照只作为注明时间的上次构建记录，待办刷新和来源失败不能抹掉构建异常', () => {
  const run = { id: 1, status: 'failure', title: '', at: '' };
  const previous = { ...live, runs: [run] };
  assert.match(prodSummary(undefined, previous, '', at + 120000).note, /2 分钟前查看 · 构建失败/);
  assert.equal(prodSummary(null, previous, '连接失败', at).level, 'error');
  const ok = { ...live, runs: [{ ...run, status: 'success' }] };
  assert.match(prodSummary(undefined, ok, '', at).note, /构建成功/);
  assert.match(prodSummary(undefined, { ...ok, warnings: ['构建记录读取失败'] }, '', at).note, /构建未核对/);
});

test('首页夜间检查缓存 15 分钟，北京时间跨天提前过期', () => {
  assert.equal(nightlyUntil(at), at + 15 * 60000);
  assert.equal(nightlyUntil(at - 10 * 60000), at - 5 * 60000);
});

test('每日检查使用北京时间，排除昨天与仅有手动执行的记录，保留分项失败提示', () => {
  const today: Entry = { day: localDay(at), state: 'attention', detail: '' };
  const result = { ...synced, rows: [today] };
  const report = dailySummary([result, { ...synced, rows: [{ ...today, manual: true }] }, null], at);
  assert.equal(report.label, '今日 1 项需关注');
  assert.equal(report.note, '1 项未核对');
  assert.equal(report.level, 'error');
  assert.equal(dailySummary([result, result, result], at + 86400000).level, 'error');
  assert.equal(dailySummary([undefined, undefined, undefined], at).level, 'loading');
});
