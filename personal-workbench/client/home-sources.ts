import type { RpcInput, RpcOutput } from '@getpaseo/plugin';
import { categories, groupItems, type inboxRead } from '../shared/inbox';
import { acceptanceLimit, type AcceptanceCount, type Live } from '../shared/prod';
import { age } from '../shared/time';
import { localDay, type dailyRead } from '../shared/daily';

type Inbox = RpcOutput<typeof inboxRead>;
export type Check = RpcOutput<typeof dailyRead>;
type InboxReader = (input: RpcInput<typeof inboxRead>) => Promise<Inbox>;

// 只读服务端当前快照。同步尚未结束或跨页版本变化时，不展示半份结果。
export async function readInbox(read: InboxReader, active: () => boolean) {
  const first = await read({ offset: 0, force: false });
  if (first.github.busy || first.lark.busy) return;
  const items = [...first.items];
  let more = first.more;
  while (more && active()) {
    if (!items.length) throw Error('待办分页为空');
    const next = await read({ offset: items.length, force: false });
    if (next.generation !== first.generation) return;
    if (!next.items.length) throw Error('待办分页为空');
    items.push(...next.items);
    more = next.more;
  }
  if (!more) return { ...first, items, more };
}

// undefined 正在核对，null 读取失败。明细页和概览都使用服务端原始采集时间。
export type Reading<T> = T | null | undefined;
export type Summary = {
  label: string;
  note: string;
  at?: number;
  level?: 'attention' | 'error' | 'loading';
};
const waiting = (failed: boolean, note: string): Summary =>
  failed ? { label: '读取失败，尚未核对', note, level: 'error' }
    : { label: '正在核对…', note, level: 'loading' };

export function inboxSummary(data: Reading<Inbox>, now: number): Summary {
  const scope = 'GitHub · 飞书';
  if (!data) return waiting(data === null, scope);
  const { github, lark } = data;
  const missing = [github.error || !github.at ? 'GitHub' : '', lark.error || !lark.at ? '飞书' : ''].filter(Boolean);
  if (missing.length === 2) return waiting(true, scope);
  const valid = data.items.filter(i => !missing.includes(i.source));
  const today = new Date(now);
  const due = groupItems(valid).filter(g => categories(g, today).has('到期提醒')).length;
  if (missing.length) return {
    label: due ? `已查到 ${due} 项到期或逾期` : '待办未核对完',
    level: 'error', note: missing[0] + ' 未核对', at: missing[0] === '飞书' ? github.at : lark.at,
  };
  return { label: `${due} 项到期或逾期`, note: scope, at: Math.min(github.at, lark.at), level: due ? 'attention' : undefined };
}

// 发布页读的是整个课程仓库；统一待办仅含我创建或分配给我的未关闭事项。
// 首页不发起生产集群、版本差异或构建查询。异常沿用发布页最后读到的状态并标明时间。
export function prodSummary(data: Reading<AcceptanceCount>, live: Live | undefined, error: string, now: number): Summary {
  const status = live?.runs[0]?.status;
  const failed = !!status && ['failure', 'timed_out', 'startup_failure'].includes(status);
  const partial = !!error || live?.warnings.some(w => w.includes('构建记录'));
  const state = failed ? '构建失败' : partial || !status ? '构建未核对'
    : status === 'success' ? '构建成功' : status === 'cancelled' ? '构建已取消'
    : status === 'in_progress' ? '构建中' : '构建待确认';
  const note = live?.at && state !== '构建未核对'
    ? `${age(new Date(live.at).toISOString(), now)}查看 · ${state}` : state;
  const level = failed || partial ? 'error' : undefined;
  if (data === undefined || data?.busy)
    return { label: '正在核对验收单…', note, level: level ?? 'loading' };
  if (!data || data.count === null || !data.at)
    return { label: '验收单未核对', note, level: 'error' };
  const label = `${data.count}${data.count === acceptanceLimit ? '+' : ''} 项待验收`;
  return { label, note, at: live?.at && state !== '构建未核对' ? undefined : data.at, level: level ?? (data.count ? 'attention' : undefined) };
}

export function nightlyUntil(now: number) {
  return Math.min(now + 15 * 60000, Date.parse(localDay(now) + 'T16:00:00Z'));
}

export function dailySummary(checks: Reading<Check>[], now: number): Summary {
  const day = localDay(now);
  const valid = checks.filter((x): x is Check => !!x && !x.error && !!x.at && localDay(x.at) === day);
  const missing = checks.length - valid.length;
  const failed = checks.some(x => x === null || (x && (x.error || !x.at || localDay(x.at) !== day)));
  if (!valid.length) return waiting(failed, '今日 · 3 项检查');
  const rows = valid.map(x => x.rows.filter(r => r.day === day));
  // 同明细日历，只有手动执行不能替代当天定时记录。
  const recorded = rows.filter(group => group.some(r => !r.manual));
  const attention = recorded.filter(group => group.some(r => r.state !== 'ok')).length;
  const at = Math.min(...valid.map(x => x.at));
  return {
    label: attention ? `今日 ${attention} 项需关注` : `今日 ${recorded.length}/3 项有记录`,
    note: missing ? `${missing} 项${failed ? '未核对' : '核对中'}` : attention ? `${recorded.length}/3 项有记录` : '北京时间',
    level: failed ? 'error' : attention ? 'attention' : missing ? 'loading' : undefined, at,
  };
}
