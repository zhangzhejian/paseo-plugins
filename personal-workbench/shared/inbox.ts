import { z } from 'zod';
import { defineRpc } from '@getpaseo/plugin';
import { labels, type Task } from './model';

export const itemSchema = z.object({
  id: z.string(),
  source: z.enum(['飞书', 'GitHub', 'Paseo']),
  title: z.string(),
  project: z.string(),
  url: z.string(),
  due: z.string(),
  created: z.string().optional(),
  tags: z.array(z.string()),
  linkReason: z.enum(['short', 'full']).optional(),
  originalTitle: z.string().optional(),
  stale: z.boolean().optional(),
  revision: z.string(),
});
export type Item = z.infer<typeof itemSchema>;
export const target = itemSchema.pick({ id: true, revision: true });
export const verdict = z.enum(['通过', '未通过', '待复查']);
export const recordInput = target.extend({ result: verdict, note: z.string().trim().min(1).max(1500) });
export const recordSchema = recordInput.extend({ at: z.string(), title: z.string(), url: z.string() });
export type Review = z.infer<typeof recordSchema>;
const sync = z.object({ at: z.number(), error: z.string(), busy: z.boolean() });
export const snapshot = z.object({
  items: z.array(itemSchema),
  github: sync,
  lark: sync,
  more: z.boolean(),
  generation: z.number(),
});
export const inboxRead = defineRpc({
  name: 'inbox.read',
  input: z.object({ offset: z.number().int().nonnegative(), force: z.boolean() }),
  output: snapshot,
});
export const inboxFinish = defineRpc({
  name: 'inbox.finish',
  input: target.extend({ confirm: z.literal(true) }),
  output: z.object({ done: z.boolean() }),
});
export const inboxReview = defineRpc({ name: 'inbox.review', input: recordInput, output: recordSchema });
export const inboxHistory = defineRpc({
  name: 'inbox.history',
  input: z.object({ offset: z.number().int().nonnegative() }),
  output: z.array(recordSchema),
});
export function sessionItem(t: Task): Item {
  return {
    source: 'Paseo',
    created: t.updatedAt,
    id: JSON.stringify([t.hostId, t.id]),
    revision: t.revision,
    title: t.taskTitle || t.title,
    originalTitle: t.title,
    stale: t.stale,
    project: t.project || t.workspace,
    url: '',
    due: '',
    tags: [labels[t.bucket]],
  };
}
export function projectName(x: string) {
  return x.replace(/\/+$/, '').split('/').pop() || '未分类';
}
export function groupItems(items: Item[]) {
  const groups = new Map<string, Item[]>(),
    lookup = new Map<string, Set<string>>();
  for (const i of items)
    if (i.source === 'GitHub') {
      groups.set(i.id, [i]);
      const key = (projectName(i.project) + '#' + i.id.split('#').pop()).toLowerCase();
      const ids = lookup.get(key) ?? new Set<string>();
      ids.add(i.id);
      lookup.set(key, ids);
    }
  for (const i of items)
    if (i.source !== 'GitHub') {
      // 光凭多个编号不能判定为同一事项。重复引用同一个 Issue 只计一次。
      const ids = new Set<string>();
      let uncertain = false,
        inferred = false;
      for (const title of new Set([i.title, i.originalTitle || ''])) {
        for (const m of title.matchAll(
          /https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/issues\/(\d+)\b|(?<![\w./-])(?:([\w.-]+\/[\w.-]+))?#(\d+)\b/gi,
        )) {
          const num = m[2] || m[4];
          const full = m[1] || m[3] || (/^[\w.-]+\/[\w.-]+$/.test(i.project) ? i.project : '');
          const candidates = lookup.get((projectName(i.project) + '#' + num).toLowerCase());
          if (full) ids.add('gh:' + full.toLowerCase() + '#' + num);
          else if (candidates?.size === 1) {
            inferred = true;
            ids.add([...candidates][0]);
          } else uncertain = true;
        }
      }
      const [id] = ids;
      const linked = !uncertain && ids.size === 1 && groups.has(id);
      const key = linked ? id : i.id;
      const group = groups.get(key) ?? [];
      group.push(linked ? { ...i, linkReason: inferred ? 'short' : 'full' } : i);
      groups.set(key, group);
    }
  return [...groups.values()];
}
export function dueLabel(i: Item, now: Date) {
  if (!i.due) return '';
  const d = new Date(i.due);
  if (d.toDateString() === now.toDateString()) return '今日到期';
  return d < now ? '已逾期' : '';
}
export function categories(group: Item[], now: Date) {
  const tags = group.flatMap((i) => i.tags),
    out = new Set(tags);
  if (group.some((i) => i.source === '飞书' && /验证|验收|回归/.test(i.title))) out.add('待验证');
  if (group.some((i) => dueLabel(i, now))) out.add('到期提醒');
  if (tags.some((t) => /验收：外部依赖|验收：观察中/.test(t))) out.add('等外部');
  if (
    tags.some((t) => /生产验收|验收：|已交付/.test(t)) ||
    group.some((i) => /待验证|待验收|复验|待回归/.test(i.title))
  )
    out.add('待验证');
  if (out.has('到期提醒') || !['等外部', '可选', '以后', '已验收', '验收：已延期'].some((t) => out.has(t)))
    out.add('当前');
  return out;
}
