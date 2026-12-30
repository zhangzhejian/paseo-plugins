import { defineRpc } from '@getpaseo/plugin';
import { z } from 'zod';
import { categories, projectName, type Item } from './inbox';

const id = z.string().min(1).max(700);
export const plan = z.object({ id, kind: z.enum(['关注', '延后']), until: z.number().int().positive() });
export type Plan = z.infer<typeof plan>;
export const plansRead = defineRpc({
  name: 'inbox.plans',
  input: z.object({ offset: z.number().int().nonnegative() }),
  output: z.array(plan),
});
export const plansWrite = defineRpc({
  name: 'inbox.arrange',
  input: z.object({
    ids: z.array(id).min(1).max(20),
    kind: z.enum(['关注', '延后', '恢复']),
    until: z.number().int().nonnegative(),
  }),
  output: z.boolean(),
});
export const stages = ['待执行', '缺陷复验', '补充证据', '观察中', '等外部'] as const;
export const lanes = ['需要我处理', '待验证', '等外部', '到期复查'] as const;
export const ages = ['今天到期', '逾期 1–7 天', '逾期 8–30 天', '逾期超过 30 天'] as const;
const day = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000;
export function describeGroup(items: Item[], now: Date, plans: Map<string, Plan>) {
  const tags = categories(items, now);
  const due = items
    .map((i) => Date.parse(i.due))
    .filter(Number.isFinite)
    .sort((a, b) => a - b)[0];
  const days = due === undefined ? -1 : day(now) - day(new Date(due));
  const age = days < 0 ? '' : ages[days === 0 ? 0 : days <= 7 ? 1 : days <= 30 ? 2 : 3];
  const primary = items[0];
  const key = primary.id;
  const schedule = items.map((i) => plans.get(i.id)).find((p) => p && p.until > now.getTime());
  const urgent = items.some(
    (i) => i.source === 'Paseo' && i.tags.some((t) => t === '待你决定' || t === '待你操作'),
  );
  const waiting = tags.has('等外部');
  const review = tags.has('待验证');
  const stage = !review
    ? ''
    : tags.has('验收：观察中')
      ? '观察中'
      : waiting
        ? '等外部'
        : tags.has('验收：缺陷复验')
          ? '缺陷复验'
          : tags.has('验收：补证据') || tags.has('验收：补样本')
            ? '补充证据'
            : '待执行';
  const later = tags.has('以后') || tags.has('可选') || tags.has('验收：已延期') || tags.has('已验收');
  const paused = schedule?.kind === '延后' && !urgent;
  const lane = urgent
    ? '需要我处理'
    : paused
      ? '已延后'
      : waiting
        ? '等外部'
        : age
          ? '到期复查'
          : later
            ? '暂缓与备选'
            : review
              ? '待验证'
              : '其他事项';
  const focus = schedule?.kind === '关注';
  const sessions = items.filter((i) => i.source === 'Paseo' && !i.stale);
  const running = sessions.filter((i) => i.tags.includes('进行中')).length;
  const parallel = running > 1 ? running : 0;
  const pending = sessions.filter((i) => i.tags.some((t) => t === '待你决定' || t === '待你操作')).length;
  const insight =
    pending > 1
      ? `同一事项有 ${pending} 个会话在等你，先核对能否一起答复`
      : parallel
        ? `同一事项有 ${parallel} 个会话进行中，派发前核对分工`
        : primary.source === 'GitHub' &&
            sessions.some((i) => i.tags.includes('已交付')) &&
            review &&
            !running &&
            !urgent &&
            !waiting &&
            !paused &&
            !later
          ? '会话已交付，Issue 仍开放，请核对验收证据'
          : '';
  const today =
    urgent ||
    focus ||
    (!paused &&
      !waiting &&
      !later &&
      (days === 0 || parallel > 0 || (review && days < 0 && stage !== '观察中')));
  const project = projectName(primary.project);
  // 这些前缀已经由标签和分页表达，标题里不再重复。
  const clean = primary.title.replace(/^\[(以后|可选|等外部)\]\s*/, '').replace(/^生产验收\s*[：:·]\s*/, '');
  const title =
    primary.source === '飞书' &&
    clean.startsWith(primary.project) &&
    /^[:：]/.test(clean.slice(primary.project.length))
      ? clean.slice(primary.project.length + 1).trim() || clean
      : clean;
  const status = urgent
    ? tags.has('待你决定')
      ? '待你决定'
      : '待你操作'
    : paused
      ? '已延后'
      : waiting
        ? stage || '等外部'
        : later
          ? tags.has('可选')
            ? '可选'
            : tags.has('已验收')
              ? '已验收'
              : tags.has('验收：已延期')
                ? '已延期'
                : '以后'
          : stage || age || primary.tags[0] || '待梳理';
  const action = urgent
    ? '打开会话，确认下一步'
    : paused
      ? '等待提醒恢复，或提前恢复'
      : waiting
        ? '核对外部条件是否已满足'
        : age
          ? '复查是否仍需跟进，安排下次提醒'
          : later
            ? '确认是否加入今日关注'
            : stage === '缺陷复验'
              ? '重现原问题并记录复验结果'
              : stage === '补充证据'
                ? '补齐样本或验收证据'
                : review
                  ? '检查验收条件，记录验证结论'
                  : '查看来源，确认下一步';
  return {
    items,
    insight,
    parallel,
    key,
    tags,
    title,
    project,
    lane,
    status,
    stage,
    age,
    due,
    urgent,
    waiting,
    today,
    focus,
    paused,
    schedule,
    action,
  };
}
export type Group = ReturnType<typeof describeGroup>;
export function matches(g: Group, view: string) {
  switch (view) {
    case '今日关注':
      return g.today;
    case '全部':
      return true;
    case '到期复查':
      return !!g.age && !g.paused;
    case '验收看板':
      return !!g.stage;
    default:
      return g.lane === view;
  }
}
