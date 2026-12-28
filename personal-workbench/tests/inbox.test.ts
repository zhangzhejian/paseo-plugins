import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setImmediate as settle } from 'node:timers/promises';
import { Inbox } from '../server/inbox';
import { categories, groupItems, inboxFinish, recordInput, type Item } from '../shared/inbox';

const guid = '00000000-0000-4000-8000-000000000001',
  title = '[等外部] demo：复验 #42',
  due = '2026-01-01T00:00:00Z';
const issue = {
  title: '生产验收',
  repository: { nameWithOwner: 'acme/demo' },
  number: 42,
  updatedAt: 'r1',
  labels: [{ name: '生产验收' }],
};
const lark = {
  ok: true,
  data: {
    has_more: false,
    items: [
      {
        guid,
        summary: title,
        due_at: due,
        url: 'https://applink.feishu.cn/client/todo/detail?guid=' + guid,
        completed: false,
      },
    ],
  },
};
const request = { offset: 0, force: false };
async function setup(opts = { changed: false, offline: false }, file = 'unused') {
  const calls: string[][] = [];
  let closed = false;
  const inbox = new Inbox(file, async (bin, args) => {
    calls.push(args);
    if (bin === 'lark-cli') {
      if (opts.offline) throw Error('private stderr');
      if (args[1] === '+get-my-tasks') return JSON.stringify(lark);
      if (args[1] === 'tasks')
        return JSON.stringify({
          ok: true,
          data: {
            task: {
              guid,
              status: 'todo',
              summary: opts.changed ? 'changed' : title,
              due: { timestamp: Date.parse(due) },
            },
          },
        });
      if (args[1] === '+complete')
        return JSON.stringify({ ok: true, data: { status: 'done', completed_at: '123' } });
    }
    if (args[0] === 'search') return JSON.stringify([issue]);
    if (args[1] === 'view')
      return JSON.stringify({
        ...issue,
        url: 'https://github.com/acme/demo/issues/42',
        state: closed ? 'CLOSED' : 'OPEN',
        updatedAt: opts.changed ? 'r2' : 'r1',
      });
    if (args[1] === 'close') {
      closed = true;
      return '';
    }
    throw Error('unexpected command');
  });
  inbox.read(request);
  await settle();
  return { inbox, calls, page: inbox.read(request) };
}
test('创建和指派去重，关联后到期重新显示，未到期折叠', async () => {
  const { page } = await setup();
  assert.equal(page.items.length, 2);
  const groups = groupItems(page.items);
  assert.equal(groups.length, 1);
  assert.equal(categories(groups[0], new Date(0)).has('当前'), false);
  const tags = categories(groups[0], new Date('2026-02-01'));
  for (const name of ['当前', '待验证', '等外部', '到期提醒']) assert.ok(tags.has(name));
});
test('同名项目、多编号不猜测，完整链接定位仓库', async () => {
  const {
    page: {
      items: [gh, fs],
    },
  } = await setup();
  const other = { ...gh, id: 'gh:b/demo#42', project: 'b/demo' };
  assert.equal(groupItems([gh, other, fs]).length, 3);
  assert.equal(groupItems([gh, { ...fs, title: title + ' 和 #43' }]).length, 2);
  assert.equal(groupItems([gh, other, { ...fs, title: gh.url }])[0].length, 2);
});
test('来源失败隔离，不暴露原始错误', async () => {
  const { page } = await setup({ offline: true, changed: false });
  assert.equal(page.items.length, 1);
  assert.ok(page.lark.error);
  assert.ok(!page.lark.error.includes('private'));
  assert.equal(page.github.error, '');
});
test('拒绝缺少确认、快照之外的目标和已变化的原文', async () => {
  const { inbox, page, calls } = await setup({ changed: true, offline: false });
  assert.throws(() => inboxFinish.input.parse(page.items[0]));
  await assert.rejects(inbox.finish({ id: 'gh:another/repo#1', revision: 'r1' }));
  for (const row of page.items) await assert.rejects(inbox.finish(row));
  assert.ok(calls.every((c) => !['close', '+complete'].includes(c[1])));
});
test('单项确认只写指定来源，并拦截并发重复操作', async () => {
  const { inbox, page, calls } = await setup();
  const [gh, fs] = page.items;
  const first = inbox.finish(gh);
  await assert.rejects(inbox.finish(gh));
  await first;
  assert.deepEqual(inbox.read(request).items, [fs]);
  await inbox.finish(fs);
  assert.deepEqual(
    calls.filter((c) => c[1] === 'close'),
    [['issue', 'close', gh.url, '--reason', 'completed']],
  );
  assert.deepEqual(
    calls.filter((c) => c[1] === '+complete'),
    [['task', '+complete', '--as', 'user', '--task-id', guid]],
  );
  assert.deepEqual(inbox.read(request).items, []);
});
test('本地验收追加留痕，关闭后可查，损坏时拒绝覆盖', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'inbox-test-')),
    file = join(dir, 'reviews.json');
  try {
    const { inbox, page } = await setup(undefined, file);
    const input = recordInput.parse({ ...page.items[0], result: '通过', note: '验收证据' });
    await Promise.all([inbox.review(input), inbox.review({ ...input, note: '补记' })]);
    await inbox.finish(input);
    assert.deepEqual(
      (await new Inbox(file).history(0)).map((r) => r.note),
      ['补记', '验收证据'],
    );
    await writeFile(file, 'broken');
    await assert.rejects(inbox.review({ ...input, ...page.items[1] }));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
test('大列表分页读取完整且限制单页传输大小', async () => {
  const list = Array.from({ length: 505 }, (_, index) => ({
    ...issue,
    number: index + 1,
    title: '测试'.repeat(90),
  }));
  const inbox = new Inbox('unused', async (bin) => JSON.stringify(bin === 'gh' ? list : lark));
  inbox.read(request);
  await settle();
  const all: Item[] = [];
  for (;;) {
    const page = inbox.read({ offset: all.length, force: false });
    assert.ok(Buffer.byteLength(JSON.stringify(page)) < 32000);
    all.push(...page.items);
    if (!page.more) break;
  }
  assert.equal(new Set(all.map((x) => x.id)).size, 506);
});
