import { chromium, expect } from '@playwright/test';
if (!process.env.WORKBENCH_CDP) throw Error('需要 browser-lease');
const browser = await chromium.connectOverCDP(process.env.WORKBENCH_CDP);
const page = await browser.contexts()[0].newPage(),
  errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const click = (name) => page.getByRole('button', { name, exact: true }).first().click({ timeout: 4000 });
/** 分页名后面跟着数量。 */
const tab = (name) => page.getByRole('tab', { name: new RegExp(`^${name}( \\d+)?$`) });
const link = (name) => page.getByRole('link', { name, exact: true });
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
    // 总览：每个数字都能点进对应清单。
    await see('版本、镜像和副本都与部署声明一致');
    await expect(page.getByTestId('release-rail')).toBeVisible();
    await shot('prod-' + w);
    if (w > 390) {
      await page.keyboard.press('4');
      await expect(tab('发布记录')).toHaveAttribute('aria-selected', 'true');
      await see('15 分钟检查');
      await page.keyboard.press('1');
      await expect(page.getByTestId('release-rail')).toBeVisible();
    }
    await click('缺陷修复 1');
    await expect(tab('待发布')).toHaveAttribute('aria-selected', 'true');
    await expect(link('修复练习页刷新后丢失草稿')).toBeVisible();
    await expect(link('支持课程作品预览')).toHaveCount(0);
    await click('全部');
    await expect(link('支持课程作品预览')).toBeVisible();
    await expect(link('验收 #142')).toBeVisible();
    // 发布记录：批次进度和构建在同一页。
    await tab('发布记录').click();
    await see('已开始，待核对');
    await see('9 / 12 步完成');
    await see('发布样例');
    await shot('progress-' + w);
    await click('核对本批验收项');
    await expect(tab('生产验收')).toHaveAttribute('aria-selected', 'true');
    await expect(link('草稿恢复')).toBeVisible();
    await expect(link('飞书 · 课程上线后核对 #142')).toBeVisible();
    await click('派发核查 #142');
    await see('不写生产');
    await click('取消');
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
