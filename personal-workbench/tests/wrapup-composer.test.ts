import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { PluginClientContext, PluginComposer } from '@getpaseo/plugin/client';
import type { PluginServerContext } from '@getpaseo/plugin/server';
import { sendWrapup, matchesComposer } from '../client/wrapup-target';
import { registerHandoff } from '../server/handoff';
import { WRAPUP_PROMPT } from '../shared/handoff';

test('输入框收尾只向绑定的会话发送一次，不直接归档或改写草稿', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'pw-wrap-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const server = {
    registerSettings: () => ({ read: async () => ({}), subscribe: () => () => {} }),
    addHook: () => () => {},
  } as unknown as PluginServerContext;
  const handoff = registerHandoff(server, dir, () => {});
  t.after(handoff.close);
  const messages: string[] = [];
  let archives = 0,
    calls = 0;
  const agent = { status: 'idle', cwd: dir, pendingPermissions: [] as string[] };
  const paseo = {
    agents: {
      ref: (id: string) => ({
        refresh: async () => ({ agent }),
        send: async (text: string) => messages.push(id + text),
        archive: async () => archives++,
      }),
    },
  } as unknown as Parameters<typeof handoff.wrapup>[0];
  const current = { context: 'agent', prompt: '保留草稿' } as PluginComposer;
  const other = { ...current };
  const client = {
    // The imperative API returns a separate wrapper even for the same session.
    composers() {
      return [{ ...current }];
    },
    rpc(_: unknown, input: { agentId: string; requireMessage: boolean }) {
      calls++;
      assert.equal(input.requireMessage, true);
      return handoff.wrapup(paseo, input.agentId, input.requireMessage);
    },
  } as unknown as PluginClientContext;
  assert.equal(matchesComposer(current, [current]), true);
  assert.equal(matchesComposer(current, [other]), false);
  const draft = { ...current, context: 'draft' as const };
  assert.equal(matchesComposer(draft, [draft]), false);
  await sendWrapup(client, 'current', current, [current]);
  assert.equal(current.prompt, '保留草稿');
  assert.throws(() => sendWrapup(client, 'other', current, [other]), /会话已变化/);
  assert.throws(() => sendWrapup(client, 'current', current, []), /会话已变化/);
  assert.equal(calls, 1);
  await assert.rejects(handoff.wrapup(paseo, 'current', true), /已发送/);
  agent.status = 'running';
  await assert.rejects(handoff.wrapup(paseo, 'other', true), /正在运行/);
  agent.status = 'closed';
  agent.pendingPermissions = ['permission'];
  await assert.rejects(handoff.wrapup(paseo, 'other', true), /权限审批/);
  agent.pendingPermissions = [];
  agent.cwd = join(dir, 'missing');
  await assert.rejects(handoff.wrapup(paseo, 'other', true), /工作目录不存在/);
  assert.deepEqual(messages, ['current' + WRAPUP_PROMPT]);
  assert.equal(archives, 0);
});
