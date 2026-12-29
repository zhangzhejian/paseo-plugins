import {chromium,expect} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
if(!process.env.WORKBENCH_CDP)throw Error('需要 browser-lease');
const browser=await chromium.connectOverCDP(process.env.WORKBENCH_CDP),page=await browser.contexts()[0].newPage(),errors=[],checks=[];
page.on('pageerror',e=>errors.push(e.message));
const base=process.env.WORKBENCH_PREVIEW_URL||'http://127.0.0.1:5193',output='artifacts/flexible-views';await mkdir(output,{recursive:true});
const button=name=>page.getByRole('button',{name,exact:true}),cards=()=>page.getByRole('button',{name:/^查看任务：/});
try{
 await page.setViewportSize({width:1440,height:1000});await page.goto(base);await expect(page.getByText('交互预览 · 演示数据，与真实会话及验收记录隔离')).toBeVisible();await page.evaluate(()=>{localStorage.removeItem('workbench-context-preview');localStorage.removeItem('workbench-views-preview');});await page.reload();
 await expect(cards()).toHaveCount(6);await expect(page.getByText('1 / 6',{exact:true})).toBeVisible();await button('下一条').click();await expect(page.getByText('2 / 6',{exact:true})).toBeVisible();checks.push('宽屏自动打开首条详情，可逐条处理');
 // J / K 移动时，选中的行必须留在可见范围内；输入文字时不响应。
 await page.setViewportSize({width:1440,height:420});await page.goto(`${base}/?busy`);await expect(cards()).toHaveCount(33);await expect(page.getByText('1 / 33',{exact:true})).toBeVisible();
 for(let i=2;i<=14;i++){await page.keyboard.press('j');await expect(page.getByText(`${i} / 33`,{exact:true})).toBeVisible();}
 await expect(cards().nth(13)).toHaveAttribute('aria-pressed','true');await expect(cards().nth(13)).toBeInViewport({ratio:1});await expect(cards().first()).not.toBeInViewport();
 for(let i=13;i>=1;i--){await page.keyboard.press('k');await expect(page.getByText(`${i} / 33`,{exact:true})).toBeVisible();}
 await expect(cards().first()).toBeInViewport({ratio:1});
 await page.keyboard.press('/');await page.keyboard.type('jk');await expect(page.getByLabel('搜索任务',{exact:true})).toHaveValue('jk');await page.keyboard.press('Escape');await expect(page.getByLabel('搜索任务',{exact:true})).toHaveValue('');
 await page.keyboard.press('2');await expect(page.getByTestId('cockpit')).toBeVisible();await page.keyboard.press('3');await expect(cards()).toHaveCount(33);checks.push('键盘 J/K 逐条移动且当前行可见，/ 搜索，1/2/3 切换视图');
 await page.setViewportSize({width:1440,height:1000});await page.goto(base);await expect(cards()).toHaveCount(6);
 await expect(button('现在需要我')).toHaveCount(0);await button('待你决定 1').click();await expect(cards()).toHaveCount(1);checks.push('状态导航替代重复的待介入视图');
 await button('重置全部筛选').click();await button('组合筛选').click();await button('标签：课程').click();await expect(cards()).toHaveCount(3);await button('全部状态 3').click();await expect(cards()).toHaveCount(3);await expect(button('待你决定 0')).toBeVisible();checks.push('标签与状态计数一致');
 await button('按状态分组').click();await button('最早更新优先').click();await expect(cards()).toHaveCount(3);await expect(page.getByLabel('视图名称',{exact:true})).toHaveCount(0);checks.push('分组排序不改变范围；保存视图入口已删除');
 await button('重置全部筛选').click();await button('收起组合筛选').click();await button('查看任务：登录验证码倒计时修复').click();await expect(button('个人安排')).toHaveCount(0);await expect(button('本次专注')).toHaveCount(0);await expect(button('稍后处理')).toHaveCount(0);checks.push('个人安排、本次专注、稍后处理已删除');
 await page.screenshot({path:`${output}/desktop.png`,fullPage:true});
 for(const width of [320,390,768,1100]){await page.setViewportSize({width,height:900});if(width===320)await button('关闭详情').click();await expect(page.getByLabel('搜索任务',{exact:true})).toBeVisible();await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),`${width}px 横向溢出`).toBeLessThanOrEqual(0);if(width===390)await page.screenshot({path:`${output}/mobile.png`,fullPage:true});}checks.push('320/390/768/1100px 布局');
 await page.setViewportSize({width:1440,height:1000});await page.goto(`${base}/?dark`);await page.screenshot({path:`${output}/dark.png`,fullPage:true});checks.push('深色布局');
 if(errors.length)throw Error(errors.join('\n'));await writeFile(`${output}/checks.json`,JSON.stringify({passed:true,checkedAt:new Date().toISOString(),checks,pageErrors:errors},null,2));console.log(`${checks.length} flexible view checks passed`);
}finally{await page.close();await browser.close();}
