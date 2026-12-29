import {test} from "node:test";
import assert from "node:assert/strict";
import {describeTool, footerOf, kindOf, reworksOf, stateOf} from "../shared/model";

const base = {status: "idle", pendingPermissions: 0, background: 0, reply: ""};

test("宿主信号优先于回复标签", () => {
  assert.equal(stateOf({...base, pendingPermissions: 1, reply: "【已交付】完成"}).state, "decision");
  assert.equal(stateOf({...base, status: "error", reply: "【已交付】完成"}).state, "blocked");
  assert.equal(stateOf({...base, status: "running", reply: "【待你决定】选 A"}).state, "running");
  assert.equal(stateOf({...base, background: 2}).state, "running");
  assert.equal(stateOf({...base, archivedAt: "2026-12-10T10:00:00Z", pendingPermissions: 1}).state, "archived");
});

test("空闲时按最后一行状态标签分工位", () => {
  assert.deepEqual(stateOf({...base, reply: "正文\n【待你决定】选数据库：A 还是 B"}), {state: "decision", reason: "选数据库：A 还是 B"});
  assert.equal(stateOf({...base, reply: "【待你操作】请登录"}).state, "decision");
  assert.equal(stateOf({...base, reply: "【未完成】卡在权限"}).state, "blocked");
  assert.equal(stateOf({...base, reply: "【已交付】写好了"}).state, "delivered");
  assert.equal(stateOf({...base, reply: "随便聊聊"}).state, "delivered");
});

test("代码块里的标签不算", () => {
  assert.equal(footerOf("```\n【待你决定】示例\n```\n结束"), null);
});

test("任务类型", () => {
  assert.equal(kindOf("fix: 登录报错"), "fix");
  assert.equal(kindOf("部署 botcord 到生产"), "deploy");
  assert.equal(kindOf("调研 2.5D 小 demo"), "research");
  assert.equal(kindOf("重构 service.ts"), "refactor");
  assert.equal(kindOf("写 README 文档"), "docs");
  assert.equal(kindOf("加一个导出按钮"), "feat");
});

test("解说字幕与返工", () => {
  assert.equal(describeTool("Edit", {filePath: "/a/b/src/app.ts"}), "改 src/app.ts");
  assert.equal(describeTool("Bash", {command: "npm test"}), "跑命令 npm test");
  assert.match(describeTool("Task", {description: "查文档"}), /^派子 agent/);
  assert.equal(reworksOf({userTurns: 3}), 2);
  assert.equal(reworksOf({userTurns: 0}), 0);
});
