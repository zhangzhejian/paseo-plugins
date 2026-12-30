import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openWorkbench, rememberWorkbench } from '../client/last-workbench';

test('入口回到上次打开的工作台；还没打开过或那个用不了时，打开当前设备的', () => {
  const opened: unknown[] = [];
  const on = (host: string) => (input: unknown) => void opened.push([host, input]);
  const last = () => opened.at(-1);

  openWorkbench(on('mini'));
  assert.deepEqual(last(), ['mini', { screenId: 'workbench' }]);

  // 在 MacBook 的工作台里点开 Mac mini 的会话，再点入口。
  rememberWorkbench(on('macbook'));
  openWorkbench(on('mini'));
  assert.deepEqual(last(), ['macbook', { screenId: 'workbench' }]);
  openWorkbench(on('mini'), { view: 'tokens' });
  assert.deepEqual(last(), ['macbook', { screenId: 'workbench', params: { view: 'tokens' } }]);
  assert.equal(opened.length, 3);

  // MacBook 断开：只打开当前设备的。
  rememberWorkbench(() => {
    throw Error('Paseo host is disconnected');
  });
  openWorkbench(on('mini'));
  assert.deepEqual(last(), ['mini', { screenId: 'workbench' }]);
  assert.equal(opened.length, 4);
});
