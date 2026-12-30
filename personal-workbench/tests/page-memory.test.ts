import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PageMemory } from '../client/page-memory';
import { sessionCache } from '../client/session-cache';

test('初始值只算一次，之后每次读到同一份', () => {
  const memory = new PageMemory();
  let made = 0;
  const read = () => memory.read<string[]>('inbox.checked', () => [String(++made)]);
  assert.equal(read(), read());
  assert.equal(made, 1);
  // undefined 也是有效的值，例如没有选中项，不能又变回初始值。
  memory.write('inbox.selected', undefined);
  assert.equal(memory.read('inbox.selected', '初始'), undefined);
});
test('页面关掉以后写入仍然保留，重新打开能读到；关掉的页面不再收到通知', () => {
  const memory = new PageMemory();
  let notified = 0;
  const close = memory.subscribe(() => notified++);
  memory.write('inbox.mode', '验收');
  assert.equal(notified, 1);
  close();
  // 点了保存就切走：保存完成时页面已经卸载，表单仍要关上，不能留着再存一次。
  memory.write('inbox.mode', '');
  memory.write('inbox.message', '已保存至验收记录');
  assert.equal(notified, 1);
  assert.equal(memory.read('inbox.mode', '初始'), '');
  assert.equal(memory.read('inbox.message', ''), '已保存至验收记录');
});
test('界面状态按安装主机隔离，切回同一主机时还在', () => {
  sessionCache('memory-a').pages.write('prod.query', '支付');
  assert.equal(sessionCache('memory-b').pages.read('prod.query', ''), '');
  assert.equal(sessionCache('memory-a').pages.read('prod.query', ''), '支付');
});
