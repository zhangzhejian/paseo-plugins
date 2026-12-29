import { chromium, expect } from '@playwright/test';
if (!process.env.WORKBENCH_CDP) throw Error('需要 browser-lease');
const browser = await chromium.connectOverCDP(process.env.WORKBENCH_CDP);
const page = await browser.contexts()[0].newPage(),
  errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const click = (name) => page.getByRole('button', { name, exact: true }).first().click({ timeout: 4000 });
const see = (label) => expect(page.getByText(label).first()).toBeVisible({ timeout: 4000 });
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
    await click('每日检查页面');
    await see('9/10 项通过');
    await see('验收部分完成');
    await see('接口通过');
    await shot('daily-' + w);
    await click('虚拟学员巡检历史');
    await see('10/10 项通过');
    await click('刷新结果');
    await see('未见记录');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(w);
  }
  expect(errors).toEqual([]);
  console.log('daily preview passed');
} finally {
  await page.close();
  await browser.close();
}
