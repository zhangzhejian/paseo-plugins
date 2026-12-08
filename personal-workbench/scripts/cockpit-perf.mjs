import {chromium} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
if(!process.env.WORKBENCH_CDP)throw Error('先申请独立 browser-lease');
const browser=await chromium.connectOverCDP(process.env.WORKBENCH_CDP);
for(const old of browser.contexts()[0].pages())await old.close();
const out=process.env.WORKBENCH_ARTIFACTS||'artifacts/performance';await mkdir(out,{recursive:true});
const page=await browser.contexts()[0].newPage();
await page.setViewportSize({width:Number(process.env.WIDTH||1440),height:Number(process.env.HEIGHT||1100)});
await page.goto(process.env.WORKBENCH_PREVIEW_URL||'http://127.0.0.1:5196/?busy');
await page.getByRole('tab',{name:'首页视图',exact:true}).click();
await page.getByRole('button',{name:'设计预览需要你处理 12',exact:true}).waitFor();
const cdp=await page.context().newCDPSession(page);await cdp.send('Performance.enable');
if(process.env.CPU)await cdp.send('Emulation.setCPUThrottlingRate',{rate:Number(process.env.CPU)});
await page.evaluate(v=>window.__perfPointer=v,!!process.env.POINTER);
const results=[];
const scenarios=process.env.DIAG?[
 ['baseline',''],['no-border','.ck-edge i,[data-testid="ck-hero"]::before,[data-testid="ck-panel"]::before,[data-testid^="ck-callout"]::before{animation:none!important}'],['no-svg','.ck-core svg *{animation:none!important}'],['scoped-pointer','@property --mx{syntax:"<length-percentage>";inherits:false;initial-value:72%}@property --my{syntax:"<length-percentage>";inherits:false;initial-value:160px}#gallery-fusion::before{--mx:inherit;--my:inherit}']
]:[['normal','']];
for(const [name,css] of scenarios){
 const style=await page.addStyleTag({content:css||"/* baseline */"});await page.waitForTimeout(2000);
 for(let run=0;run<(process.env.DIAG?1:3);run++){
 const before=Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m=>[m.name,m.value]));
 const frames=await page.evaluate(()=>new Promise(resolve=>{let start=0,last=0,gaps=[];function tick(t){if(window.__perfPointer){const root=document.getElementById('gallery-fusion');root.dispatchEvent(new PointerEvent('pointermove',{clientX:720+300*Math.sin(t/800),clientY:400+150*Math.cos(t/800),bubbles:true}));}if(!start)start=t;if(last)gaps.push(t-last);last=t;if(t-start<6000)requestAnimationFrame(tick);else resolve({frames:gaps.length,over25:gaps.filter(x=>x>25).length,mean:gaps.reduce((a,b)=>a+b,0)/gaps.length,max:Math.max(...gaps)});}requestAnimationFrame(tick);}));
 const after=Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m=>[m.name,m.value]));
 results.push({name,run,...frames,...Object.fromEntries(['TaskDuration','ScriptDuration','LayoutDuration','RecalcStyleDuration','LayoutCount','RecalcStyleCount'].map(k=>[k,after[k]-before[k]]))});
 }
 await style.evaluate(e=>e.remove());
}
await page.screenshot({path:`${out}/${process.env.LABEL||'measure'}.png`});
await writeFile(`${out}/${process.env.LABEL||'measure'}.json`,JSON.stringify(results,null,2));console.log(JSON.stringify(results,null,2));await page.close();await browser.close();
