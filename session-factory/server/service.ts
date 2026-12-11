import type {PluginHandlerContext} from "@getpaseo/plugin/server";
import {describeTool, kindOf, projectLabel, stateOf, type FactorySession, type Snapshot} from "../shared/model";

type Api = PluginHandlerContext["paseo"];
type Agent = Awaited<ReturnType<Api["agents"]["list"]>>["entries"][number]["agent"];

const PARENT_LABEL = "paseo.parent-agent-id";
const MAX_OPEN = 40;
const MAX_ARCHIVED = 30;
const RUNNING_REFRESH_MS = 8000;

interface Observation {
  stamp: string;
  at: number;
  userTurns: number;
  subagents: number;
  runningSubagents: number;
  activity: string;
  reply: string;
}

const startOfToday = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); };

export class FactoryService {
  private observations = new Map<string, Observation>();
  private index?: {at: number; value: Promise<{byId: Map<string, {key: string; label: string}>; byParent: Map<string, {key: string; label: string}>}>};

  invalidate(id: string) { this.observations.delete(id); }

  async snapshot(api: Api): Promise<Snapshot> {
    const page = await api.agents.list({filter: {includeArchived: true}, sort: [{key: "updated_at", direction: "desc"}], page: {limit: 200}, timeout: 15000});
    const agents = page.entries.map(e => e.agent).filter(a => !a.internal && !a.background);
    // 子 agent（由会话派生的 Paseo agent）不单独成线，算作父会话的工人。
    const children = new Map<string, {total: number; running: number}>();
    const top: Agent[] = [];
    for (const a of agents) {
      const parent = a.labels?.[PARENT_LABEL]?.trim();
      if (parent) {
        const c = children.get(parent) ?? {total: 0, running: 0};
        c.total++;
        if (!a.archivedAt && (a.status === "running" || a.status === "initializing")) c.running++;
        children.set(parent, c);
      } else top.push(a);
    }
    const today = startOfToday();
    const open = top.filter(a => !a.archivedAt).slice(0, MAX_OPEN);
    const archived = top.filter(a => a.archivedAt && Date.parse(a.archivedAt) >= today).slice(0, MAX_ARCHIVED);
    const picked = [...open, ...archived];

    const sessions: FactorySession[] = [];
    let index = 0;
    await Promise.all(Array.from({length: 4}, async () => {
      while (index < picked.length) {
        const agent = picked[index++];
        sessions.push(await this.session(api, agent, children.get(agent.id)));
      }
    }));
    sessions.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const projects = [...new Map(sessions.map(s => [s.project, {key: s.project, label: s.projectLabel}])).values()];
    const hidden = top.filter(a => !a.archivedAt).length - open.length;
    return {sessions, projects, fetchedAt: new Date().toISOString(), warning: hidden > 0 ? `还有 ${hidden} 个更早的会话没上线，只显示最近 ${MAX_OPEN} 个` : ""};
  }

