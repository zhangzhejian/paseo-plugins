import {chromium,expect} from '@playwright/test';
import {writeFile,mkdir} from 'node:fs/promises';
if(!process.env.WORKBENCH_CDP)throw new Error('先申请 browser-lease，再设置 WORKBENCH_CDP 为专属 websocket_url');
const browser=await chromium.connectOverCDP(process.env.WORKBENCH_CDP);
const context=browser.contexts()[0];const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
const output=process.env.WORKBENCH_ARTIFACTS||'artifacts/ui-refresh';await mkdir(output,{recursive:true});
const base=process.env.WORKBENCH_PREVIEW_URL||'http://127.0.0.1:5187';
const button=(name)=>page.getByRole('button',{name,exact:true});
try{
 // Queue home with demo handoff cards.
 await page.setViewportSize({width:1440,height:1000});await page.goto(`${base}/?cards&queue`);await page.evaluate(()=>localStorage.clear());await page.reload();
 await expect(page.getByRole('heading',{name:'在等你的事 · 5',exact:true})).toBeVisible();
 for(const group of ['等你决定 2','等你操作 1','卡住了 1','可以收尾归档 1'])await expect(page.getByText(group,{exact:true})).toBeVisible();
 await expect(page.getByText(/怎么上线这个修复？ → 推荐 A：今晚随常规发布一起上线/)).toBeVisible();
 await page.screenshot({path:`${output}/queue.png`,fullPage:true});
 // Detail shows the card instead of the rule extract.
 await button('查看：验证码倒计时修好了，本地 8 项测试通过；上线前要你定一件事').click();
 const card=page.getByTestId('handoff-card');await expect(card).toBeVisible();
 await expect(card.getByText('交接卡 · 待你决定',{exact:true})).toBeVisible();await expect(card.getByText('今晚随常规发布一起上线',{exact:true})).toBeVisible();await expect(card.getByText('推荐',{exact:true})).toHaveCount(1);await expect(card.getByText('不回复时',{exact:true})).toBeVisible();await expect(card.getByText('按 A 处理，今晚随常规发布上线',{exact:true})).toBeVisible();
 await expect(card.getByText('有证据 1 · 自述 1',{exact:true})).toBeVisible();
 await card.getByRole('button',{name:/展开挂起事项 1 项、术语 1 个/}).click();await expect(card.getByText(/条件：发布完成 · 复查：2026-12-10/)).toBeVisible();
 await page.screenshot({path:`${output}/card-detail.png`,fullPage:true});
 // 收尾归档 needs a second tap, sends the wrap-up request, then the archived session leaves the queue.
 await button('收尾归档：课程执行记录分析').click();await expect(page.getByText('确认收尾归档',{exact:true})).toBeVisible();await button('收尾归档：课程执行记录分析').click();await expect.poll(()=>page.evaluate(()=>window.__wrapups)).toEqual(['demo-5']);
 await expect(page.getByText('可以收尾归档 1',{exact:true})).toHaveCount(0);await expect(page.getByRole('heading',{name:'在等你的事 · 4',exact:true})).toBeVisible();
 // The list and the command deck stay one tab away.
 await page.getByRole('tab',{name:'列表视图',exact:true}).click();await expect(button('查看任务：个人工作台第一版')).toBeVisible();
 await button('待你决定 2').click();await expect(page.getByRole('button',{name:/查看任务：/})).toHaveCount(2);
 await page.getByRole('tab',{name:'指挥舱视图',exact:true}).click();await expect(page.getByTestId('cockpit')).toBeVisible();
 // Without cards, the rule extract still works and the removed review records are gone.
 await page.goto(base);await button('查看任务：登录验证码倒计时修复').click();await expect(page.getByText('Agent 的最新回复',{exact:true})).toBeVisible();
 await expect(button('我的备注与核查记录')).toHaveCount(0);await expect(button('确认本轮验收')).toHaveCount(0);await expect(button('个人安排')).toHaveCount(0);
 await button('查看完整回复').click();await button('会话信息').click();await expect(page.getByText('demo-2 · 演示回复 · seq 12–12',{exact:true})).toBeVisible();
 await page.evaluate(()=>window.dispatchEvent(new CustomEvent('workbench:demo-update',{detail:{id:'demo-2',patch:{revision:'live-1',summary:'实时验证：新的交付结果',reply:'【已完成】实时验证：新的交付结果'}}})));
 await expect(page.getByText('实时验证：新的交付结果',{exact:true}).last()).toBeVisible();
 // Layouts.
 await page.setViewportSize({width:390,height:844});await page.goto(`${base}/?cards&queue`);await expect(page.getByText('等你决定 2',{exact:true})).toBeVisible();
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),'手机视口横向溢出').toBeLessThanOrEqual(0);
 await page.screenshot({path:`${output}/mobile-queue.png`,fullPage:true});
 await button('查看：验证码倒计时修好了，本地 8 项测试通过；上线前要你定一件事').click();await expect(page.getByTestId('handoff-card')).toBeVisible();
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),'手机详情横向溢出').toBeLessThanOrEqual(0);
 await page.screenshot({path:`${output}/mobile-card.png`,fullPage:true});
 await page.setViewportSize({width:1440,height:1000});await page.goto(`${base}/?cards&queue&dark`);await page.screenshot({path:`${output}/dark-queue.png`,fullPage:true});
 for(const width of [320,768,1100]){await page.setViewportSize({width,height:900});await expect(page.getByLabel('搜索任务',{exact:true})).toBeVisible();await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),`${width}px 布局溢出`).toBeLessThanOrEqual(0);}
 await page.goto(base);await page.getByLabel('搜索任务',{exact:true}).fill('不存在的任务');await expect(page.getByText('没有匹配的任务',{exact:true})).toBeVisible();
 if(errors.length)throw new Error(errors.join('\n'));
 const checks=['队列分组与计数','队列行显示推荐项','详情显示交接卡','证据与自述区分','挂起事项和术语展开','收尾归档需二次确认、发出收尾请求后移出队列','列表与指挥舱可切换','无卡时规则摘录','验收与个人安排已删除','详情自动更新','390px 队列与卡片','深色队列','320/768/1100px 布局','搜索空态'];
 await writeFile(`${output}/ui-check.json`,JSON.stringify({checkedAt:new Date().toISOString(),passed:true,checks,pageErrors:errors},null,2));console.log(`UI checks passed: ${checks.length} checks`);
}finally{await page.close();await browser.close();}
