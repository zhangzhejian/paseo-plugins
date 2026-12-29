import type { PaseoApi } from './remote-reader';
import { bounded } from './remote-reader';
type Config = Awaited<ReturnType<PaseoApi['config']['get']>>['config'];
type Create = Parameters<PaseoApi['workspaces']['create']>[0];
type Progress = Parameters<NonNullable<Create['onEvent']>>[0];
/** Paseo 设置里的一套 Agent 配置：模型、权限模式和思考强度。 */
export type Preset = NonNullable<Config['agentProfiles']>[number];
export type Host = { id: string; label: string };
/** 一台有这个项目的在线设备。 */
export type Site = { host: Host; projectId: string; root: string; presets: Preset[] };
/** 一次派发。key 在确认前生成一次，断线重连或重复点击都落到同一次新建上。 */
export type Job = { title: string; prompt: string; key: string };
export type Made = { hostId: string; workspaceId: string; agentId?: string };
export type LaunchApi = {
  /** 当前设备排在最前。 */
  hosts: () => Host[];
  site: (host: Host) => Promise<Site | undefined>;
  start: (site: Site, preset: Preset, job: Job, onPhase: (text: string) => void) => Promise<Made>;
};
/** made 是已经建好的部分；spent 表示这个 key 不能再用，重试要换新的。 */
export class LaunchError extends Error {
  constructor(
    message: string,
    readonly spent: boolean,
    readonly made?: Made,
  ) {
    super(message);
  }
}
export const newKey = () => `workbench-${Date.now()}-${Math.random().toString(36).slice(2)}`;
const phases: Partial<Record<Progress['phase'], string>> = {
  accepted: '正在新建工作区…',
  workspace_ready: '工作区已建好，正在启动会话…',
  agent_ready: '会话已启动，正在发送任务…',
};
const last = (path: string) => path.split(/[\\/]/).at(-1);
export function createLaunchApi(
  project: string,
  hosts: () => Host[],
  getClient: (hostId: string) => PaseoApi,
  /** 让清单马上列出新会话。 */
  refresh: () => void,
): LaunchApi {
  return {
    hosts,
    async site(host) {
      const client = getClient(host.id);
      const [{ projects }, { config }] = await bounded(
        Promise.all([client.projects.list(), client.config.get()]),
      );
      // 同名开头的项目不止一个，必须完全一致。
      const found = projects.find(
        (p) =>
          p.projectKind === 'git' &&
          [p.projectDisplayName, p.projectRootPath].some((s) => last(s) === project),
      );
      if (!found) return;
      const own = (p: Preset) => Number(p.name.includes(project));
      return {
        host,
        projectId: found.projectId,
        root: found.projectRootPath,
        // 新建接口要求写明模型；没有指定模型的配置不能用。
        presets: (config.agentProfiles ?? []).filter((p) => p.model).sort((a, b) => own(b) - own(a)),
      };
    },
    async start({ host, projectId, root }, preset, job, onPhase) {
      const { provider, model, modeId, thinkingOptionId, featureValues, options, systemPrompt } = preset;
      const client = getClient(host.id);
      let seen: Progress | undefined;
      try {
        const creating = client.workspaces.create({
          idempotencyKey: [job.key, host.id, preset.id].join('/'),
          title: job.title,
          source: { kind: 'worktree', cwd: root, projectId, action: 'branch-off', refName: 'main' },
          agent: {
            cwd: root,
            title: job.title,
            prompt: job.prompt,
            config: {
              provider: `${provider}/${model}`,
              modeId,
              thinkingOptionId,
              featureValues,
              options,
              systemPrompt,
            },
          },
          onEvent(snapshot) {
            seen = snapshot;
            const text = phases[snapshot.phase];
            if (text) onPhase(text);
          },
        });
        // 超时后用同一个 key 重试，会接上还在进行的那次新建。
        const workspace = await bounded(creating, 180_000);
        return { hostId: host.id, workspaceId: workspace.id, agentId: seen?.agentId ?? seen?.agent?.id };
      } catch (error) {
        // 启动失败时 Agent 可能带回整段堆栈，只留第一行。
        const reason = (error instanceof Error ? error.message : String(error))
            .split('\n')[0]
            .replace(/[。.]$/, ''),
          spent = !!seen?.outcomeUnknown,
          made = seen?.workspace && {
            hostId: host.id,
            workspaceId: seen.workspace.id,
            agentId: seen.agentId ?? seen.agent?.id,
          };
        if (made?.agentId)
          throw new LaunchError(
            '会话已新建，但没有确认任务是否送达。请打开会话核对，不要重复派发',
            spent,
            made,
          );
        if (made) throw new LaunchError(`工作区已建好，但会话没有启动：${reason}`, spent, made);
        throw new LaunchError(
          `新建工作区没有完成：${reason}。先在 Paseo 核对 ${project} 下有没有多出工作区，再重试`,
          spent,
        );
      } finally {
        refresh();
      }
    },
  };
}
