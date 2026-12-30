import { defineRpc } from '@getpaseo/plugin';
import { z } from 'zod';

export const signal = z.object({
  name: z.string(),
  summary: z.string(),
  basis: z.string().optional(),
  detail: z.string(),
  url: z.string(),
  at: z.number(),
});
export type Signal = z.infer<typeof signal>;
export const businessRead = defineRpc({
  name: 'inbox.business',
  input: z.object({ force: z.boolean() }),
  output: signal.array(),
});
