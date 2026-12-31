// 闪动检查：数据刷新、暂停与恢复、换序、改变窗口宽度时，清单和指挥舱都不能变透明、重播入场动画或重画点阵；切换分页和页面时第一帧就要到位。
import {chromium} from '@playwright/test';
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
if(!process.env.WORKBENCH_CDP)throw Error('先申请独立 browser-lease');
const browser=await chromium.connectOverCDP(process.env.WORKBENCH_CDP);
const out=process.env.WORKBENCH_ARTIFACTS||'artifacts/flash-fix';await mkdir(out,{recursive:true});
const base=process.env.WORKBENCH_PREVIEW_URL||'http://127.0.0.1:5196',viewport={width:2140,height:1400},result={};
const update=(page,id,patch)=>page.evaluate(detail=>window.dispatchEvent(new CustomEvent('workbench:demo-update',{detail})),{id,patch});

// 从变化之前开始逐帧取样，避免等到可见后才检查，漏掉第一帧的透明内容。
async function watch(page,name,change,{allow=[],wait=700}={}){
 const monitor=await page.evaluateHandle(()=>{
  const root=document.getElementById('wb-board'),sample={frames:0,starts:[],hidden:null,redraws:0};
  const onStart=e=>sample.starts.push(e.target.dataset?.testid||e.target.className||e.animationName);
  root.addEventListener('animationstart',onStart);
  const size=Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype,'width');
  Object.defineProperty(HTMLCanvasElement.prototype,'width',{...size,set(v){sample.redraws++;size.set.call(this,v);}});
  let frame;
  (function tick(){
   sample.frames++;
   const nodes=root.querySelectorAll('[data-testid="cockpit"],[data-testid="cockpit-hero"],[data-testid="cockpit-projects"],[data-testid="task-row"],[data-testid="matrix-hero"]');
   if(!nodes.length)sample.hidden??='没有内容';
   for(const node of nodes){const style=getComputedStyle(node);if(!node.getClientRects().length||style.visibility!=='visible'||Number(style.opacity)<1)sample.hidden??=node.dataset.testid;}
   frame=requestAnimationFrame(tick);
  })();
  return ()=>{cancelAnimationFrame(frame);root.removeEventListener('animationstart',onStart);Object.defineProperty(HTMLCanvasElement.prototype,'width',size);return sample;};
 });
 await change();await page.waitForTimeout(wait);
 const sample=await monitor.evaluate(stop=>stop());await monitor.dispose();
 assert.ok(sample.frames>10,name+'：没有采到变化后的帧');
 assert.equal(sample.hidden,null,name+'：内容不可隐藏或淡入');
 assert.deepEqual(sample.starts.filter(s=>!allow.includes(s)),[],name+'：不应重播动画');
 return sample;
}
const pixels=page=>page.getByTestId('matrix-hero').evaluate(async box=>{await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));return [...box.querySelectorAll('canvas')].map(c=>c.toDataURL());});

