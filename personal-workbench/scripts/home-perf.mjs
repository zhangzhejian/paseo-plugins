// 首页指挥舱帧率对照：先申请 browser-lease，WORKBENCH_CDP=<websocket_url> node scripts/home-perf.mjs
// DIAG=1 时逐组临时关闭装饰，定位开销；默认只测当前版本。
import {chromium} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
if(!process.env.WORKBENCH_CDP)throw Error('先申请独立 browser-lease');
const browser=await chromium.connectOverCDP(process.env.WORKBENCH_CDP);
const ctx=browser.contexts()[0];for(const old of ctx.pages())await old.close();
const out=process.env.WORKBENCH_ARTIFACTS||'artifacts/performance-home';await mkdir(out,{recursive:true});
const page=await ctx.newPage(),cdp=await ctx.newCDPSession(page);
const W=Number(process.env.WIDTH||1600),H=Number(process.env.HEIGHT||1100),DPR=Number(process.env.DPR||2);
await cdp.send('Emulation.setDeviceMetricsOverride',{width:W,height:H,deviceScaleFactor:DPR,mobile:false});
await cdp.send('Performance.enable');
if(process.env.CPU)await cdp.send('Emulation.setCPUThrottlingRate',{rate:Number(process.env.CPU)});
const url=process.env.WORKBENCH_PREVIEW_URL||'http://127.0.0.1:5196/?busy&home';
const openStart=Date.now();await page.goto(url);await page.locator('#gallery-fusion').waitFor();const openMs=Date.now()-openStart;
const openBefore=Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m=>[m.name,m.value]));
const openFrames=await page.evaluate(()=>new Promise(resolve=>{let start=0,last=0;const gaps=[];function tick(t){if(!start)start=t;if(last)gaps.push(t-last);last=t;if(t-start<2000)requestAnimationFrame(tick);else resolve({fps:+(1000/(gaps.reduce((a,b)=>a+b,0)/gaps.length)).toFixed(1),over25:gaps.filter(x=>x>25).length,max:+Math.max(...gaps).toFixed(1)});}requestAnimationFrame(tick);}));
const openAfter=Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m=>[m.name,m.value]));
const opening={...openFrames,taskMs:+((openAfter.TaskDuration-openBefore.TaskDuration)*1000).toFixed(0)};console.log('opening',JSON.stringify(opening));
await page.waitForTimeout(2500);
const metric=async()=>Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m=>[m.name,m.value]));
const sample=ms=>page.evaluate(ms=>new Promise(resolve=>{let start=0,last=0;const gaps=[];function tick(t){if(!start)start=t;if(last)gaps.push(t-last);last=t;if(t-start<ms)requestAnimationFrame(tick);else{gaps.sort((a,b)=>a-b);resolve({fps:+(1000/(gaps.reduce((a,b)=>a+b,0)/gaps.length)).toFixed(1),over25:gaps.filter(x=>x>25).length,p95:+gaps[Math.floor(gaps.length*.95)].toFixed(1),max:+gaps.at(-1).toFixed(1)});}}requestAnimationFrame(tick);}),ms);
const off=s=>`${s}{animation:none!important}`;
const scenarios=process.env.BISECT?[['baseline',''],...['.ck-sub','.ck-link','[data-testid^="ck-callout"]::after','.ck-flow','.ck-ring-dash','[data-testid^="ck-cta"]','[data-testid="ck-row-0"]::before','.ck-pips i','.ck-ping::after','.ck-live','.ck-chev i','.ck-dot'].map(sel=>[sel,off(sel)])]:process.env.DIAG?[
 ['baseline',''],
 ['no-scanline-overlay','#gallery-fusion::after{display:none!important}'],
 ['no-aurora','.ck-aurora{display:none!important}'],
 ['no-core-svg-anim',off('.ck-core svg *')],
 ['no-sweep-gyro','.ck-sweep,.ck-gyro{display:none!important}'],
 ['no-starfield','.ck-stars{display:none!important}'],
 ['no-floor','.ck-floor{display:none!important}'],
 ['no-edges','.ck-edge{display:none!important}'],
 ['no-paint-anims',off('.ck-sub,.ck-link,[data-testid^="ck-callout"]::after,.ck-flow,.ck-ring-dash,[data-testid^="ck-cta"],[data-testid="ck-row-0"]::before,.ck-pips i,.ck-ping::after,.ck-live,.ck-chev i,.ck-dot')],
 ['no-ticker-shimmer',off('.ck-ticker>div,.ck-shimmer::after,.ck-rule::after,.ck-scanner::after,.ck-beam,[data-testid^="ck-cta"]::after')],
 ['all-anim-off','#gallery-fusion *,#gallery-fusion *::before,#gallery-fusion *::after{animation:none!important}.ck-stars{display:none!important}'],
]:[['current','']];
const results=[];
for(const [name,css] of scenarios){
 const style=await page.addStyleTag({content:css||'/* */'});await page.waitForTimeout(800);
 const before=await metric();
 const events=[];cdp.on('Tracing.dataCollected',e=>events.push(...e.value));
 await cdp.send('Tracing.start',{traceConfig:{includedCategories:['devtools.timeline','disabled-by-default-devtools.timeline','cc','gpu','viz','benchmark','toplevel']},transferMode:'ReportEvents'});
 const frames=await sample(Number(process.env.MS||5000));
 const done=new Promise(r=>cdp.once('Tracing.tracingComplete',r));await cdp.send('Tracing.end');await done;cdp.removeAllListeners('Tracing.dataCollected');
 const after=await metric();
 const sum=names=>+(events.filter(e=>e.ph==='X'&&names.includes(e.name)).reduce((a,e)=>a+(e.dur||0),0)/1000).toFixed(0);
 const trace={paintMs:sum(['Paint','PaintImage']),rasterMs:sum(['RasterTask','TileManager::RunTasks','RasterizerTaskImpl::RunOnWorkerThread']),gpuMs:sum(['GPUTask','GpuChannel::ExecuteDeferredRequest','CommandBufferStub::OnAsyncFlush']),compositeMs:sum(['LayerTreeHostImpl::PrepareToDraw','Display::DrawAndSwap','SkiaRenderer::SwapBuffers','DirectRenderer::DrawFrame']),layers:events.filter(e=>e.name==='Layerize').length};
 const d=k=>+((after[k]-before[k])*1000).toFixed(0);
 results.push({name,...frames,...trace,taskMs:d('TaskDuration'),scriptMs:d('ScriptDuration'),styleMs:d('RecalcStyleDuration'),layoutMs:d('LayoutDuration')});
 console.log(JSON.stringify(results.at(-1)));
 await style.evaluate(e=>e.remove());
}
await page.screenshot({path:`${out}/${process.env.LABEL||'home'}.png`});
await writeFile(`${out}/${process.env.LABEL||'home'}.json`,JSON.stringify({url,width:W,height:H,dpr:DPR,cpu:process.env.CPU||1,openMs,opening,results},null,1));
console.log('openMs',openMs);await page.close();await browser.close();
