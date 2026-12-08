import {chromium} from '@playwright/test';
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
if(!process.env.WORKBENCH_CDP)throw Error('先申请独立 browser-lease');
const browser=await chromium.connectOverCDP(process.env.WORKBENCH_CDP);
const out=process.env.WORKBENCH_ARTIFACTS||'artifacts/flash-fix';await mkdir(out,{recursive:true});
const page=await browser.contexts()[0].newPage();
try{
 await page.setViewportSize({width:2140,height:1400});
 await page.goto('http://127.0.0.1:5196/?busy&dark');
 await page.getByRole('tab',{name:'指挥舱视图',exact:true}).click();
 await page.waitForTimeout(2000);
 const result=await page.evaluate(async()=>{
  const root=document.getElementById('gallery-fusion');let starts=[],min=1;
  const handler=e=>{if(['ck-rise','ck-core-in','ck-boot'].includes(e.animationName))starts.push(e.animationName)};
  root.addEventListener('animationstart',handler);
  for(let i=0;i<60;i++){
   window.dispatchEvent(new CustomEvent('workbench:demo-update',{detail:{id:'busy-0',patch:{title:'Live update '+i}}}));
   await new Promise(r=>setTimeout(r,100));
   for(const e of root.querySelectorAll('[data-testid="ck-panel"]'))min=Math.min(min,Number(getComputedStyle(e).opacity));
  }
  root.removeEventListener('animationstart',handler);
  const seams=['.ck-blip','.ck-sonar','.ck-attn'].map(selector=>{
   const e=root.querySelector(selector),a=e.getAnimations()[0],timing=a.effect.getTiming(),snap=()=>({opacity:Number(getComputedStyle(e).opacity),fill:getComputedStyle(e).fill,transform:getComputedStyle(e).transform});
   a.pause();a.currentTime=Number(timing.delay)+Number(timing.duration)-1;const end=snap();
   a.currentTime=Number(timing.delay)+Number(timing.duration)+1;const start=snap();a.play();return {selector,end,start};
  });
  return {starts,min,seams,updated:root.textContent.includes('Live update 59'),titleOverlay:getComputedStyle(root.querySelector('.ck-title'),'::before').content};
 });
 assert.equal(result.updated,true,'必须实际更新可见任务');
 assert.deepEqual(result.starts,[],'数据刷新不应重播入场动画');assert.equal(result.min,1,'卡片应保持可见');
 assert.equal(result.titleOverlay,'none','标题不再叠加故障闪烁');
 for(const seam of result.seams){assert.ok(Math.abs(seam.end.opacity-seam.start.opacity)<.02,'动画循环边界亮度应连续');assert.equal(seam.start.fill,seam.end.fill,'循环边界不应突然变白');}
 await page.screenshot({path:`${out}/after.png`});
 await writeFile(`${out}/stability.json`,JSON.stringify({passed:true,...result},null,2));console.log(JSON.stringify(result,null,2));
}finally{await page.close();await browser.close();}