async function cockpit(){
 const page=await browser.contexts()[0].newPage();
 try{
  await page.setViewportSize(viewport);await page.goto(new URL('/?busy&home&dark',base).href);await page.emulateMedia({reducedMotion:'no-preference'});
  await page.getByRole('button',{name:'暂停指挥舱动效',exact:true}).waitFor();await page.waitForTimeout(900);
  // 只改结论文字的 60 次连续刷新：点阵不重画、动画不重播。
  result.refresh=await watch(page,'连续刷新',async()=>{for(let i=0;i<60;i++){await update(page,'busy-28',{summary:'Live update '+i});await page.waitForTimeout(50);}});
  assert.equal(result.refresh.redraws,0,'文字变化不应重画点阵');
  // 循环首尾必须连续：呼吸亮度相同，扫光在两端都处于画面之外。
  const seams=await page.getByTestId('matrix-hero').evaluate(box=>{
   const at=(el,when,read)=>{const a=el.getAnimations()[0],t=a.effect.getTiming();a.pause();a.currentTime=when==='end'?Number(t.duration)-1:1;const value=read();a.play();return value;};
   const live=box.querySelector('.live'),scan=box.querySelector('.scan'),frame=box.getBoundingClientRect(),outside=()=>{const r=scan.getBoundingClientRect();return r.right<=frame.left+4||r.left>=frame.right-4;};
   return {breathe:[at(live,'end',()=>Number(getComputedStyle(live).opacity)),at(live,'start',()=>Number(getComputedStyle(live).opacity))],scan:[at(scan,'end',outside),at(scan,'start',outside)]};
  });
  assert.ok(Math.abs(seams.breathe[0]-seams.breathe[1])<.02,'呼吸循环首尾亮度应连续');assert.deepEqual(seams.scan,[true,true],'扫光应在画面外开始和结束');result.seams=seams;
  const loops=['matrix-live','matrix-scan','wb-hero-hold','running-spinner'];// 循环动效重新开始是预期的，其余都不行
  result.resume=await watch(page,'暂停再开启',async()=>{await page.getByRole('button',{name:'暂停指挥舱动效',exact:true}).click();await page.getByRole('button',{name:'开启指挥舱动效',exact:true}).click();},{allow:loops});
  result.reduce=await watch(page,'系统减少动态效果开关切换',async()=>{await page.emulateMedia({reducedMotion:'reduce'});await page.waitForTimeout(150);await page.emulateMedia({reducedMotion:'no-preference'});},{allow:loops});
  result.reorder=await watch(page,'任务插到第一条并加入新项目',async()=>{await update(page,'busy-2',{bucket:'decision',status:'idle',title:'Newest decision',updatedAt:new Date(0).toISOString(),project:'/Projects/flash-check'});await page.getByRole('button',{name:'项目：flash-check',exact:true}).waitFor();},{allow:[...loops,'change-flash','count-motion']});
  // 缩小再放大窗口：不重建指挥舱，点阵回到完全相同的画面。
  const deck=await page.getByTestId('cockpit').elementHandle(),original=await pixels(page);
  for(const width of [1280,960]){
   await page.setViewportSize({...viewport,width});assert.notDeepEqual(await pixels(page),original,'必须实际改变点阵宽度');
   assert.ok(await deck.evaluate(el=>el.isConnected),'缩到窄屏不应重建指挥舱');
   await page.setViewportSize(viewport);await page.waitForTimeout(120);assert.deepEqual(await pixels(page),original,'恢复宽度后点阵应与原来一致');
  }
  await page.screenshot({path:`${out}/after.png`});
  await page.getByRole('button',{name:'工作收件箱页面'}).click();await page.getByRole('tab',{name:/^全部/}).click();await page.getByRole('button',{name:'查看：Live update 59',exact:true}).waitFor();
 }finally{await page.close();}
}
async function queue(){
 const page=await browser.contexts()[0].newPage();
 try{
  await page.setViewportSize({width:1440,height:1000});await page.goto(new URL('/?queue&cards&busy&dark',base).href);await page.emulateMedia({reducedMotion:'no-preference'});
  await page.getByTestId('task-row').first().waitFor();await page.getByTestId('task-detail').waitFor();await page.waitForTimeout(900);
  const detail=await page.getByTestId('task-detail').elementHandle();
  result.queue=await watch(page,'清单连续刷新',async()=>{for(let i=0;i<40;i++){await update(page,'busy-28',{summary:'Queue update '+i});await page.waitForTimeout(50);}});
  await page.getByText('Queue update 39').first().waitFor();assert.ok(await detail.evaluate(el=>el.isConnected),'刷新别的任务不应重建右侧详情');
 }finally{await page.close();}
}
// 切换当帧的变化是预期的，之后的帧不能再挪动已经画出来的内容。
async function switching(){
 const page=await browser.contexts()[0].newPage();
 try{
  await page.addInitScript(()=>{window.__moved=[];new PerformanceObserver(list=>{for(const e of list.getEntries())for(const {node} of e.sources){const el=node?.nodeType===1?node:node?.parentElement;window.__moved.push({at:e.startTime,name:el?.dataset.testid||el?.id||el?.textContent.slice(0,20)||'?'});}}).observe({type:'layout-shift'});});
  result.switches=0;
  for(const width of [1440,1180,900,390]){
   await page.setViewportSize({width,height:1000});
   for(const [query,opening,names] of [['/?busy&home&dark',[],['工作收件箱','在等你','指挥中心','工作收件箱','全部','指挥中心']],['/?fleet&dark',['统一待办','Prod 发布','每日检查'],['工作收件箱','统一待办','Prod 发布','每日检查','工作收件箱','在等你','统一待办','工作收件箱']]]){
    const target=name=>['指挥中心','工作收件箱','统一待办','Prod 发布','每日检查'].includes(name)?page.getByRole('button',{name:name+'页面'}):page.getByRole('tab',{name:new RegExp(`^${name}( \\d+)?$`)});
    await page.goto(new URL(query,base).href);await target(names[0]).waitFor();await page.waitForTimeout(500);
    // 第一次打开时数据陆续到达，内容本来就会变，只要求宽屏在首帧就把工具栏排成一行。
    for(const name of opening){
     const gap=await target(name).evaluate(async button=>{button.click();await new Promise(r=>requestAnimationFrame(r));const [tab,input]=['[role="tab"]','input'].map(s=>document.querySelector('#wb-desk '+s)?.getBoundingClientRect().top);return Math.abs(tab-input);});
     if(name==='统一待办'&&width>=900)assert.ok(gap<12,`${width}px 宽，统一待办首帧应直接是宽屏布局`);
     await page.waitForTimeout(400);
    }
    for(const name of names){
     const late=await target(name).evaluate(async button=>{
      button.click();const second=await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
      await new Promise(r=>setTimeout(r,300));return window.__moved.filter(m=>m.at>=second).map(m=>m.name);
     });
     assert.deepEqual(late,[],`${width}px 宽，切到${name}后内容又挪了位置`);result.switches++;
    }
   }
  }
 }finally{await page.close();}
}
try{
 await Promise.all([cockpit(),queue()]);
 await switching();// 单独跑：同时开第三个标签页时，浏览器会停掉后台页的逐帧回调。
 await writeFile(`${out}/stability.json`,JSON.stringify({passed:true,...result},null,2));
 console.log(`Flash checks passed（${result.switches} 次切换无跳动）`,JSON.stringify(Object.fromEntries(Object.entries(result).filter(([,v])=>v.frames).map(([k,v])=>[k,{frames:v.frames,redraws:v.redraws}]))));
}finally{await browser.close();}
