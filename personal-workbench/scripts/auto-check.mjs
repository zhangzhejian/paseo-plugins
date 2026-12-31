import {chromium,expect} from '@playwright/test';
import {mkdir} from 'node:fs/promises';
if(!process.env.WORKBENCH_CDP)throw Error('先申请 browser-lease');
const browser=await chromium.connectOverCDP(process.env.WORKBENCH_CDP),page=await browser.contexts()[0].newPage(),errors=[];
page.setDefaultTimeout(8000);page.on('pageerror',e=>errors.push(e.message));
const base=process.env.WORKBENCH_PREVIEW_URL||'http://127.0.0.1:5193',out='artifacts/auto';await mkdir(out,{recursive:true});
const rows=()=>page.getByTestId('task-row'),tab=name=>page.getByRole('tab',{name,exact:true}),main=page.getByTestId('workbench-main');
try{
 for(const [name,query] of [['dark','&dark'],['light','']]){
  await page.setViewportSize({width:1440,height:900});await page.goto(`${base}/?auto&home${query}`);
  await expect(page.getByTestId('cockpit')).toBeVisible();await page.screenshot({path:`${out}/home-${name}.png`});
  await page.getByRole('button',{name:'工作收件箱页面',exact:true}).click();
  // 12 个原有的在等你，加上 Sentry 最近一次；评测和重复的那次不算。
  await tab('在等你 13').click();await expect(rows()).toHaveCount(13);await expect(main.getByText(/计划已到期/)).toHaveCount(0);
  await page.keyboard.press('6');await expect(tab('自动任务 5')).toHaveAttribute('aria-selected','true');await expect(rows()).toHaveCount(5);
  for(const group of ['生产任务体验评测','DevOps 日报','Sentry 跟进'])await expect(main.getByText(new RegExp(`^${group}`)).first()).toBeVisible();
  await page.screenshot({path:`${out}/auto-${name}.png`});
  await expect(tab('全部 42')).toBeVisible();
 }
 for(const width of [320,390,768]){await page.setViewportSize({width,height:900});await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(0);}
 await page.setViewportSize({width:390,height:900});await page.screenshot({path:`${out}/auto-390.png`});
 expect(errors).toEqual([]);console.log('auto-check: ok');
}finally{await page.close();await browser.close();}
