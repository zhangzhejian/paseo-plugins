import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { PaseoApi } from '@getpaseo/client';
import { createLaunchApi, LaunchError, newKey, type Job } from '../client/launch';
const git = (name: string, root = '/repo/' + name, projectKind = 'git') => ({
  projectId: 'prj-' + name,
  projectDisplayName: name,
  projectRootPath: root,
  projectKind,
});
const profiles = [
  { id: 'other', name: '日常', provider: 'claude', model: 'c1' },
  { id: 'plain', name: 'botlearn-course-nomodel', provider: 'codex' },
  {
    id: 'dev',
    name: 'botlearn-course-dev',
    provider: 'codex',
    model: 'vendor/large',
    modeId: 'full-access',
    thinkingOptionId: 'medium',
    options: { service_tier: 'fast' },
    systemPrompt: '先读仓库约定',
  },
];
const job: Job = { title: '生产发布准备 12/29', prompt: '只做到决定单', key: 'k1' };
type Step = Record<string, unknown> & { phase: string };
function harness(steps: Step[] = [], error?: string, projects = [git('botlearn-course')]) {
  const sent: any[] = [],
    refreshed: number[] = [];
  const api = createLaunchApi(
    'botlearn-course',
    () => [{ id: 'mac', label: '本机' }],
    (id) => {
      assert.equal(id, 'mac');
      return {
        projects: { list: async () => ({ projects }) },
        config: { get: async () => ({ config: { agentProfiles: profiles } }) },
        workspaces: {
          create: async ({ onEvent, ...input }: any) => {
            sent.push(input);
            steps.forEach(onEvent);
            if (error) throw Error(error);
            return { id: 'ws' };
          },
        },
      } as unknown as PaseoApi;
    },
    () => refreshed.push(1),
  );
  return { api, sent, refreshed };
}
async function launch(h: ReturnType<typeof harness>, seen: string[] = []) {
  const site = (await h.api.site(h.api.hosts()[0]))!;
  return h.api.start(site, site.presets[0], job, (text) => seen.push(text));
}
const failure = async (work: Promise<unknown>) => {
  try {
    await work;
  } catch (e) {
    assert.ok(e instanceof LaunchError);
    return e;
  }
  throw Error('应当失败');
};
const workspace = { id: 'ws' },
  agent = { id: 'agent' };
test('只认完全同名的 git 项目，相近名称和普通目录都不算', async () => {
  const near = [
    git('botlearn-course-studio'),
    git('botlearn-course-patrol'),
    git('botlearn-course', '/tmp/x', 'directory'),
  ];
  assert.equal(await harness([], '', near).api.site({ id: 'mac', label: '本机' }), undefined);
  const site = await harness([], '', [...near, git('course', '/Users/me/botlearn-course')]).api.site({
    id: 'mac',
    label: '本机',
  });
  assert.equal(site?.root, '/Users/me/botlearn-course');
});
test('项目自己的 Agent 配置排在最前，没有写明模型的不列出', async () => {
  const site = await harness().api.site({ id: 'mac', label: '本机' });
  assert.deepEqual(
    site?.presets.map((p) => p.id),
    ['dev', 'other'],
  );
});
test('从 main 新建 worktree，并把任务和 Agent 配置一次交给新会话', async () => {
  const seen: string[] = [],
    h = harness(
      [
        { phase: 'accepted' },
        { phase: 'workspace_ready', workspace },
        { phase: 'agent_ready', workspace, agent },
        { phase: 'completed', workspace, agent, agentId: 'agent' },
      ],
      '',
    );
  assert.deepEqual(await launch(h, seen), { hostId: 'mac', workspaceId: 'ws', agentId: 'agent' });
  assert.equal(seen.length, 3);
  assert.equal(h.sent.length, 1);
  assert.equal(h.refreshed.length, 1);
  const { source, agent: first, title, idempotencyKey } = h.sent[0];
  assert.equal(title, job.title);
  assert.equal(idempotencyKey, 'k1/mac/dev');
  assert.deepEqual(source, {
    kind: 'worktree',
    cwd: '/repo/botlearn-course',
    projectId: 'prj-botlearn-course',
    action: 'branch-off',
    refName: 'main',
  });
  assert.equal(first.prompt, job.prompt);
  assert.equal(first.cwd, '/repo/botlearn-course');
  assert.equal(first.config.provider, 'codex/vendor/large');
  assert.equal(first.config.modeId, 'full-access');
  assert.equal(first.config.thinkingOptionId, 'medium');
  assert.equal(first.config.systemPrompt, '先读仓库约定');
  assert.deepEqual(first.config.options, { service_tier: 'fast' });
});
test('失败时说清已经建好什么；结果不确定的 key 不再重用', async () => {
  const early = await failure(
    launch(harness([{ phase: 'failed', outcomeUnknown: true }], 'Base branch not found.')),
  );
  assert.match(early.message, /Base branch not found。先在 Paseo 核对 botlearn-course/);
  assert.equal(early.made, undefined);
  assert.equal(early.spent, true);
  const idle = await failure(
    launch(harness([{ phase: 'failed', workspace }], '未登录\n    at start (agent.js:1)')),
  );
  assert.equal(idle.message, '工作区已建好，但会话没有启动：未登录');
  assert.deepEqual(idle.made, { hostId: 'mac', workspaceId: 'ws', agentId: undefined });
  assert.equal(idle.spent, false);
  const lost = await failure(
    launch(harness([{ phase: 'failed', workspace, agent, outcomeUnknown: true }], 'lost')),
  );
  assert.match(lost.message, /不要重复派发/);
  assert.equal(lost.made?.agentId, 'agent');
});
test('每次派发的 key 都不同', () => assert.notEqual(newKey(), newKey()));
