import { chromium, expect } from '@playwright/test';
if (!process.env.WORKBENCH_CDP) throw Error('需要 browser-lease');
const browser = await chromium.connectOverCDP(process.env.WORKBENCH_CDP);
const page = await browser.contexts()[0].newPage(),
  errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const click = (name, nth = 0) =>
  page.getByRole('button', { name, exact: true }).nth(nth).click({ timeout: 4000 });
const see = (label) => expect(page.getByText(label).first()).toBeVisible({ timeout: 4000 });
const opened = (agentId, serverId) =>
  expect.poll(() => page.evaluate(() => window.lastTarget)).toEqual({ agentId, serverId });
const shot = async (name) => {
  if (process.env.WORKBENCH_ARTIFACTS)
    await page.screenshot({ path: process.env.WORKBENCH_ARTIFACTS + '/' + name + '.png' });
};
try {
  for (const w of [1400, 390]) {
    await page.setViewportSize({ width: w, height: w === 390 ? 840 : 940 });
    await page.goto(
      (process.env.WORKBENCH_PREVIEW_URL || 'http://127.0.0.1:5187') + '/?fleet' + (w === 390 ? '&dark' : ''),
    );
    await page.evaluate(() =>
      window.addEventListener('workbench:navigation', (event) => (window.lastTarget = event.detail)),
    );
    await click('每日检查页面');
    // 七天三项一张表，默认说明今天的三项结果。
    const today = page.getByRole('button', { name: /^今天：/ });
    await expect(today).toHaveAccessibleName('今天：对抗审查需关注，虚拟学员巡检需关注，夜间检查通过');
    await expect(page.getByTestId('daily-cell')).toHaveCount(21);
    await see('9/10 项通过');
    await see('验收部分完成');
    await see('接口通过');
    await click('打开原会话');
    await opened('review-0', 'remote-a');
    await click('打开匹配会话');
    await opened('patrol-0', 'remote-a');
    await shot('daily-' + w);
    // 看某一天：上一天的会话在没连上的执行机上，仍可尝试打开。
    const days = page.getByRole('button', { name: /^(今天|\d\d-\d\d)：/ });
    await expect(days).toHaveCount(7);
    await days.nth(5).click();
    await see('10/10 项通过');
    await see('执行机未连接');
    await see('patrol-1');
    await click('打开匹配会话');
    await opened('patrol-1', 'unavailable');
    // 看某一项的七天。
    await click('虚拟学员巡检，看近 7 天');
    await see('未见记录');
    await expect(page.getByRole('button', { name: '打开匹配会话', exact: true })).toHaveCount(6);
    // 刷新后停在原来看的内容上；窄屏的刷新在同步状态里。
    if (w === 390) await click('同步状态与提示');
    await click('刷新');
    await see('未见记录');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(w);
  }
  expect(errors).toEqual([]);
  console.log('daily preview passed');
} catch (e) {
  console.log(errors, (await page.locator('body').innerText()).slice(0, 480));
  throw e;
} finally {
  await page.close();
  await browser.close();
}
