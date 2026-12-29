import { z } from 'zod';
import { defineRpc } from '@getpaseo/plugin';
export const repo = 'botlearn-ai/botlearn-course';
/** Paseo 里的项目名，派发时在这个项目下新建工作区。 */
export const project = 'botlearn-course';
export const origin = 'https://github.com/' + repo;
export const services = ['botlearn-course-api', 'botlearn-agent-svc', 'botlearn-course-web'];
export const steps: Record<string, string> = {
  before: '生产基线',
  build: '正式构建',
  static: '静态资源',
  database: '数据库迁移',
  sandbox_program: '沙盒程序',
  api: '课程接口',
  agent: '练习服务',
  web: '网页',
  check_5: '5 分钟检查',
  check_15: '15 分钟检查',
  check_60: '1 小时检查',
  check_rounds: '两门课整轮练习',
};
const s = z.string(),
  n = z.number(),
  strings = s.array();
const service = z.object({
  name: s,
  version: s,
  digest: s,
  declared: s,
  expected: s,
  ready: n,
  total: n,
  updated: n,
  stable: z.boolean(),
});
const change = z.object({ sha: s, title: s, pr: n, kind: s });
const run = z.object({ id: n, title: s, status: s, at: s });
const issue = z.object({ number: n, title: s, labels: strings, refs: n.array(), url: s });
const record = z.object({
  id: s,
  candidate: s,
  baseline: s,
  stage: s,
  decision: s,
  result: s,
  alarms: s,
  warning: s,
  learners: strings.default([]),
  prs: n.array(),
  tests: strings,
  actions: z.array(z.object({ key: s, state: s, note: s, at: s })),
});
export type Batch = z.infer<typeof record>;
export type Service = z.infer<typeof service>;
export type Change = z.infer<typeof change>;
export type Ticket = z.infer<typeof issue>;
export const liveSchema = z.object({
  at: n,
  todos: z.array(z.object({ title: s, url: s, due: s })),
  services: service.array(),
  base: s,
  head: s,
  ahead: n,
  changes: change.array(),
  runs: run.array(),
  issues: issue.array(),
  warnings: strings,
  checks: strings,
});
export type Live = z.infer<typeof liveSchema>;
export const filesSchema = z.object({ records: record.array(), warning: s, at: n });
export const prodRead = defineRpc({
  name: 'workbench.prod.read',
  input: z.object({ kind: z.enum(['live', 'files']), offset: n.int().nonnegative(), force: z.boolean() }),
  output: z.object({ id: n, busy: z.boolean(), chunk: s, more: z.boolean(), error: s }),
});
export function included(ticket: Ticket, prs: Set<number>) {
  return ticket.refs.some((pr) => prs.has(pr));
}
export function aligned(x: Service) {
  return !!x.version && !!x.digest && x.version === x.declared && x.expected === x.digest && x.stable;
}
export const prepareText =
  '请在 botlearn-ai/botlearn-course 按 main 最新 prod-release 技能准备中国生产发布，只做到第 1–4 步。核对真实线上版本，确认候选范围，完成 Test 验证、问题分级和复核，生成决定单并发给我。已有未结束批次时先只读核对并报告，不要另开批次。缺少证据标为未验证。此消息不是发布批准，不推分支、不做正式构建、不建或合并部署单、不改生产，停在决定单等我明确回复。';
