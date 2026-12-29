// 本地预览：用假数据驱动场景，每 5 秒改一次状态，测试增量更新和过渡动画。
import {createFactoryScene} from "../client/scene";
import {kindOf, type FactorySession, type Snapshot} from "../shared/model";

const MIN = 60_000;
const ago = (m: number) => new Date(Date.now() - m * MIN).toISOString();

const PROJECTS = [
  {key: "/Users/demo/paseo-plugins", label: "paseo-plugins"},
  {key: "/Users/demo/botcord", label: "botcord"},
  {key: "/Users/demo/aibrary-devops", label: "aibrary-devops"},
  {key: "/Users/demo/openclaw", label: "openclaw"},
  {key: "/Users/demo/agentline", label: "agentline"},
];

let nextId = 1;
function make(pi: number, title: string, state: FactorySession["state"], o: Partial<FactorySession> = {}): FactorySession {
  const p = PROJECTS[pi];
  const created = o.createdAt ?? ago(30 + Math.random() * 200);
  return {
    id: `s${nextId++}`, title, project: p.key, projectLabel: p.label, provider: Math.random() < 0.6 ? "claude" : "codex", model: null,
    state, reason: "", activity: "", kind: kindOf(title), workers: 1, subagents: 0, userTurns: 1, tokens: 120_000, costUsd: null,
    createdAt: created, updatedAt: ago(1),
    waitingSince: state === "decision" || state === "blocked" || state === "delivered" ? ago(5) : null,
    archivedAt: state === "archived" ? ago(20) : null, permission: null,
    ...o,
  };
}

const sessions: FactorySession[] = [
  // 项目 0：3 条线 + 2 交付 + 3 归档
  make(0, "修复会话标题丢失", "running", {workers: 3, subagents: 2}),
  make(0, "加 token 日报", "decision", {permission: {id: "p1", title: "运行 rm -rf dist", kind: "bash", actions: [{id: "a", label: "允许", behavior: "allow"}, {id: "d", label: "拒绝", behavior: "deny"}]}}),
  make(0, "调研 Three.js 性能", "decision", {waitingSince: ago(95), subagents: 1}),
  make(0, "整理 README 文档", "delivered", {userTurns: 1, tokens: 80_000}),
  make(0, "重构卡片组件", "delivered", {userTurns: 4, subagents: 4, tokens: 650_000, waitingSince: ago(140)}),
  make(0, "加输入框快捷键", "archived", {subagents: 1}),
  make(0, "修复列表筛选失效", "archived", {userTurns: 3}),
  make(0, "上线工作台新版本", "archived", {tokens: 900_000}),
  // 项目 1：2 条线 + 1 交付 + 2 归档
  make(1, "消息重试机制", "running", {workers: 4, subagents: 5, tokens: 520_000}),
  make(1, "修复签名校验报错", "blocked", {waitingSince: ago(12)}),
  make(1, "写协议文档", "delivered", {subagents: 2}),
  make(1, "调研 WebSocket 断线", "archived"),
  make(1, "重构房间模型", "archived", {userTurns: 2, subagents: 3}),
  // 项目 2：2 条线 + 1 交付 + 1 归档
  make(2, "部署 backend 新版本", "running", {workers: 2, subagents: 1}),
  make(2, "修 k8s 探针", "running", {workers: 1}),
  make(2, "写回滚手册", "delivered", {userTurns: 3, waitingSince: ago(70)}),
  make(2, "清理过期证书", "archived"),
  // 项目 3：1 条线 + 1 交付
  make(3, "加插件热更新", "running", {workers: 2, subagents: 1}),
  make(3, "评估沙箱方案", "delivered", {tokens: 450_000, subagents: 3}),
];

const container = document.getElementById("stage")!;
const scene = createFactoryScene(container, {
  debug: true,
  onSelect(id) {
    const s = sessions.find((x) => x.id === id);
    console.log("[onSelect]", id, s?.title, s?.state);
    document.getElementById("sel")!.textContent = `${id} ${s?.title ?? ""}`;
  },
});
const snap = (): Snapshot => ({sessions: sessions.map((s) => ({...s})), projects: PROJECTS, fetchedAt: new Date().toISOString(), warning: ""});
scene.update(snap());

// 每 5 秒一步，按顺序覆盖各种状态切换
const find = (state: string, pi?: number) => sessions.find((s) => s.state === state && (pi == null || s.project === PROJECTS[pi].key));
const set = (s: FactorySession | undefined, state: FactorySession["state"], extra: Partial<FactorySession> = {}) => {
  if (!s) return;
  s.state = state;
  s.waitingSince = state === "running" ? null : state === "archived" ? s.waitingSince : ago(0);
  s.archivedAt = state === "archived" ? ago(0) : null;
  Object.assign(s, extra);
};
const steps: [string, () => void][] = [
  ["运行→交付", () => set(find("running", 2), "delivered")],
  ["交付→归档（叉车）", () => set(find("delivered", 0), "archived")],
  ["新会话开线", () => sessions.push(make(1, "加群聊已读回执", "running", {workers: 2, createdAt: ago(0)}))],
  ["运行→待决定（权限）", () => set(find("running", 3), "decision", {permission: {id: "p2", title: "写文件", kind: "edit", actions: []}})],
  ["受阻→运行，工人+1", () => set(find("blocked"), "running", {workers: 3})],
  ["第 5 个项目出现（其他区）", () => sessions.push(make(4, "调研消息队列", "running", {createdAt: ago(0)}), make(4, "修复启动崩溃", "delivered"))],
  ["待决定→运行", () => set(find("decision", 0), "running", {permission: null})],
  ["运行→归档（未交付，半成品）", () => set(find("running", 1), "archived")],
  ["交付→返工", () => set(find("delivered", 1), "running", {userTurns: 3})],
  ["会话消失", () => { const i = sessions.findIndex((s) => s.project === PROJECTS[4].key); if (i >= 0) sessions.splice(i, 1); }],
  ["运行→受阻", () => set(find("running", 0), "blocked")],
  ["其他区清空", () => { for (let i = sessions.length - 1; i >= 0; i--) if (sessions[i].project === PROJECTS[4].key) sessions.splice(i, 1); }],
];
let tick = 0;
const params = new URLSearchParams(location.search);
if (!params.has("static")) {
  setInterval(() => {
    const [name, fn] = steps[tick % steps.length];
    fn();
    tick++;
    console.log(`[step ${tick}] ${name}`);
    document.getElementById("tick")!.textContent = `${tick}（${name}）`;
    scene.update(snap());
  }, 5000);
}
(window as unknown as Record<string, unknown>).__preview = {scene, sessions, snap};
