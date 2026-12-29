import { defineRpc } from '@getpaseo/plugin';
import { z } from 'zod';
export const names = { review: '对抗审查', patrol: '虚拟学员巡检', nightly: '夜间检查' };
export const kinds = ['review', 'patrol', 'nightly'] as const;
export type Kind = (typeof kinds)[number];
export const entry = z.object({
  day: z.string(),
  state: z.enum(['ok', 'attention', 'pending']),
  detail: z.string().max(240),
  url: z
    .string()
    .regex(
      /^https:\/\/(?:[a-z0-9-]+\.feishu\.cn\/(?:docx|wiki)\/[a-zA-Z0-9]+|github\.com\/botlearn-ai\/botlearn-course\/actions\/runs\/\d+)$/,
    )
    .max(200)
    .optional(),
  session: z
    .object({
      agentId: z.string().uuid(),
      serverId: z.string().regex(/^srv_[A-Za-z0-9_-]{1,80}$/),
      source: z.enum(['owner', 'matched']),
    })
    .optional(),
  manual: z.boolean().optional(),
});
export type Entry = z.infer<typeof entry>;
export const dailyRead = defineRpc({
  name: 'workbench.daily.read',
  input: z.object({ kind: z.enum(kinds), force: z.boolean() }),
  output: z.object({ at: z.number(), busy: z.boolean(), error: z.string(), rows: entry.array() }),
});
export function localDay(time: number) {
  return new Date(time + 8 * 3600000).toISOString().slice(0, 10);
}
