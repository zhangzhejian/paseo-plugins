import { chromium, expect } from '@playwright/test';
if (!process.env.WORKBENCH_CDP) throw Error('需要 browser-lease');
const browser = await chromium.connectOverCDP(process.env.WORKBENCH_CDP);
const page = await browser.contexts()[0].newPage(),
  errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const click = (name) =>
  page
    .getByRole('button', { name, exact: true })
    .or(page.getByRole('tab', { name, exact: true }))
    .first()
    .click({ timeout: 4000 });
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
    await click('Prod 发布页面');
    await see('三项声明一致');
    await shot('prod-' + w);
    if (w > 390) {
      await page.keyboard.press('3');
      await see('15 分钟检查');
      await page.keyboard.press('1');
      await see('三项声明一致');
    }
    await click('待发布');
    await click('缺陷修复');
    await see('1 条匹配');
    await click('发布进度');
    await see('15 分钟检查');
    await see('已开始，待核对');
    await shot('progress-' + w);
    await click('核对本批验收项');
    await see('生产验收 · 草稿恢复');
    await see('飞书 · 课程上线后核对');
    await click('派发只读核查');
    await see('不写生产');
    await click('取消');
    await click('历史记录');
    await see('发布样例');
    await click('准备下一次发布');
    await see('停在决定单');
    await click('选择会话');
    await see('确认发送给 Agent');
    expect(await page.evaluate(() => window.__dispatch)).toBeUndefined();
    await click('确认发送给 Agent');
    await see('已发送，请在原会话查看结果');
    expect(await page.evaluate(() => window.__dispatch)).toContain('不是发布批准');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(w);
  }
  expect(errors).toEqual([]);
  console.log('Prod preview passed');
} catch (e) {
  console.log(errors, (await page.locator('body').innerText()).slice(0, 480));
  throw e;
} finally {
  await page.close();
  await browser.close();
}
