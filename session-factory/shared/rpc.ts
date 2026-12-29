import {defineRpc, defineSubscription} from "@getpaseo/plugin";
import {z} from "zod";
import {snapshotSchema} from "./model";

export const snapshotRpc = defineRpc({name: "factory.snapshot", input: z.object({}), output: snapshotSchema});

/** 只推送修订号，不带会话内容；客户端收到后再拉快照。 */
export const changesRpc = defineSubscription({name: "factory.changes", input: z.object({enabled: z.boolean()}), event: z.object({revision: z.number()})});

const id = z.string().min(1).max(256);
export const answerRpc = defineRpc({
  name: "factory.answer",
  input: z.object({id, permissionId: z.string().min(1).max(256), behavior: z.enum(["allow", "deny"]), actionId: z.string().max(256).optional()}),
  output: z.object({ok: z.literal(true)}),
});
/** 场边喊话：给会话追加一句话。 */
export const shoutRpc = defineRpc({name: "factory.shout", input: z.object({id, text: z.string().trim().min(1).max(4000)}), output: z.object({ok: z.literal(true)})});
/** 签收入库：归档会话。 */
export const archiveRpc = defineRpc({name: "factory.archive", input: z.object({id}), output: z.object({ok: z.literal(true)})});
