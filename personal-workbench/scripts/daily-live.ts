import { DaemonClient } from '@getpaseo/client/internal/daemon-client';
import { setTimeout as sleep } from 'node:timers/promises';
import { dailyRead, kinds } from '../shared/daily';
const rpc = new DaemonClient({
  url: 'ws://127.0.0.1:6767/ws',
  clientId: 'workbench-daily-readback',
  clientType: 'cli',
  reconnect: { enabled: false },
  connectTimeoutMs: 10000,
});
try {
  await rpc.connect();
  await Promise.all(
    kinds.map(async (kind) => {
      for (let i = 0; i < 45; i++) {
        const v = dailyRead.output.parse(
          await rpc.invokePluginRpc('personal-workbench', dailyRead.name, { kind, force: !i }),
        );
        if (!v.busy) {
          console.log(
            kind,
            v.rows.length,
            v.rows.filter((r) => r.session).length,
            v.error,
            v.rows.slice(0, 2).map(({ day, state, detail, url }) => [day, state, detail, !!url]),
          );
          if (v.error) process.exitCode = 1;
          return;
        }
        await sleep(1000);
      }
      throw Error('采集超时');
    }),
  );
} finally {
  await rpc.close();
}
