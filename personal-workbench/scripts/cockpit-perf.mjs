// Run the same production preview before and after, using a dedicated browser-lease.
// WORKBENCH_CDP=... WORKBENCH_PREVIEW_URL=http://127.0.0.1:5196 CPU=4 LABEL=before node scripts/cockpit-perf.mjs
// 指挥舱一屏放得下；测 scroll、bottom 时要把窗口调矮，例如 HEIGHT=340。
import {chromium} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const env=process.env;
if(!env.WORKBENCH_CDP)throw Error('先申请独立 browser-lease');
const browser=await chromium.connectOverCDP(env.WORKBENCH_CDP);
const large=env.LARGE==='1';
// 大样本仅使用独立临时上下文的预览缓存。
const context=large?await browser.newContext():browser.contexts()[0];
const page=await context.newPage();
const out=env.WORKBENCH_ARTIFACTS||'artifacts/performance',label=env.LABEL||'measure';
const url=new URL(large?'/?home&dark':'/?busy&home&dark',env.WORKBENCH_PREVIEW_URL||'http://127.0.0.1:5196').href;
const width=Number(env.WIDTH||1600),height=Number(env.HEIGHT||1100),dpr=Number(env.DPR||2);
const cpu=Number(env.CPU||1),ms=Number(env.MS||3000),runs=Number(env.RUNS||3);
try{
 await mkdir(out,{recursive:true});
 const cdp=await page.context().newCDPSession(page);
 await cdp.send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:dpr,mobile:false});
 await cdp.send('Performance.enable');
 const metrics=async()=>Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m=>[m.name,m.value]));
 if(large){
  const {tsImport}=await import('tsx/esm/api');
  const {busyFixture}=await tsImport('../preview/fixtures.ts',import.meta.url);
  const board=busyFixture();
  board.tasks=Array.from({length:5},(_,copy)=>board.tasks.map((t,i)=>{
   const host=board.hosts[i%3];
   return {...t,id:copy?t.id+'-'+copy:t.id,hostId:host.id,hostLabel:host.label,project:t.project+'-'+copy};
  })).flat();
  await page.addInitScript(data=>localStorage.setItem('workbench-context-preview',data),JSON.stringify(board));
 }
 await page.goto(url);
 await page.getByRole('button',{name:'暂停指挥舱动效',exact:true}).waitFor();
 await page.getByRole('tab',{name:large?'在等你 60':'在等你 12',exact:true}).waitFor();
 await page.waitForTimeout(2200);
 await cdp.send('Emulation.setCPUThrottlingRate',{rate:cpu});
 const results=[];
 const modes=(env.MODES||'idle,pointer,live').split(',');
 for(const mode of modes)assert.ok(['idle','pointer','scroll','live','bottom'].includes(mode),'Unknown mode: '+mode);
 for(let run=1;run<=runs;run++)for(const mode of modes){
  await page.getByTestId('cockpit').evaluate((root,mode)=>{
   let scroll=root.parentElement;
   while(scroll&&!['auto','scroll'].includes(getComputedStyle(scroll).overflowY))scroll=scroll.parentElement;
   scroll.scrollTop=mode==='bottom'?scroll.scrollHeight:0;
  },mode);
  await page.waitForTimeout(400);
  const trace=[];
  const collect=e=>trace.push(...e.value);
  cdp.on('Tracing.dataCollected',collect);
  await cdp.send('Tracing.start',{categories:'devtools.timeline',transferMode:'ReportEvents'});
  const before=await metrics();
  const frames=await page.evaluate(async({mode,ms})=>{
   const root=document.querySelector('[data-testid=cockpit]');
   let scroll=root.parentElement;
   while(scroll&&!['auto','scroll'].includes(getComputedStyle(scroll).overflowY))scroll=scroll.parentElement;
   const travel=scroll.scrollHeight-scroll.clientHeight;
   if(!travel&&['scroll','bottom'].includes(mode))throw Error('窗口太高，没有可滚动的范围，请调小 HEIGHT');
   const hero=root.querySelector('[data-testid=cockpit-hero]');
   const heroRunning=hero.getAnimations({subtree:true}).filter(a=>a.playState==='running').length;
   const hidden=hero.getBoundingClientRect().bottom<=scroll.getBoundingClientRect().top;
   if(mode==='bottom'&&!hidden)throw Error('Use a shorter viewport so the hero is fully offscreen');
   const gaps=[];
   let start,last,updates=0;
   await new Promise((resolve,reject)=>{
    function tick(t){
     if(!root.isConnected||document.hidden)return reject(Error('View hidden or replaced'));
     start??=t;
     if(last)gaps.push(t-last);
     last=t;
     const dt=t-start;
     if(dt>=ms)return resolve();
     if(mode==='pointer')root.dispatchEvent(new PointerEvent('pointermove',{clientX:innerWidth*(.5+.3*Math.sin(dt/300)),clientY:440+150*Math.cos(dt/300),bubbles:true}));
     if(mode==='scroll')scroll.scrollTop=travel*(1-Math.cos(2*Math.PI*dt/ms))/2;
     if(mode==='live'&&dt>=updates*100)window.dispatchEvent(new CustomEvent('workbench:demo-update',{detail:{id:'busy-28',patch:{summary:'Live update '+updates++}}}));
     requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
   });
   if(mode==='scroll')scroll.scrollTop=0;
   return {heroRunning,frames:gaps.length,fps:+(gaps.length*1000/(last-start)).toFixed(1),over25:gaps.filter(g=>g>25).length,max:+Math.max(...gaps).toFixed(1),updates};
  },{mode,ms});
  const after=await metrics();
  const done=new Promise(r=>cdp.once('Tracing.tracingComplete',r));
  await cdp.send('Tracing.end');await done;cdp.off('Tracing.dataCollected',collect);
  const delta=k=>+((after[k]-before[k])*1000).toFixed(2);
  const styleElements=trace.filter(e=>e.name==='UpdateLayoutTree').reduce((s,e)=>s+(e.args?.elementCount||0),0);
  const paints=trace.filter(e=>e.name==='Paint'&&e.ph==='X');
  results.push({mode,run,...frames,styleElements,paints:paints.length,paintMs:+(paints.reduce((sum,e)=>sum+e.dur,0)/1000).toFixed(2),taskMs:delta('TaskDuration'),styleMs:delta('RecalcStyleDuration'),layoutMs:delta('LayoutDuration')});
  console.log(JSON.stringify(results.at(-1)));
  if(mode==='live'){
   await page.getByRole('button',{name:'工作收件箱页面'}).click();await page.getByRole('tab',{name:/^全部/}).click();await page.getByRole('button',{name:`查看：Live update ${frames.updates-1}`,exact:true}).waitFor();
   await page.getByRole('button',{name:'指挥中心页面',exact:true}).click();await page.getByTestId('matrix-hero').waitFor();
  }
 }
 assert.ok(await page.getByTestId('matrix-hero').isVisible());
 await page.screenshot({path:out+'/'+label+'.png'});
 await writeFile(out+'/'+label+'.json',JSON.stringify({url,browser:browser.version(),width,height,dpr,cpu,ms,tasks:large?180:36,results},null,2));
}finally{await page.close();if(large)await context.close();await browser.close();}
