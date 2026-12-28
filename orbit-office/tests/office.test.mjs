import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { listAgents, summary } from '../client/agents.ts';
import { scene } from '../client/scene.ts';

test('内置办公室包含场景和宿主通信，不连接独立网页服务', () => {
  const html = gunzipSync(Buffer.from(scene, 'base64')).toString('utf8');
  assert.match(html, /<canvas id="world"/);
  assert.match(html, /orbit:ready/);
  assert.ok(html.includes('chat/') && html.includes('chat-open'));
  assert.doesNotMatch(html, /ORBIT_(CSS|JS)|127\.0\.0\.1:43817|<script[^>]+src=/);
});

const page = (entries, nextCursor = null) => ({ entries, pageInfo: { hasMore: !!nextCursor, nextCursor } });
const row = (id, extra = {}) => ({ agent: { id, title: id, workspaceId: 'w', status: 'idle', ...extra } });

test('目录翻页、去重，并排除隐藏工作区、后台和已归档会话', async () => {
  const api = {
    workspaces: {
      list: async () =>
        page([
          { id: 'w', projectDisplayName: '示例项目' },
          { id: 'hidden', internal: true },
        ]),
    },
    agents: {
      list: async ({ page: { cursor } }) =>
        cursor
          ? page([row('normal'), row('wait', { pendingPermissions: [{}] })])
          : page(
              [
                row('normal'),
                row('hidden', { workspaceId: 'hidden' }),
                row('archived', { archivedAt: 'x' }),
                row('bg', { background: true }),
              ],
              'next',
            ),
    },
  };
  const rows = await listAgents(api);
  assert.deepEqual(
    rows.map((r) => [r.id, r.project, r.status]),
    [
      ['normal', '示例项目', 'idle'],
      ['wait', '示例项目', 'waiting'],
    ],
  );
});

test('异常分页游标不会无限重试', async () => {
  await assert.rejects(
    listAgents({
      workspaces: { list: async () => page([]) },
      agents: { list: async () => page([], 'repeated') },
    }),
    /分页中断/,
  );
});

test('跨页预览只提取可见的助手回复，并隐藏敏感字段和限制长度', async () => {
  const pages = [
    { epoch: 1, entries: [{ seqStart: 4, item: { type: 'tool_call', text: 'ignore' } }], hasOlder: true },
    {
      epoch: 1,
      entries: [
        { seqStart: 2, item: { type: 'assistant_message', text: '旧回复' } },
        {
          seqStart: 3,
          item: { type: 'assistant_message', text: '新回复\n密码=example_only\n' + '字'.repeat(900) },
        },
      ],
    },
  ];
  const value = await summary(
    { agents: { ref: () => ({ timeline: { refetch: async () => pages.shift() } }) } },
    'test',
  );
  assert.match(value, /^新回复/);
  assert.doesNotMatch(value, /example_only|ignore|旧回复/);
  assert.equal(value.length, 800);
});
