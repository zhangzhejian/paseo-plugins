import {chromium,expect} from '@playwright/test';
import {writeFile,mkdir} from 'node:fs/promises';
if(!process.env.WORKBENCH_CDP)throw new Error('先申请 browser-lease，再设置 WORKBENCH_CDP 为专属 websocket_url');
const browser=await chromium.connectOverCDP(process.env.WORKBENCH_CDP);
const context=browser.contexts()[0];const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(8000);
const output=process.env.WORKBENCH_ARTIFACTS||'artifacts/ui-refresh';await mkdir(output,{recursive:true});
const base=process.env.WORKBENCH_PREVIEW_URL||'http://127.0.0.1:5187';
const button=(name)=>page.getByRole('button',{name,exact:true}),tab=(name)=>page.getByRole('tab',{name,exact:true}),rows=()=>page.getByTestId('task-row'),detail=page.getByTestId('task-detail');
const fits=(name)=>expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),name).toBeLessThanOrEqual(0);
const decision='查看：验证码倒计时修好了，本地 8 项测试通过；上线前要你定一件事';
try{
 // 「在等你」：演示交接卡，按要用户做的事分组。
 await page.setViewportSize({width:1440,height:1000});await page.goto(`${base}/?cards&queue`);await page.evaluate(()=>localStorage.clear());await page.reload();
 await expect(tab('在等你 4')).toHaveAttribute('aria-selected','true');await expect(rows()).toHaveCount(4);
 for(const group of ['待你决定 2','待你操作 1','未完成 1'])await expect(page.getByText(group,{exact:true})).toBeVisible();
 await expect(rows().first()).toContainText('怎么上线这个修复？ · 时间需重新核对');
 await page.screenshot({path:`${output}/queue.png`,fullPage:true});
 // 宽屏直接打开第一条；有交接卡时显示卡，状态只写一次。
 await expect(button(decision)).toHaveAttribute('aria-pressed','true');
 const card=page.getByTestId('handoff-card');await expect(card).toBeVisible();
 await expect(detail.getByText('待你决定',{exact:true})).toHaveCount(1);await expect(card.getByText('今晚随常规发布一起上线',{exact:true})).toBeVisible();await expect(card.getByText('推荐',{exact:true})).toHaveCount(1);await expect(card.getByText('不回复时',{exact:true})).toBeVisible();await expect(card.getByText('按 A 处理，今晚随常规发布上线',{exact:true})).toBeVisible();
 await expect(card.getByText('有证据 1 · 自述 1',{exact:true})).toBeVisible();
 await expect(card).toContainText('请先回复核对当前时间和条件');await expect(button('选择推荐方案')).toHaveCount(0);
 await button('展开挂起事项 1 项、术语 1 个').click();await expect(card.getByText(/条件：发布完成 · 复查：2026-12-10/)).toBeVisible();
 await page.screenshot({path:`${output}/card-detail.png`,fullPage:true});
 // 「已交付」整批收尾归档：先说明会发生什么，再点一次才发出；归档后移出清单。
 await tab('已交付 1').click();await expect(rows()).toHaveCount(1);const bar=page.getByTestId('release-bar');await expect(bar).toContainText('看过结果就可以放下。');
 await button('收尾归档 1 个').click();await expect(bar).toContainText('先给会话发一条收尾消息');await button('取消').click();expect(await page.evaluate(()=>window.__wrapups)).toBeUndefined();
 await button('收尾归档 1 个').click();await button('确认收尾归档 1 个').click();await expect.poll(()=>page.evaluate(()=>window.__wrapups)).toEqual(['demo-5']);
 await expect(tab('已交付 0')).toBeVisible();await expect(page.getByText('这里暂时没有会话',{exact:true})).toBeVisible();await expect(bar).toHaveCount(0);
 // 其余分页。
 await tab('全部 5').click();await expect(rows()).toHaveCount(5);await expect(rows().filter({hasText:'进行中 ·'})).toHaveCount(1);
 await tab('在等你 4').click();await expect(rows()).toHaveCount(4);
 await button('指挥中心页面').click();await expect(page.getByTestId('cockpit')).toBeVisible();
 // 没有交接卡时，直接显示回复里的结论、原文和来源。
 await page.goto(base);await button('查看：登录验证码倒计时：本地修复完成，8 项测试通过；尚未上线。').click();await expect(page.getByRole('heading',{name:'登录验证码倒计时：本地修复完成，8 项测试通过；尚未上线。',exact:true})).toBeVisible();
 await button('查看完整回复').click();await button('会话信息').click();await expect(page.getByText(/demo-2 · 演示回复 · seq 12–12/)).toBeVisible();
 await page.evaluate(()=>window.dispatchEvent(new CustomEvent('workbench:demo-update',{detail:{id:'demo-2',patch:{revision:'live-1',summary:'实时验证：新的交付结果',reply:'【已完成】实时验证：新的交付结果'}}})));
 await expect(page.getByRole('heading',{name:'实时验证：新的交付结果',exact:true})).toBeVisible();
 // 布局。
 await page.setViewportSize({width:390,height:844});await page.goto(`${base}/?cards&queue`);await expect(page.getByText('待你决定 2',{exact:true})).toBeVisible();await expect(detail).toHaveCount(0);await fits('手机视口横向溢出');
 await page.screenshot({path:`${output}/mobile-queue.png`,fullPage:true});
 await button(decision).click();await expect(card).toBeVisible();await fits('手机详情横向溢出');
 await page.screenshot({path:`${output}/mobile-card.png`,fullPage:true});
 await page.setViewportSize({width:1440,height:1000});await page.goto(`${base}/?cards&queue&dark`);await expect(card).toBeVisible();await page.screenshot({path:`${output}/dark-queue.png`,fullPage:true});
 for(const width of [320,768,1100]){await page.setViewportSize({width,height:900});await expect(page.getByLabel('搜索会话',{exact:true})).toBeVisible();await fits(`${width}px 布局溢出`);}
 await page.goto(base);await page.getByLabel('搜索会话',{exact:true}).fill('不存在的任务');await expect(page.getByText('没有匹配的会话',{exact:true})).toBeVisible();
 if(errors.length)throw new Error(errors.join('\n'));
 // 收尾时又冒出要用户做的事：会话回到「在等你」，行里写那件事，不再写“已发收尾消息”。
 await page.setViewportSize({width:1440,height:1000});await page.goto(`${base}/?queue`);await page.evaluate(()=>localStorage.clear());await page.reload();await page.evaluate(()=>{window.__keepWrapped=true;});
 await tab('已交付 1').click();await button('收尾归档 1 个').click();await button('确认收尾归档 1 个').click();
 await expect(rows().first()).toContainText('已发收尾消息，收尾完成后自动归档');await expect(page.getByTestId('release-bar')).toHaveCount(0);
 await page.evaluate(()=>window.dispatchEvent(new CustomEvent('workbench:demo-update',{detail:{id:'demo-2',patch:{revision:'wrapped',bucket:'action',summary:'旧分支还没删',card:['推荐先确认旧分支没有别人在用']}}})));
 await tab('在等你 4').click();const back=button('查看：旧分支还没删');await expect(back).toContainText('推荐先确认旧分支没有别人在用');await expect(back).not.toContainText('已发收尾消息');
 const checks=['在等你的分组与计数','跨日相对时间提示核对','宽屏直接打开第一条','详情显示交接卡，状态只写一次','证据与自述区分','挂起事项和术语展开','整批收尾归档先说明、可取消、确认后移出清单','收尾后又有事要处理时显示那件事','分页切换','无卡时显示结论、原文和来源','详情自动更新','390px 清单与卡片','深色','320/768/1100px 布局','搜索空态'];
 await writeFile(`${output}/ui-check.json`,JSON.stringify({checkedAt:new Date().toISOString(),passed:true,checks,pageErrors:errors},null,2));console.log(`UI checks passed: ${checks.length} checks`);
}finally{await page.close();await browser.close();}
