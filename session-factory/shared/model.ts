import {z} from "zod";

/** 一条流水线（一个顶层会话）当前处在的工位。 */
export const lineStates = ["running", "decision", "blocked", "delivered", "archived"] as const;
export type LineState = typeof lineStates[number];

/** 产品形态，由会话标题里的任务类型决定。 */
export const productKinds = ["fix", "feat", "research", "docs", "deploy", "refactor"] as const;
export type ProductKind = typeof productKinds[number];

export const permissionSchema = z.object({
  id: z.string(),
  title: z.string(),
  kind: z.string(),
  actions: z.array(z.object({id: z.string(), label: z.string(), behavior: z.enum(["allow", "deny"])})),
});

export const sessionSchema = z.object({
  id: z.string(),
  title: z.string(),
  project: z.string(),
  projectLabel: z.string(),
  workspaceId: z.string().optional(),
  provider: z.string(),
  model: z.string().nullable(),
  state: z.enum(lineStates),
  /** 一句话：为什么在这个工位。 */
  reason: z.string(),
  /** 解说字幕：它现在在做什么（最近一次工具调用或回复摘要）。 */
  activity: z.string(),
  kind: z.enum(productKinds),
  /** 正在干活的工人数：主 agent 1 + 运行中的子 agent / 后台任务。 */
  workers: z.number().int().nonnegative(),
  /** 整个会话派出过的子 agent 总数。 */
  subagents: z.number().int().nonnegative(),
  /** 用户发言轮数，用来推算返工次数。 */
  userTurns: z.number().int().nonnegative(),
  tokens: z.number().nonnegative(),
  costUsd: z.number().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  /** 开始等你的时间（待决定、受阻、已交付时）。 */
  waitingSince: z.string().nullable(),
  archivedAt: z.string().nullable(),
  permission: permissionSchema.nullable(),
});
export type FactorySession = z.infer<typeof sessionSchema>;

export const snapshotSchema = z.object({
  sessions: z.array(sessionSchema),
  projects: z.array(z.object({key: z.string(), label: z.string()})),
  fetchedAt: z.string(),
  warning: z.string(),
});
export type Snapshot = z.infer<typeof snapshotSchema>;

/** 按标题关键词判断任务类型；判断不出来算功能。 */
export function kindOf(title: string): ProductKind {
  const t = title.toLowerCase();
  if (/(^|\W)(fix|bug|hotfix)\b|修复|修一下|报错|崩溃|排查|bug/.test(t)) return "fix";
  if (/deploy|release|上线|部署|发布|发版/.test(t)) return "deploy";
  if (/refactor|重构|清理|拆分|迁移/.test(t)) return "refactor";
  if (/docs?\b|readme|文档|说明|报告|总结/.test(t)) return "docs";
  if (/research|调研|研究|对比|评估|分析|看看|为什么|怎么/.test(t)) return "research";
  return "feat";
}

const FOOTER = /^【(待你决定|需要你决定|待你操作|需要你操作|未完成|受阻|进行中|已交付|已完成|调研报告)】\s*(.*)$/;

/** 只认独立成行、不在代码块里的状态标签；与个人工作台的规则一致。 */
export function footerOf(text: string): {tag: string; summary: string} | null {
  let fenced = false;
  let found: {tag: string; summary: string} | null = null;
  for (const line of text.split("\n")) {
    if (/^\s*(```|~~~)/.test(line)) { fenced = !fenced; continue; }
    if (fenced) continue;
    const m = line.trim().replace(/^\*\*|\*\*$/g, "").match(FOOTER);
    if (m) found = {tag: m[1], summary: m[2].trim()};
  }
  return found;
}

export interface StateInput {
  status: string;
  archivedAt?: string | null;
  attentionReason?: string | null;
  pendingPermissions: number;
  background: number;
  lastError?: string;
  reply: string;
}

/** 宿主信号优先；空闲时才看最后一条回复的状态标签。不从关键词推断完成。 */
export function stateOf(input: StateInput): {state: LineState; reason: string} {
  if (input.archivedAt) return {state: "archived", reason: "已归档，进了仓库"};
  if (input.pendingPermissions > 0 || input.attentionReason === "permission") return {state: "decision", reason: "等你批准一个操作"};
  if (input.status === "error" || input.attentionReason === "error") return {state: "blocked", reason: input.lastError ? `出错：${input.lastError.slice(0, 80)}` : "Paseo 报告执行出错"};
  if (input.status === "running" || input.status === "initializing" || input.background > 0) return {state: "running", reason: "正在干活"};
  const f = footerOf(input.reply);
  if (f && /决定/.test(f.tag)) return {state: "decision", reason: f.summary || "等你决定"};
  if (f && /操作/.test(f.tag)) return {state: "decision", reason: f.summary || "等你亲手操作"};
  if (f && /未完成|受阻/.test(f.tag)) return {state: "blocked", reason: f.summary || "没做完，停下了"};
  if (f) return {state: "delivered", reason: f.summary || "已交付，等你验收"};
  return {state: "delivered", reason: input.reply ? "这一轮结束了，等你验收" : "这一轮结束了"};
}

/** 把一次工具调用压成一句解说字幕。 */
export function describeTool(name: string, detail: unknown): string {
  const d = (detail && typeof detail === "object" ? detail : {}) as Record<string, unknown>;
  const pick = (...keys: string[]) => {
    for (const k of keys) { const v = d[k]; if (typeof v === "string" && v.trim()) return v.trim(); }
    return "";
  };
  const file = pick("filePath", "file_path", "path");
  const short = (s: string, n = 48) => (s.length > n ? s.slice(0, n - 1) + "…" : s);
  const base = (p: string) => p.split("/").filter(Boolean).slice(-2).join("/");
  const n = name.toLowerCase();
  if (/^(task|agent)$/.test(n) || n.includes("subagent")) return `派子 agent：${short(pick("description", "prompt") || "子任务")}`;
  if (n.includes("edit") || n.includes("write") || n.includes("patch")) return file ? `改 ${base(file)}` : "改代码";
  if (n.includes("read") || n === "view") return file ? `读 ${base(file)}` : "读文件";
  if (n.includes("grep") || n.includes("glob") || n.includes("search")) return `搜索 ${short(pick("pattern", "query"), 32)}`.trim();
  if (n.includes("bash") || n.includes("shell") || n.includes("exec") || n.includes("command")) return `跑命令 ${short(pick("command", "cmd"), 40)}`.trim();
  if (n.includes("fetch") || n.includes("web")) return "查网页";
  return `调用 ${short(name, 32)}`;
}

/** 返工次数：第一轮之后你又追加的轮数。 */
export const reworksOf = (s: Pick<FactorySession, "userTurns">) => Math.max(0, s.userTurns - 1);

/** 项目展示名：取路径最后一段，worktree 路径退回到上一级目录名。 */
export function projectLabel(path: string): string {
  const parts = path.split("/").filter(Boolean);
  return parts.at(-1) || path || "未归属";
}
