import { DaemonClient } from '@getpaseo/client/internal/daemon-client';
import { setTimeout as sleep } from 'node:timers/promises';
import { liveSchema, filesSchema, aligned, included, prodRead } from '../shared/prod';
const rpc = new DaemonClient({
  url: 'ws://127.0.0.1:6767/ws',
  clientId: 'workbench-prod-readback',
  clientType: 'cli',
  reconnect: { enabled: false },
  connectTimeoutMs: 10000,
});
async function read(kind: 'live' | 'files') {
  const page = async (offset: number) =>
    prodRead.output.parse(
      await rpc.invokePluginRpc('personal-workbench', prodRead.name, { kind, offset, force: false }),
    );
  for (let n = 0; n < 65; n++) {
    let first = await page(0);
    if (first.busy) {
      await sleep(2000);
      continue;
    }
    if (first.error) throw Error(first.error);
    let payload = first.chunk;
    const id = first.id;
    while (first.more) {
      first = await page(payload.length);
      if (id !== first.id) throw Error('快照已更新');
      payload += first.chunk;
    }
    return JSON.parse(payload);
  }
  throw Error('采集超时');
}
try {
  await rpc.connect();
  const [x, y] = await Promise.all([
    read('live').then((v) => liveSchema.parse(v)),
    read('files').then((v) => filesSchema.parse(v)),
  ]);
  const prs = new Set(x.changes.map((c) => c.pr).filter(Boolean));
  console.log(
    JSON.stringify({
      at: x.at,
      base: x.base,
      services: x.services.map((s) => [s.name, s.version, s.ready, s.total, aligned(s)]),
      main: x.head,
      ahead: x.ahead,
      changes: x.changes.length,
      runs: x.runs.length,
      open: x.issues.length,
      related: x.issues.filter((i) => included(i, prs)).length,
      todos: x.todos.length,
      warnings: x.warnings,
      localBatches: y.records.length,
      notice: y.warning,
    }),
  );
  for (const [method, input] of [
    ['inbox.plans', { offset: 0 }],
    ['workbench.board', {}],
  ] as const) {
    await rpc.invokePluginRpc('personal-workbench', method, input);
    console.log(method, 'ok');
  }
  if (!x.base || x.warnings.length || !x.services.every(aligned)) process.exitCode = 1;
} finally {
  await rpc.close();
}
