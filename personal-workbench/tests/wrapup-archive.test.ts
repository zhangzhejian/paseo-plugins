import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { PluginServerContext } from '@getpaseo/plugin/server';
import { registerHandoff } from '../server/handoff';
import { WRAPUP_PROMPT, type Handoff } from '../shared/handoff';
import { onlyPicks, pickedDraft } from '../shared/reply-choice';

const decision = {
  question: '规则要不要合入主线？',
  context: '只在本机，还没推送。',
  options: [
    { label: 'A', action: '我现在做完再归档', cost: '约半小时', risk: '无' },
    { label: 'B', action: '不合，直接归档', cost: '无', risk: '下次发布仍用旧规则' },
  ],
  recommend: 'A',
  reason: '改动已测过。',
  ifNoReply: '保留改动，不归档。',
};
const base = { headline: '结果', request: '修好它', done: [], notDone: [], decisions: [], actions: [] };
const card = (extra: Partial<Handoff>) => ({ ...base, status: 'delivered', ...extra }) as Handoff;
const clean = card({});
const asks = card({ status: 'decide', decisions: [decision] });

/** One session driven through the real hooks: each turn has the user messages it started with and the card it ended with. */
function session(t: { after: (fn: () => void) => void }) {
  const dir = mkdtempSync(join(tmpdir(), 'pw-archive-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const hooks: Record<string, (event: unknown, context: unknown) => Promise<unknown>> = {};
  const server = {
    registerSettings: () => ({ read: async () => ({}), subscribe: () => () => {} }),
    addHook: (name: string, run: (typeof hooks)[string]) => ((hooks[name] = run), () => {}),
  } as unknown as PluginServerContext;
  const handoff = registerHandoff(server, dir, () => {});
  t.after(handoff.close);
  const state = { archived: 0, unreadable: false };
  let entries: unknown[] = [],
    turns = 0;
  const paseo = {
    agents: {
      ref: () => ({
        refresh: async () => ({ agent: { status: 'idle', cwd: dir, pendingPermissions: [] } }),
        send: async () => {},
        archive: async () => state.archived++,
        timeline: {
          refetch: async () => {
            if (state.unreadable) throw Error('offline');
            return { entries };
          },
        },
      }),
    },
  };
  const agent = { id: 'a', provider: 'claude', cwd: dir, background: false };
  return {
    state,
    wrapup: () => handoff.wrapup(paseo as unknown as Parameters<typeof handoff.wrapup>[0], 'a'),
    async turn(users: string[], result: Handoff, kind = 'completed') {
      const turnId = `t${++turns}`;
      const opened = (await hooks['agent.open.before'](
        { request: { agentId: 'a', purpose: 'interactive', background: false, labels: {}, tools: [], env: {} } },
        {},
      )) as { tools: { execute: (input: unknown, context: unknown) => unknown }[] };
      await hooks['agent.turn.before']({ agent, turnId }, {});
      opened.tools[0].execute(result, { agent });
      entries = [...users.map((text) => ({ type: 'user_message', text })), { type: 'assistant_message', text: '好' }].map(
        (item) => ({ turnId, item }),
      );
      await hooks['agent.turn.after']({ agent, turnId, outcome: { kind } }, { paseo });
      return state.archived;
    },
  };
}

test('收尾后没有剩余事项才归档；没点过收尾的会话从不归档', async (t) => {
  const s = session(t);
  assert.equal(await s.turn(['修好它'], clean), 0);
  await s.wrapup();
  assert.equal(await s.turn([WRAPUP_PROMPT], card({ notDone: [{ text: '还没合并', why: '等你点头' }] })), 0);
  await s.wrapup();
  assert.equal(await s.turn([WRAPUP_PROMPT], clean), 1);
});

test('收尾时要用户决定：只回选项，做完自动归档', async (t) => {
  const s = session(t);
  await s.wrapup();
  await assert.rejects(s.wrapup(), /已发送/);
  assert.equal(await s.turn([WRAPUP_PROMPT], asks), 0);
  // 合并要等检查：先报进展，后台任务回来的那一轮没有用户消息。
  assert.equal(await s.turn(['A'], card({ status: 'progress', nextUpdateBy: '2027-01-01T09:00:00+08:00' })), 0);
  assert.equal(await s.turn([], clean), 1);
});

test('用户说了别的，就不再自动归档，直到重新点收尾', async (t) => {
  const s = session(t);
  await s.wrapup();
  assert.equal(await s.turn([WRAPUP_PROMPT], asks), 0);
  assert.equal(await s.turn(['A 另外帮我查一下昨天的告警'], clean), 0);
  assert.equal(await s.turn(['A'], clean), 0);
  await s.wrapup();
  assert.equal(await s.turn([WRAPUP_PROMPT, '等等，先别关'], clean), 0);
  await s.wrapup();
  assert.equal(await s.turn([WRAPUP_PROMPT], clean), 1);
});

test('读不到这一轮的消息，或这一轮没有正常结束，都不归档', async (t) => {
  const s = session(t);
  await s.wrapup();
  s.state.unreadable = true;
  assert.equal(await s.turn([WRAPUP_PROMPT], clean), 0);
  s.state.unreadable = false;
  await s.wrapup();
  assert.equal(await s.turn([WRAPUP_PROMPT], clean, 'canceled'), 0);
  assert.equal(await s.turn([], clean), 0);
});

test('只回选项的写法认得出来，多说一句就不算', () => {
  for (const reply of ['A', 'b', 'A A', '1A 2A', '1. A\n2. B', '1 c\n2 A\n3 A', '1、A；2、B。'])
    assert.ok(onlyPicks(reply), reply);
  for (const reply of ['', 'A 完成了', 'A都合并', '1. B\n2. 你去联系同事', 'Add', 'Bad', '好的', 'A 超过上限了 会如何呢'])
    assert.ok(!onlyPicks(reply), reply);
  const two = card({ status: 'decide', decisions: [decision, { ...decision, question: '旧分支要不要删？' }] });
  for (const picks of [{ 0: 'A' }, { 0: 'A', 1: 'A' }, { 1: 'B' }] as Record<number, string>[]) {
    const draft = pickedDraft(two, picks);
    assert.ok(onlyPicks(draft, two), draft);
    assert.ok(!onlyPicks(`${draft}\n顺便把文档也改了`, two));
  }
  assert.ok(!onlyPicks('我的决定：\n别的问题\n选 A：别的方案', two));
});
