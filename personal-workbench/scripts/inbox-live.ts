import { DaemonClient } from '@getpaseo/client/internal/daemon-client';
import { snapshot, groupItems, type Item } from '../shared/inbox';
import { setTimeout as wait } from 'node:timers/promises';
const rpc = new DaemonClient({
  url: process.env.WORKBENCH_URL || 'ws://127.0.0.1:6767/ws',
  clientId: 'workbench-inbox-check',
  clientType: 'cli',
  reconnect: { enabled: false },
  connectTimeoutMs: 10000,
});
try {
  await rpc.connect();
  const read = async (offset: number) =>
    snapshot.parse(await rpc.invokePluginRpc('personal-workbench', 'inbox.read', { offset, force: false }));
  let page = await read(0);
  for (let n = 0; n < 80 && (page.github.busy || page.lark.busy); n++) {
    await wait(2000);
    page = await read(0);
  }
  const items: Item[] = [...page.items];
  console.log(page.github, page.lark);
  if (page.github.busy || page.lark.busy || page.github.error || page.lark.error) throw Error('来源未就绪');
  const version = page.generation;
  while (page.more) {
    page = await read(items.length);
    if (page.generation !== version) throw Error('读取期间来源已变化');
    items.push(...page.items);
  }
  console.log({
    github: items.filter((i) => i.source === 'GitHub').length,
    lark: items.filter((i) => i.source === '飞书').length,
    linked: groupItems(items).filter((g) => g.length > 1).length,
    unique: new Set(items.map((i) => i.id)).size,
  });
} finally {
  await rpc.close();
}
