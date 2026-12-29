import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { departments, locate, nextStep, samples, sampleRules, seating, steps } from '../scene/pipeline.js';
import { loadPrefs, savePrefs } from '../client/prefs.ts';

const agent = (name, project = '示例', id = name) => ({ id, name, project });

test('五个部门各有六个环节，每个环节都有设备模型', () => {
  assert.equal(departments.length, 5);
  assert.ok(departments.every((d) => d.steps.length === 6));
  assert.equal(new Set(steps.map((s) => s.id)).size, 30);
  const source = readFileSync(new URL('../scene/machines.js', import.meta.url), 'utf8');
  for (const s of steps) assert.ok(source.includes('\n  ' + s.machine + '(s, m) {'), s.machine);
});

test('专业词归入对应环节，普通软件任务留在待分配', () => {
  for (const [name, id] of [
    ['整理靶点证据', 'target'],
    ['细胞培养记录', 'cell'],
    ['受试者入组周报', 'enroll'],
    ['灌装线停机分析', 'fill'],
    ['华东销售复盘', 'sales'],
  ])
    assert.equal(locate(agent(name)).step.id, id);
  for (const name of ['修复登录测试', '接口对接', '软件包装与发布', '调整模型定价', '补充单元测试', 'sand box'])
    assert.equal(locate(agent(name)).step, undefined, name);
});

test('单个会话的安排优先于项目安排，项目安排优先于关键词', () => {
  const a = agent('细胞培养记录', '甲');
  assert.equal(locate(a, { 'p:甲': 'qc' }).step.id, 'qc');
  assert.equal(locate(a, { 'p:甲': 'qc', ['s:' + a.id]: 'sales' }).step.id, 'sales');
  assert.equal(locate(a, { 'p:甲': 'qc', ['s:' + a.id]: 'pool' }).step, undefined);
  assert.equal(locate(a, { 'p:甲': 'unknown' }).step.id, 'cell');
});

test('同环节的会话排到后面的房间，空环节保留工位', () => {
  const list = [agent('靶点 1'), agent('靶点 2'), agent('分子动力学')];
  const s = seating(list, departments[0], {});
  assert.equal(s.pages, 2);
  assert.deepEqual(s.page(0).map((a) => a?.name ?? null), ['靶点 1', null, null, null, null, '分子动力学']);
  assert.deepEqual(s.page(1).map((a) => a?.name ?? null), ['靶点 2', null, null, null, null, null]);
});

test('环节可以跨部门流转，最后一步没有下一环节', () => {
  assert.equal(nextStep('compute').id, 'cell');
  assert.equal(nextStep('service'), undefined);
});

test('演示会话都有有效环节', () => {
  assert.ok(samples.every((a) => locate(a, sampleRules()).step.id === a.stage));
});

test('偏好按主机保存，并丢弃无效内容', () => {
  const data = new Map();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v) },
  });
  savePrefs('a', { bio: true, dept: 'testing', rules: { 's:1': 'cell', bad: 'cell', 's:2': 5 } });
  assert.deepEqual(loadPrefs('a'), { bio: true, dept: 'testing', rules: { 's:1': 'cell' } });
  assert.equal(loadPrefs('b'), null);
});
