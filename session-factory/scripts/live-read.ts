// 只读：连本机 daemon，打印会话工厂看到的快照摘要（不含对话正文）。
import {createPaseoClient} from "@getpaseo/client";
import {FactoryService} from "../server/service";
const client = createPaseoClient({url: process.env.PASEO_URL || "ws://127.0.0.1:6767/ws", reconnect: {enabled: false}, connectTimeoutMs: 10000});
try {
  await client.connect();
  const start = Date.now();
  const snap = await new FactoryService().snapshot(client);
  const count = (k: string) => snap.sessions.filter(s => s.state === k).length;
  console.log(JSON.stringify({elapsedMs: Date.now() - start, sessions: snap.sessions.length, projects: snap.projects.map(p => p.label), states: Object.fromEntries(["running", "decision", "blocked", "delivered", "archived"].map(k => [k, count(k)])), warning: snap.warning, bytes: Buffer.byteLength(JSON.stringify(snap))}, null, 1));
  for (const s of snap.sessions.filter(s => s.state !== "archived").slice(0, 14)) console.log([s.state.padEnd(9), s.projectLabel.padEnd(22), s.kind.padEnd(8), `w${s.workers} sub${s.subagents} turns${s.userTurns} tok${s.tokens}`, s.title.slice(0, 30), "|", s.activity.slice(0, 30), "|", s.reason.slice(0, 30), s.permission ? `perm:${s.permission.actions.map(a => a.label).join("/")}` : ""].join(" "));
} finally { await client.close(); }
