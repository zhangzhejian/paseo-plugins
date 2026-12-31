import assert from 'node:assert/strict';
import test from 'node:test';
import { acceptanceIssue, inboxPrompt, reports, scopeNotice } from '../client/acceptance';
import { Dispatches, progress } from '../client/dispatch';
import type { Item } from '../shared/inbox';
import type { Task } from '../shared/model';
import { origin } from '../shared/prod';

const issue = {
  source: 'GitHub',
  tags: ['生产验收'],
  url: origin + '/issues/3021',
  title: '切换语言',
} as Item;
test('专用账号实测仅用于目标仓库的生产验收 Issue，混合派发隔离只读事项', () => {
  assert.ok(acceptanceIssue(issue));
  const other = { ...issue, url: 'https://github.com/demo/course/issues/3021' };
  for (const item of [
    other,
    { ...issue, source: '飞书' as const },
    { ...issue, tags: [] },
    { ...issue, url: issue.url + '/edit' },
  ]) {
    assert.ok(!acceptanceIssue(item));
    assert.doesNotMatch(inboxPrompt([item], 'job'), /批准/);
  }
  const prompt = inboxPrompt([other, issue], 'job');
  const [run, read] = prompt.split('以下事项仅做只读核查');
  assert.ok(run.includes(issue.url) && !run.includes(other.url) && read.includes(other.url));
  // 确认框里写的，就是 Agent 收到的批准和禁止，一字不差。
  const approved = scopeNotice.split('\n').filter((line) => line.startsWith('· '));
  assert.ok(approved.length >= 3);
  for (const line of approved) assert.ok(run.includes('\n- ' + line.slice(2) + '\n'), line);
  const forbidden = scopeNotice.split('\n').at(-1)!;
  assert.match(forbidden, /^仍然禁止：.*真实学员.*付款.*回退.*直接改库/);
  assert.ok(run.includes(forbidden));
});

test('缺资源保留部分进度，未通过计入实测，拒绝错轮、示例和矛盾数字', () => {
  const reply = [
    '【验收进度 job】#3021 已实测 1/3 未通过 0 等待验收资源',
    '【验收进度 job】#42 已实测 2/2 未通过 1 实测结束',
    '【验收进度 old】#3021 已实测 3/3 未通过 0 实测结束',
    '【验收进度 job】#2 已实测 2/1 未通过 0 实测结束',
    '【验收进度 job】#3 已实测 1/3 未通过 2 实测结束',
    '~~~',
    '【验收进度 job】#4 已实测 1/1 未通过 0 实测结束',
    '~~~',
  ].join('\n');
  const rows = reports(reply, 'job');
  assert.equal(rows.size, 2);
  assert.equal(rows.get('3021')?.text, '等待验收资源 · 已实测 1/3 · 2 项未实测');
  assert.match(rows.get('42')!.text, /1 项未通过/);
});

test('同一批次逐项显示，交付会话不自动认定为验收通过', async () => {
  const store = new Dispatches();
  const task = { hostId: 'host', id: 'agent', revision: 'new', bucket: 'review' } as Task;
  const second = origin + '/issues/42';
  const read = 'https://github.com/demo/course/issues/3021';
  store.start([issue.url, second, read], async () => ({
    state: 'sent',
    text: '已派发',
    token: 'job',
    testUrls: [issue.url, second],
    made: { hostId: 'host', agentId: 'agent', workspaceId: 'ws' },
  }));
  await new Promise((resolve) => setImmediate(resolve));
  const status = (key: string) => progress(store.snapshot().get(key)!, [task]).text;
  assert.match(status(issue.url), /结果待核对/);
  store.recordReports('job', reports('【验收进度 job】#3021 已实测 1/3 未通过 0 等待验收资源', 'job'), 'new');
  assert.match(status(issue.url), /等待验收资源/);
  assert.match(status(second), /结果待核对/);
  assert.doesNotMatch(status(read), /等待验收资源/);
});
