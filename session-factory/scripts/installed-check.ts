// 只读：通过本机 daemon 调用已安装的 session-factory 插件接口，确认插件在 Paseo 里真实运行。
// 可选 DUMP=path 把快照写成文件（供 preview 用真实数据渲染）。不调用会改变会话的接口。
import {DaemonClient} from "@getpaseo/client/internal/daemon-client";
import {writeFile} from "node:fs/promises";
import {snapshotSchema} from "../shared/model";
const client = new DaemonClient({url: process.env.PASEO_URL || "ws://127.0.0.1:6767/ws", clientId: "session-factory-install-check", clientType: "cli", reconnect: {enabled: false}, connectTimeoutMs: 10000});
try {
  await client.connect();
  const start = Date.now();
  const raw = await client.invokePluginRpc("session-factory", "factory.snapshot", {});
  const snap = snapshotSchema.parse(raw);
  const by = (k: string) => snap.sessions.filter(s => s.state === k).length;
  console.log(JSON.stringify({ok: true, elapsedMs: Date.now() - start, sessions: snap.sessions.length, projects: snap.projects.length, running: by("running"), decision: by("decision"), blocked: by("blocked"), delivered: by("delivered"), archived: by("archived"), withPermission: snap.sessions.filter(s => s.permission).length, warning: snap.warning}));
  if (process.env.DUMP) await writeFile(process.env.DUMP, JSON.stringify(snap));
} finally { await client.close(); }
