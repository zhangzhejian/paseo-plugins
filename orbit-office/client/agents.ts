import type { usePaseo } from '@getpaseo/plugin/client';

type Api = ReturnType<typeof usePaseo>;
type Agent = Awaited<ReturnType<Api['agents']['list']>>['entries'][number]['agent'];

export type AgentRow = {
  id: string;
  name: string;
  project: string;
  status: 'running' | 'waiting' | 'idle' | 'closed' | 'error';
  updated: string | null;
  provider: string;
};

type Page<T> = {
  entries: T[];
  pageInfo: { hasMore: boolean; nextCursor: string | null };
};

async function pages<T>(fetchPage: (page: { limit: number; cursor?: string }) => Promise<Page<T>>) {
  const result: T[] = [];
  const seen = new Set<string>();
  let cursor: string | undefined;
  for (;;) {
    const { entries, pageInfo } = await fetchPage({ limit: 60, cursor });
    result.push(...entries);
    if (!pageInfo.hasMore) return result;
    if (!pageInfo.nextCursor || seen.has(pageInfo.nextCursor)) throw new Error('列表分页中断，请刷新');
    cursor = pageInfo.nextCursor;
    seen.add(cursor);
  }
}

function redact(text: string) {
  return text
    .replace(
      /-----BEGIN [\w ]*PRIVATE KEY-----[\s\S]*?(?:-----END [\w ]*PRIVATE KEY-----|$)/gi,
      '[已隐藏密钥]',
    )
    .replace(/\b[\w+.-]+:\/\/[^/\s:@]+:[^\s@]+@/g, '[已隐藏登录信息]@')
    .replace(/[?&](?:token|key|access_token|signature|sig)=[^&#\s]+/gi, '[已隐藏参数]')
    .replace(
      /(?:[\w-]{0,60}(?:SECRET|TOKEN|PASSWORD|PASSWD|API[_-]?KEY|PRIVATE_KEY|CREDENTIAL|ACCESS_KEY|COOKIE|AUTHORIZATION|SESSION_ID)|口令|令牌|密钥|密码)["']?\s*[:=：][^\n\r]*/gi,
      '[已隐藏敏感信息]',
    )
    .replace(
      /\b(?:bearer\s+|basic\s+|sk-|gh[pousr]_|github_pat_|AKIA|xox[baprs]-|eyJ)[a-z0-9_+./=-]{10,}/gi,
      '[已隐藏凭据]',
    )
    .trim();
}

function status(agent: Agent): AgentRow['status'] {
  if (agent.status === 'error' || agent.attentionReason === 'error') return 'error';
  if (agent.status === 'closed') return 'closed';
  if (
    agent.attentionReason === 'permission' ||
    agent.pendingPermissions?.length ||
    (agent.waitingOn ?? 0) > 0
  )
    return 'waiting';
  return agent.status === 'initializing' ? 'running' : agent.status;
}

export async function listAgents(api: Api): Promise<AgentRow[]> {
  const filter = { includeInternal: false, includeBackground: false };
  const [workspaces, entries] = await Promise.all([
    pages((page) => api.workspaces.list({ filter, page })),
    pages((page) =>
      api.agents.list({
        filter: { ...filter, includeArchived: false },
        sort: [{ key: 'updated_at', direction: 'desc' }],
        page,
        timeout: 12000,
      }),
    ),
  ]);
  const visible = new Map(
    workspaces.filter((w) => !w.background && !w.internal && !w.archivingAt).map((w) => [w.id, w]),
  );
  const rows = new Map<string, AgentRow>();
  for (const { agent, project } of entries) {
    const w = agent.workspaceId ? visible.get(agent.workspaceId) : undefined;
    if (agent.internal || agent.background || agent.archivedAt || (agent.workspaceId && !w)) continue;
    const name =
      w?.projectCustomName ||
      w?.projectDisplayName ||
      project?.projectName ||
      w?.projectRootPath?.split(/[\\/]/).filter(Boolean).pop() ||
      '独立工作区';
    rows.set(agent.id, {
      id: agent.id,
      name: redact(agent.title || '').slice(0, 180) || '会话 ' + agent.id.slice(0, 6),
      project: redact(name).slice(0, 100),
      status: status(agent),
      updated: agent.updatedAt || agent.createdAt || null,
      provider: agent.provider,
    });
  }
  return [...rows.values()].sort((a, b) => Date.parse(b.updated || '') - Date.parse(a.updated || ''));
}

// Only the latest visible reply is used for the monitor and meeting preview.
// AgentChat owns the full conversation, including tools and earlier turns.
export async function summary(api: Api, id: string): Promise<string> {
  const timeline = api.agents.ref(id).timeline;
  let page = await timeline.refetch({ direction: 'tail', limit: 60 });
  while (true) {
    const sorted = [...page.entries].sort((a, b) => b.seqStart - a.seqStart);
    for (const { item } of sorted) {
      if (item.type !== 'assistant_message' || !item.text.trim()) continue;
      const text = redact(item.text);
      return text.length > 800 ? text.slice(0, 799) + '…' : text;
    }
    const first = sorted.at(-1);
    if (!page.hasOlder || page.staleCursor || page.gap || !first) return '';
    const older = await timeline.refetch({
      direction: 'before',
      cursor: { epoch: page.epoch, seq: first.seqStart },
      limit: 60,
    });
    if (older.epoch !== page.epoch || !older.entries.some((row) => row.seqStart < first.seqStart)) return '';
    page = older;
  }
}
