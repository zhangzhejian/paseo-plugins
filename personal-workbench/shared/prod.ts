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
// 与发布详情共用仓库、标签和上限。首页只传数量，读取失败时 count 为空。
export const acceptanceLimit = 1000;
export const acceptanceCount = defineRpc({
  name: 'workbench.prod.acceptance-count',
  input: z.object({}).strict(),
  output: z.object({ at: n, count: n.int().min(0).max(acceptanceLimit).nullable(), busy: z.boolean() }),
});
export type AcceptanceCount = z.infer<typeof acceptanceCount.output>;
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
export const prepareNotice =
  '派发会使用该 Agent 的额度，会运行 Test 和模型练习。测出这批带来的严重问题时，Agent 会直接修，修复分支正常推送、评审、合并并部署 Test。还没开始部署的旧批次会作废。这里不批准生产操作，发布要等你看过决定单再定。';
export const prepareText = `请在 botlearn-ai/botlearn-course 按 main 最新 prod-release 技能准备中国生产发布，做到决定单为止。这不是发布批准：不推发布分支，不做正式构建，不建部署单，不改生产。修复分支按项目规则正常推送、评审、合并并部署 Test。
1. 有旧批次：还没开始部署的直接作废，用最新主线重开；正在部署的才停下来，告诉我到了哪一步，给我两个选项。
2. 出决定单之前，把能补的测试补完。“先补测再给你看”不能作为选项。确实测不了的，写清为什么、影响谁、上线后怎么看。
3. 测出这批带来的严重问题，直接修好重测，不用先问。
4. 开测后锁定版本，后来合入的默认留到下一批；我点名要带上的，按 prod-release 的要求补测，并告诉我会晚多久。
5. 发布要用到的入口和权限先查通，例如生产库只读核验。线上默认关着的新功能开关列出来，问我开不开。
6. 交回来第一句写：建议今天发还是不发。接着最多 3 个风险点，每个写影响谁、多严重、出事怎么办。回退每次都要先经我同意，发布选项里不能带自动回退；技能里写的自动退回以这条为准，不用顺手去改技能。其余放决定单。用平常话写。`;
