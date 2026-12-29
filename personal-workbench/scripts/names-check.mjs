import {chromium,expect} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
if(!process.env.WORKBENCH_CDP)throw new Error('需要本任务 browser-lease 的 WORKBENCH_CDP');
const browser=await chromium.connectOverCDP(process.env.WORKBENCH_CDP),page=await browser.contexts()[0].newPage();await mkdir('artifacts/names',{recursive:true});
try{
 await page.setViewportSize({width:1440,height:1000});await page.goto(process.env.WORKBENCH_PREVIEW_URL||'http://127.0.0.1:5187');
 await expect(page.getByText('交互预览 · 演示数据，与真实会话及验收记录隔离')).toBeVisible();
 await page.getByLabel('搜索会话',{exact:true}).fill('准备安装');
 await expect(page.getByTestId('task-row')).toHaveCount(1);await expect(page.getByTestId('task-row')).toContainText('个人工作台第一版');
 await page.screenshot({path:'artifacts/names/titles-desktop.png',fullPage:true});
 await page.getByTestId('task-row').click();await page.getByRole('button',{name:'会话信息',exact:true}).click();
 await expect(page.getByText(/会话名称：个人工作台第一版/)).toBeVisible();
 await expect(page.getByText(/本轮请求：开发个人工作台并准备安装 （承接前一个明确请求）/)).toBeVisible();
 await page.screenshot({path:'artifacts/names/titles-detail.png',fullPage:true});
 await page.setViewportSize({width:390,height:844});
 if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth))throw new Error('标题手机布局溢出');
 await page.screenshot({path:'artifacts/names/titles-mobile.png',fullPage:true});
 await writeFile('artifacts/names/names-ui.json',JSON.stringify({passed:true,checks:['稳定会话名称','确认语继承任务','任务名称搜索','390px 无横向溢出']},null,2));
 console.log('Names UI: 4 checks passed');
}finally{await page.close();await browser.close();}
