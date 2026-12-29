import { chromium, expect } from '@playwright/test';
if (!process.env.WORKBENCH_CDP) throw Error('需要 browser-lease 专属 websocket_url');
const browser = await chromium.connectOverCDP(process.env.WORKBENCH_CDP);
const page = await browser.contexts()[0].newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const click = async (name) =>
  page.getByRole('button', { name, exact: true }).first().click({ timeout: 5000 });
/** 分页名后面跟着数量。 */
const tab = (name) => page.getByRole('tab', { name: new RegExp(`^${name}( \\d+)?$`) });
const rows = () => page.getByTestId('task-row').filter({ visible: true });
const detail = page.getByTestId('desk-detail');
try {
  const url = (process.env.WORKBENCH_PREVIEW_URL || 'http://127.0.0.1:5187') + '/?fleet&desk';
  const shot = async (name) => {
    if (process.env.WORKBENCH_ARTIFACTS)
      await page.screenshot({ path: process.env.WORKBENCH_ARTIFACTS + '/' + name + '.png' });
  };
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto(url);
  await click('统一待办页面');
  await expect(detail).toContainText('核对新用户的课程领取流程');
  await shot('desktop');
  await page.keyboard.press('j');
  await expect(page.getByText('2 / 5', { exact: true })).toBeVisible();
  await page.keyboard.press('k');
  await expect(page.getByText('1 / 5', { exact: true })).toBeVisible();
  // 去别的页面看一眼再回来，搜索词和选中的事项都要还在。
  const search = page.getByPlaceholder('搜索标题、编号或标签').filter({ visible: true });
  await search.fill('核对');
  await click('核对多设备会话状态');
  await expect(detail).toContainText('核对多设备会话状态');
  await click('Prod 发布页面');
  await expect(search).toHaveCount(0);
  await click('统一待办页面');
  await expect(search).toHaveValue('核对');
  await expect(detail).toContainText('核对多设备会话状态');
  await search.fill('');
  await tab('验收看板').click();
  // 横向滚动容器会按内容撑开；一条长标题不能把整列撑宽、把其他列挤出屏幕。
  const columns = await page
    .getByTestId('kanban-column')
    .evaluateAll((list) => list.map((n) => Math.round(n.getBoundingClientRect().width)));
  if (
    columns.length !== 5 ||
    Math.max(...columns) - Math.min(...columns) > 1 ||
    columns.reduce((a, b) => a + b) > 1402
  )
    throw Error('看板列宽不一致：' + columns);
  await shot('board');
  await click('学习报告导出格式复验');
  await expect(detail).toBeVisible();
  await click('返回列表');
  await expect(detail).toHaveCount(0);
  await tab('今日关注').click();
  await click('多选');
  await click('学习报告导出格式复验');
  await click('核对新用户的课程领取流程');
  await click('批量核查');
  await expect(page.getByPlaceholder('派发内容')).toHaveValue(/学习报告导出格式复验/);
  await page.getByRole('button', { name: /本机 · 本机任务/ }).click({ timeout: 5000 });
  await click('确认发送给 Agent');
  await expect(rows().filter({ hasText: '已发送给 Agent' })).toHaveCount(2);
  await click('延后 7 天');
  // 延后的事项离开今日关注，在「全部」里按状态找回。
  await expect(page.getByRole('button', { name: '学习报告导出格式复验', exact: true })).toHaveCount(0);
  await tab('全部').click();
  await click('筛选');
  await click('状态：已延后');
  await expect(tab('全部')).toHaveAccessibleName('全部 2');
  await expect(rows()).toHaveCount(2);
  await click('恢复提醒');
  await expect(tab('全部')).toHaveAccessibleName('全部 1');
  await click('收起筛选');
  await click('去掉状态：已延后');
  await expect(tab('全部')).toHaveAccessibleName('全部 17');
  await page.setViewportSize({ width: 390, height: 820 });
  await page.goto(url + '&dark');
  await click('统一待办页面');
  await expect(rows()).toHaveCount(5);
  await shot('mobile');
  await tab('全部').click();
  const last = page.getByRole('button', { name: '确认验收记录可追溯', exact: true });
  await last.scrollIntoViewIfNeeded();
  const y = (await last.boundingBox()).y;
  await last.click();
  await click('返回列表');
  await expect.poll(async () => Math.abs((await last.boundingBox()).y - y)).toBeLessThan(3);
  await tab('到期复查').click();
  await click('筛选');
  await click('来源：GitHub');
  await click('项目：sample');
  await click('逾期超过 30 天');
  await click('收起筛选');
  await click('导出报表');
  await expect(page.getByText('2 条来源记录')).toBeVisible();
  // 状态只在标题栏写一次。
  await expect(detail.getByText('等外部', { exact: true })).toHaveCount(1);
  await shot('detail');
  await click('记录验收');
  await click('通过');
  await page.getByPlaceholder('填写验收证据或复查条件').fill('模拟验收凭证');
  await click('保存验收记录');
  await expect(page.getByText('已保存至验收记录')).toBeVisible();
  await click('返回列表');
  await tab('验收看板').click();
  await click('验收记录');
  await expect(page.getByText('模拟验收凭证')).toBeVisible();
  await click('返回列表');
  await tab('到期复查').click();
  await click('导出报表');
  await click('关闭 Issue');
  await click('取消');
  await click('派发给 Agent');
  await page.getByRole('button', { name: /本机 · 本机任务/ }).click({ timeout: 5000 });
  await click('确认发送给 Agent');
  await expect(detail.getByText('已发送给 Agent')).toBeVisible();
  expect(await page.evaluate(() => window.__dispatch)).toContain('/issues/42');
  await click('关闭 Issue');
  await click('确认关闭 Issue');
  await expect(page.getByText(/^已完成 · 生产验收 · 导出报表/)).toBeVisible();
  await click('清除筛选');
  await click('核对 #42 的导出结果');
  await click('完成飞书任务');
  await click('确认完成飞书任务');
  await expect(tab('到期复查')).toHaveAccessibleName('到期复查 0');
  await tab('全部').click();
  await click('筛选');
  await click('状态：暂缓与备选');
  await expect(page.getByText(/整理笔记/)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  expect(errors).toEqual([]);
  console.log('统一待办模拟验收通过');
} catch (e) {
  console.log(errors, (await page.locator('body').innerText()).slice(0, 700));
  throw e;
} finally {
  await page.close();
  await browser.close();
}