  private async session(api: Api, agent: Agent, kids?: {total: number; running: number}): Promise<FactorySession> {
    const obs = await this.observe(api, agent);
    // 已归档且 worktree 已删除的会话查不到所属项目，统一放进“其他”。
    const project = (await this.project(api, agent.workspaceId, agent.cwd)) ?? (/\/\.paseo\/worktrees\//.test(agent.cwd) ? {key: "other", label: "其他"} : {key: agent.cwd, label: projectLabel(agent.cwd)});
    const background = agent.backgroundWork ? (agent.backgroundWork.runningCount ?? agent.backgroundWork.count) : 0;
    const {state, reason} = stateOf({
      status: agent.status,
      archivedAt: agent.archivedAt,
      attentionReason: agent.attentionReason,
      pendingPermissions: agent.pendingPermissions?.length ?? 0,
      background,
      lastError: agent.lastError,
      reply: obs.reply,
    });
    const usage = agent.lastUsage;
    const req = agent.pendingPermissions?.[0];
    const title = agent.title?.trim() || "未命名会话";
    const running = state === "running";
    return {
      id: agent.id,
      title,
      project: project.key,
      projectLabel: project.label,
      workspaceId: agent.workspaceId,
      provider: agent.provider,
      model: agent.model,
      state,
      reason,
      activity: running ? obs.activity || "思考中" : obs.activity,
      kind: kindOf(title),
      workers: running ? 1 + (kids?.running ?? 0) + obs.runningSubagents + background : 0,
      subagents: (kids?.total ?? 0) + obs.subagents,
      userTurns: obs.userTurns,
      // Claude 只报上下文占用；其他 provider 报输入输出。取两者中较大的一个作“体量”。
      tokens: Math.max(usage?.contextWindowUsedTokens ?? 0, (usage?.inputTokens ?? 0) + (usage?.cachedInputTokens ?? 0) + (usage?.outputTokens ?? 0)),
      costUsd: usage?.totalCostUsd ?? null,
      createdAt: agent.createdAt,
      updatedAt: agent.updatedAt,
      waitingSince: state === "running" || state === "archived" ? null : agent.attentionTimestamp ?? agent.updatedAt,
      archivedAt: agent.archivedAt ?? null,
      permission: req ? {
        id: req.id,
        title: req.title || req.description || req.name,
        kind: req.kind,
        actions: req.actions?.length
          ? req.actions.map(a => ({id: a.id, label: a.label, behavior: a.behavior}))
          : [{id: "", label: "批准", behavior: "allow" as const}, {id: "", label: "拒绝", behavior: "deny" as const}],
      } : null,
    };
  }

  /** 读会话末尾记录：用户轮数、子 agent、解说字幕、最后一条回复。按状态戳缓存；运行中每 8 秒最多读一次。 */
  private async observe(api: Api, agent: Agent): Promise<Observation> {
    const stamp = JSON.stringify([agent.status, agent.lastUserMessageAt, agent.attentionTimestamp, agent.archivedAt]);
    const cached = this.observations.get(agent.id);
    const running = agent.status === "running" || agent.status === "initializing";
    if (cached && cached.stamp === stamp && (!running || Date.now() - cached.at < RUNNING_REFRESH_MS)) return cached;
    const obs: Observation = {stamp, at: Date.now(), userTurns: cached?.userTurns ?? 1, subagents: cached?.subagents ?? 0, runningSubagents: 0, activity: cached?.activity ?? "", reply: ""};
    try {
      const page = await api.agents.ref(agent.id).timeline.refetch({direction: "tail", limit: 120});
      const rows = [...page.entries].sort((a, b) => a.seqStart - b.seqStart);
      const users = rows.filter(r => r.item.type === "user_message").length;
      obs.userTurns = Math.max(1, page.hasOlder ? Math.max(users, cached?.userTurns ?? 0) : users);
      let subs = 0, runningSubs = 0;
      for (const r of rows) {
        const item = r.item;
        if (item.type !== "tool_call") continue;
        const name = item.name.toLowerCase();
        if (name === "task" || name === "agent" || name.includes("subagent")) {
          subs++;
          if (item.status === "running") runningSubs++;
        }
      }
      obs.subagents = Math.max(subs, page.hasOlder ? cached?.subagents ?? 0 : 0);
      obs.runningSubagents = running ? runningSubs : 0;
      const last = rows.at(-1)?.item;
      const lastUser = rows.findLastIndex(r => r.item.type === "user_message");
      const reply = rows.slice(lastUser + 1).filter(r => r.item.type === "assistant_message").at(-1)?.item;
      if (reply && reply.type === "assistant_message") obs.reply = reply.text.slice(-6000);
      if (last?.type === "tool_call") obs.activity = describeTool(last.name, last.detail);
      else if (last?.type === "assistant_message" || last?.type === "reasoning") obs.activity = running ? (last.type === "reasoning" ? "思考中" : "写回复") : "";
      else if (last?.type === "user_message") obs.activity = running ? "读你的新指令" : "";
      if (!running) obs.activity = "";
    } catch {
      // 读不到记录时保留上次的统计，状态只按宿主信号判断。
    }
    this.observations.set(agent.id, obs);
    if (this.observations.size > 300) this.observations.delete(this.observations.keys().next().value!);
    return obs;
  }

  /**
   * 按 Paseo 的项目归组：同一仓库的多个 worktree 算同一个项目。
   * 已归档的工作区读不到描述时，按 worktree 所在的父目录（Paseo 每个项目一个目录）对上仍在列表里的兄弟工作区。
   */
  private async project(api: Api, workspaceId: string | undefined, cwd: string): Promise<{key: string; label: string} | null> {
    const index = await this.workspaceIndex(api);
    const hit = workspaceId ? index.byId.get(workspaceId) : undefined;
    if (hit) return hit;
    return index.byParent.get(parentDir(cwd)) ?? null;
  }

  private workspaceIndex(api: Api) {
    if (this.index && Date.now() - this.index.at < 60000) return this.index.value;
    const value = api.workspaces.list({}).then(page => {
      const byId = new Map<string, {key: string; label: string}>();
      const byParent = new Map<string, {key: string; label: string}>();
      for (const w of page.entries) {
        const p = {key: w.projectId || w.projectRootPath, label: w.projectDisplayName || projectLabel(w.projectRootPath)};
        byId.set(w.id, p);
        if (w.workspaceKind === "worktree" && w.workspaceDirectory) byParent.set(parentDir(w.workspaceDirectory), p);
      }
      return {byId, byParent};
    }).catch(() => ({byId: new Map<string, {key: string; label: string}>(), byParent: new Map<string, {key: string; label: string}>()}));
    this.index = {at: Date.now(), value};
    return value;
  }
}

const parentDir = (path: string) => path.replace(/\/+$/, "").split("/").slice(0, -1).join("/");
