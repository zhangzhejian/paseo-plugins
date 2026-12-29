import assert from 'node:assert/strict';
import test from 'node:test';
import { Dispatches, progress } from '../client/dispatch';
import type { Task } from '../shared/model';

test('同一事项防重复，不同事项能同时派发，迟到事件不能覆盖结果', async () => {
  const store = new Dispatches();
  let resume!: () => void, late!: (phase: string) => void;
  const gate = new Promise<void>((resolve) => {
    resume = resolve;
  });
  const run = async (phase: typeof late) => {
    late = phase;
    phase('正在新建工作区');
    await gate;
    return { state: 'sent' as const, text: '已发送' };
  };
  assert.ok(store.start(['a', 'b'], run));
  assert.equal(store.snapshot().get('a')?.text, '正在新建工作区');
  assert.equal(store.start(['b', 'c'], run), false);
  assert.ok(store.start(['c'], run));
  resume();
  await new Promise((resolve) => setImmediate(resolve));
  late('迟到的消息');
  for (const key of ['a', 'b', 'c']) assert.equal(store.snapshot().get(key)?.text, '已发送');
});

test('已有会话不沿用上一轮交付结果，不串到另一台设备的同名会话', () => {
  const sent = {
    state: 'sent' as const,
    text: '已发送',
    made: { hostId: 'host', agentId: 'agent', workspaceId: 'ws' },
    previous: 'old',
  };
  const task = { hostId: 'host', id: 'agent', revision: 'old', bucket: 'review' } as Task;
  assert.match(progress(sent, [task]).text, /待同步/);
  const updated = { ...task, revision: 'new' };
  assert.match(progress(sent, [{ ...updated, hostId: 'other' }]).text, /待同步/);
  assert.match(progress(sent, [{ ...updated, stale: true }]).text, /待同步/);
  assert.ok(progress(sent, [{ ...updated, bucket: 'running' }]).busy);
  assert.match(progress(sent, [updated]).text, /已交付/);
  assert.match(progress({ ...sent, state: 'uncertain', text: '待核对' }, [updated]).text, /待核对/);
});
