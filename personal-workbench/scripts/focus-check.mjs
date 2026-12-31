import {chromium,expect} from '@playwright/test';
import {mkdir} from 'node:fs/promises';

if(!process.env.WORKBENCH_CDP)throw Error('请先登记独立的 browser-lease');
const browser=await chromium.connectOverCDP(process.env.WORKBENCH_CDP);
const page=await browser.contexts()[0].newPage();
const base=process.env.WORKBENCH_PREVIEW_URL||'http://127.0.0.1:5193';
const out=process.env.WORKBENCH_ARTIFACTS||'artifacts/focus';
await mkdir(out,{recursive:true});
const errors=[];
page.on('pageerror',e=>errors.push(e.message));
page.setDefaultTimeout(8000);
const button=name=>page.getByRole('button',{name,exact:true});
const fit=()=>expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(0);
const rows=page.getByTestId('home-task');
try{
 await page.setViewportSize({width:1440,height:950});
 await page.goto(base+'/?busy&home&dark');
 await expect(rows).toHaveCount(4);
 // 同样的四条旧复测和一条新的支付事故。只改预览里的模拟会话，不调用发送接口。
 await page.evaluate(()=>{
  const items=['复测导出功能用哪个测试账号？','能否在原预算内继续复测？','手机端复测用哪个测试账号？','可否重跑一次已授权的回归测试？','生产支付中断，是否批准回退？'];
  for(const [i,id] of [0,10,12,22,24,34].entries()){
   const summary=items[i]||'已核对';
   const patch={bucket:i<5?'decision':'review',updatedAt:new Date(Date.now()-(i<4?(15-i*3)*3600000:60000)).toISOString(),summary,title:summary,reply:summary,card:[],revision:'case-'+id};
   window.dispatchEvent(new CustomEvent('workbench:demo-update',{detail:{id:'busy-'+id,patch}}));
  }
 });
 await expect(rows.first()).toContainText('优先处理');
 await expect(rows.first()).toContainText('生产支付中断');
 await expect(page.getByTestId('cockpit-project').first()).toContainText('优先处理');
 await page.screenshot({path:out+'/priority.png'});
 await button('处理下一件').click();
 await expect(page.getByTestId('task-row').first()).toContainText('生产支付中断');
 await expect(page.getByTestId('task-row').filter({hasText:/测试账号|原预算|回归测试/})).toHaveCount(4);
 await expect(page.getByTestId('task-detail')).toContainText('生产支付中断');
 await page.goto(base+'/?home&cards');
 await expect(page.getByTestId('return-brief')).toContainText('待跟进');
 await page.getByTestId('brief-row').filter({hasText:'复查'}).first().click();
 await expect(page.getByTestId('handoff-card')).toContainText('请先回复核对');
 await expect(button('选择推荐方案')).toHaveCount(0);
 await page.goto(base+'/?fleet&desk&business&dark');
 const links=page.getByTestId('home-sources');
 await expect(links).toContainText('1 项到期或逾期');
 await expect(links).toContainText('1 项待验收');
 await expect(links).toContainText('今日 2 项需关注');
 await expect(button('在等你 0')).toBeVisible();
 await expect(page.getByText('暂无待处理事项',{exact:true})).toHaveCount(0);
 await page.screenshot({path:out+'/overview.png'});
 for(const name of ['统一待办','Prod 发布','每日检查']){
  await links.getByRole('button',{name:new RegExp('^'+name)}).click();
  await expect(button(name+'页面')).toHaveAttribute('aria-pressed','true');
  await button('指挥中心页面').click();
  await expect(links).toContainText('1 项到期或逾期');
 }
 await page.goto(base+'/?fleet&cards&desk');
 await expect(rows.first()).toContainText('方案时间需要重新核对');
 for(const width of [320,390,768,1024,1440]){
  await page.setViewportSize({width,height:844});
  await fit();
  if(width===390){
   expect((await button('处理下一件').boundingBox()).height).toBeGreaterThanOrEqual(44);
   await expect(links).toBeInViewport({ratio:1});
   await page.screenshot({path:out+'/phone.png'});
  }
 }
 expect(errors).toEqual([]);
 console.log('Focus checks passed: priority, retained requests, return brief, time-sensitive drafts, automatic source summaries, navigation and responsive layout');
}finally{await page.close();await browser.close();}
