import {chromium,expect} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
if(!process.env.WORKBENCH_CDP)throw Error('先申请 browser-lease');
const browser=await chromium.connectOverCDP(process.env.WORKBENCH_CDP),page=await browser.contexts()[0].newPage(),errors=[],checks=[];
page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(8000);
const base=process.env.WORKBENCH_PREVIEW_URL||'http://127.0.0.1:5193',out='artifacts/simple-detail';await mkdir(out,{recursive:true});const b=name=>page.getByRole('button',{name,exact:true});
const title='个人工作台：本地开发完成，等待确认是否安装。';
try{
 await page.setViewportSize({width:1440,height:1000});await page.goto(base);await expect(page.getByText('交互预览 · 演示数据，与真实会话及验收记录隔离')).toBeVisible();await page.evaluate(()=>localStorage.removeItem('workbench-context-preview'));await page.reload();
 await b('查看：'+title).click();await expect(page.getByRole('heading',{name:title,exact:true})).toBeVisible();await expect(page.getByText(/^这是演示内容/)).toBeVisible();await expect(page.getByText('需要你做什么',{exact:true})).toBeVisible();await expect(b('选择推荐方案')).toBeVisible();await expect(b('打开会话')).toBeVisible();await expect(page.getByLabel('决定回复内容')).toHaveCount(0);checks.push('默认只展示结论、依据和下一步，回复区收起');
 await page.screenshot({path:`${out}/desktop.png`,fullPage:true});
 await b('查看完整回复').click();await expect(page.getByText(/【需要你决定】个人工作台：/)).toBeVisible();await b('收起完整回复').click();await expect(page.getByText(/【需要你决定】个人工作台：/)).toHaveCount(0);await b('会话信息').click();await expect(page.getByText('codex · demo-0',{exact:false})).toBeVisible();await b('收起会话信息').click();checks.push('原文与来源可访问，用后可收起');
 let dialog='';page.once('dialog',async d=>{dialog=d.message();await d.dismiss();});await b('打开会话').click();await expect.poll(()=>dialog).toContain('demo-0');checks.push('打开会话跳转正确');
 for(const width of [390,320]){await page.setViewportSize({width,height:1000});await expect(b('打开会话')).toBeVisible();await expect(b('关闭详情')).toBeVisible();await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),`${width}px 横向溢出`).toBeLessThanOrEqual(0);await page.screenshot({path:`${out}/mobile-${width}.png`,fullPage:true});}checks.push('手机详情无横向溢出');
 await page.setViewportSize({width:820,height:1000});await page.goto(`${base}/?dark`);await page.getByRole('button',{name:/^查看：登录验证码倒计时/}).click();await expect(b('打开会话')).toBeVisible();await expect(b('修复说明')).toBeVisible();await page.screenshot({path:`${out}/dark.png`,fullPage:true});checks.push('产物链接与深色布局');
 if(errors.length)throw Error(errors.join('\n'));await writeFile(`${out}/checks.json`,JSON.stringify({passed:true,checks,pageErrors:errors},null,2));console.log(`${checks.length} simplified detail checks passed`);
}finally{await page.close();await browser.close();}
