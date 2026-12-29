import type {PluginServerContext} from "@getpaseo/plugin/server";
import {answerRpc, archiveRpc, changesRpc, shoutRpc, snapshotRpc} from "./shared/rpc";
import {FactoryService} from "./server/service";

export default function contribute(server: PluginServerContext) {
  const service = new FactoryService();
  let revision = 0;
  const listeners = new Set<(revision: number) => void>();
  const publish = () => { revision++; for (const l of listeners) l(revision); };

  const events = ["agent.created", "agent.turn_started", "agent.turn_ended", "agent.permission_requested", "agent.permission_resolved", "agent.archived", "agent.closed"] as const;
  const removeHooks = events.map(event => server.on(event, ({agent}) => { service.invalidate(agent.id); publish(); }));
  // 运行中的会话没有逐条事件推给插件；每 10 秒发一次修订，让解说字幕跟上。
  const ticker = setInterval(publish, 10000);

  server.handle(changesRpc, (input, context) => {
    if (!input.enabled || context.signal.aborted) return;
    const listener = (r: number) => { void context.push({revision: r}).catch(() => listeners.delete(listener)); };
    listeners.add(listener);
    listener(revision);
    context.signal.addEventListener("abort", () => listeners.delete(listener), {once: true});
  });
  server.handle(snapshotRpc, (_, ctx) => service.snapshot(ctx.paseo));
  server.handle(answerRpc, async (input, ctx) => {
    const response = input.behavior === "allow"
      ? {behavior: "allow" as const, ...(input.actionId ? {selectedActionId: input.actionId} : {})}
      : {behavior: "deny" as const, ...(input.actionId ? {selectedActionId: input.actionId} : {}), message: "用户在会话工厂里拒绝了这个操作"};
    await ctx.paseo.agents.ref(input.id).respondToPermission({requestId: input.permissionId, response});
    service.invalidate(input.id); publish();
    return {ok: true as const};
  });
  server.handle(shoutRpc, async (input, ctx) => {
    await ctx.paseo.agents.ref(input.id).send(input.text);
    service.invalidate(input.id); publish();
    return {ok: true as const};
  });
  server.handle(archiveRpc, async (input, ctx) => {
    await ctx.paseo.agents.ref(input.id).archive();
    service.invalidate(input.id); publish();
    return {ok: true as const};
  });

  return () => { clearInterval(ticker); removeHooks.forEach(remove => remove()); listeners.clear(); };
}
