import { chromium, expect } from '@playwright/test';
if (!process.env.WORKBENCH_CDP) throw Error('需要 browser-lease');
const browser = await chromium.connectOverCDP(process.env.WORKBENCH_CDP);
const page = await browser.contexts()[0].newPage();
const url = (process.env.WORKBENCH_PREVIEW_URL || 'http://127.0.0.1:5187') + '/?fleet&dispatch&batch&desk';
const button = (name) => page.getByRole('button', { name, exact: true }).first();
const click = (name) => button(name).click({ timeout: 5000 });
const launches = () => page.evaluate(() => window.__launches ?? []);
const tab = (name) => page.getByRole('tab', { name: new RegExp('^' + name + ' ') }).click({ timeout: 5000 });
try {
  for (const width of [1400, 390]) {
    await page.setViewportSize({ width, height: 860 });
    await page.goto(url);
    await click('Prod 发布页面');
    await tab('生产验收');
    await click('关联待发布改动');
    await click('全部验收 1 项');
    await expect(page.getByText(/请完成下面这些 botlearn-course 生产验收单/)).toContainText('/issues/142');
    await expect(page.getByText(/请完成下面这些 botlearn-course 生产验收单/)).not.toContainText('/issues/200');
    await click('取消');
    await click('全部');
    await click('全部验收 35 项');
    expect(await launches()).toEqual([]);
    await click('新建会话并派发');
    await expect(button('全部验收 0 项')).toBeDisabled();
    const jobs = await launches();
    expect(jobs).toHaveLength(1);
    expect(new Set(jobs[0].agent.prompt.match(/issues\/\d+/g)).size).toBe(35);
    await page.goto(url);
    await click('统一待办页面');
    await tab('全部');
    await click(/^全部核查 [1-9]/);
    await click('新建会话并派发');
    const sent = await launches();
    expect(sent).toHaveLength(1);
    const [test, read] = sent[0].agent.prompt.split('以下事项仅做只读核查');
    expect(test).toContain('/issues/142');
    expect(test).not.toContain('/issues/101');
    expect(read).toContain('/issues/101');
    expect(read).toContain('feishu.cn');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  console.log('生产验收和统一待办批量派发通过');
} finally {
  await page.close();
  await browser.close();
}
