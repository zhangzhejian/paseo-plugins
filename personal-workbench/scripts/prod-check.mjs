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
const pressed = (name) =>
  expect(page.getByRole('button', { name, exact: true })).toHaveAttribute('aria-pressed', 'true');
const launches = () => page.evaluate(() => window.__launches ?? []);
const opened = () => page.evaluate(() => window.__opened);
/** 指定下一次新建在哪一步失败；不传则成功。 */
const failAt = (step) => page.evaluate((s) => void (window.__launchFail = s), step);
const shot = async (name) => {
  if (process.env.WORKBENCH_ARTIFACTS)
    await page.screenshot({ path: process.env.WORKBENCH_ARTIFACTS + '/' + name + '.png' });
};
try {
  for (const w of [1400, 390]) {
    await page.setViewportSize({ width: w, height: w === 390 ? 840 : 940 });
    await page.goto(
      (process.env.WORKBENCH_PREVIEW_URL || 'http://127.0.0.1:5187') + '/?fleet&dispatch' + (w === 390 ? '&dark' : ''),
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
    await page.evaluate(() => {
      window.__opened = [];
      window.addEventListener('workbench:navigation', (e) => window.__opened.push(e.detail));
    });
    await click('派发执行验收 #142');
    await see('你批准它（只对这一次有效）');
    await see('合计不超过 5 美元');
    await see('仍然禁止：碰真实学员和他们看得到的内容、改正式课（草稿也不行）、付款');
    await see('生产验收 #142');
    await click('取消');
    // 默认在项目里新建工作区和会话；点确认之前不新建。
    await click('准备下一次发布');
    await see('做到决定单为止');
    await see('不批准生产操作');
    await see('本机 · botlearn-course · 从最新 main 新建工作区');
    await expect(page.getByRole('button', { name: '开发服务器', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: '测试服务器', exact: true })).toHaveCount(0);
    await pressed('botlearn-course-dev');
    await see('codex · demo-large · full-access · medium');
    await click('botlearn-course-claude');
    await see('claude · demo-claude · bypassPermissions');
    await shot('dispatch-' + w);
    expect(await launches()).toEqual([]);
    // 会话没有启动：工作区保留，重试接着同一次新建。
    await failAt('agent');
    await click('新建会话并派发');
    await see('正在新建工作区…');
    await see('工作区已建好，但会话没有启动：Agent 未登录');
    await click('打开工作区');
    expect(await opened()).toEqual([{ workspaceId: 'ws-new', serverId: 'local' }]);
    await shot('dispatch-retry-' + w);
    // 结果不确定：下一次重试换新的 key。
    await failAt('workspace');
    await click('准备下一次发布');
    await pressed('botlearn-course-claude');
    await click('新建会话并派发');
    await see('新建工作区没有完成：找不到基准分支');
    await failAt();
    await click('准备下一次发布');
    await click('botlearn-course-claude');
    await page.getByRole('button', { name: '新建会话并派发', exact: true }).dblclick();
    await see(/已派发/);
    const sent = await launches();
    expect(sent.length).toBe(3);
    expect(sent[1].idempotencyKey).toBe(sent[0].idempotencyKey);
    expect(sent[2].idempotencyKey).not.toBe(sent[1].idempotencyKey);
    expect(sent[2].agent.prompt).toContain('不是发布批准');
    expect(sent[2].agent.config.provider).toBe('claude/demo-claude');
    expect(sent[2].source).toEqual({
      kind: 'worktree',
      cwd: '/repo/botlearn-course',
      projectId: 'prj-botlearn-course',
      action: 'branch-off',
      refName: 'main',
    });
    expect(await opened()).toHaveLength(1);
    await click('打开会话');
    expect((await opened()).at(-1)).toEqual({ agentId: 'new-session', serverId: 'local' });
    await tab('发布记录').click();
    // 新会话列在发布记录里；再次准备时先提示已有的发布会话。
    await expect(tab('发布记录')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByText('发布会话', { exact: true })).toBeVisible();
    await see(/^生产发布准备 /);
    await click('准备下一次发布');
    await see('已有的发布会话');
    // 没有确认送达：不留在表单里，避免再派一次。
    await failAt('prompt');
    await click('新建会话并派发');
    await see('会话已新建，但没有确认任务是否送达');
    await expect(tab('发布记录')).toHaveAttribute('aria-selected', 'true');
    // 等待时离开此页，完成后不把人拉走。
    if (w > 390) {
      const before = (await opened()).length;
      await failAt();
      await click('准备下一次发布');
      await click('新建会话并派发');
      await click('统一待办页面');
      await page.waitForFunction(() => window.__launches.length === 5);
      await page.waitForTimeout(1200);
      expect((await opened()).length).toBe(before);
      await click('Prod 发布页面');
      await see(/已派发/);
    }
    // 也可以发到已有会话。
    await click('准备下一次发布');
    await page.getByRole('tab', { name: '已有会话', exact: true }).click();
    await click('选择会话');
    await see('确认发送给 Agent');
    expect(await page.evaluate(() => window.__dispatch)).toBeUndefined();
    await click('确认发送给 Agent');
    await see('已发送给 Agent');
    expect(await page.evaluate(() => window.__dispatch)).toContain('不是发布批准');
    // 在验收列表立即看到阶段，切换到统一待办后还能看到同一条任务。
    await page.goto((process.env.WORKBENCH_PREVIEW_URL || 'http://127.0.0.1:5187') + '/?fleet&dispatch');
    await click('Prod 发布页面');
    await tab('生产验收').click();
    await click('派发执行验收 #142');
    await click('新建会话并派发');
    await expect(tab('生产验收')).toHaveAttribute('aria-selected', 'true');
    await see('正在新建工作区…');
    await expect(page.getByRole('button', { name: '派发执行验收 #142' })).toBeDisabled();
    await click('统一待办页面');
    await tab('验收看板').click();
    const ticket = page.getByTestId('task-row').filter({ hasText: '草稿恢复' });
    await expect(ticket).toContainText('等待验收资源 · 已实测 1/3 · 2 项未实测');
    await tab('全部').click();
    await click('筛选');
    await click('状态：待验证');
    await expect(ticket).toContainText('等待验收资源 · 已实测 1/3 · 2 项未实测');
    await click('草稿恢复');
    await expect(page.getByRole('button',{name:'派发执行验收',exact:true})).toBeDisabled();
    await click('Prod 发布页面');
    await see('等待验收资源 · 已实测 1/3 · 2 项未实测');
    expect(await launches()).toHaveLength(1);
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
