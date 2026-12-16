import {chromium} from '@playwright/test';
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
if(!process.env.WORKBENCH_CDP)throw Error('先申请独立 browser-lease');
const browser=await chromium.connectOverCDP(process.env.WORKBENCH_CDP);
const out=process.env.WORKBENCH_ARTIFACTS||'artifacts/flash-fix';await mkdir(out,{recursive:true});
const page=await browser.contexts()[0].newPage();
const base=process.env.WORKBENCH_PREVIEW_URL||'http://127.0.0.1:5196';
const viewport={width:2140,height:1400};
const running=value=>page.locator(`.ck-stars[data-running="${value}"]`).waitFor();

// 从切换之前开始逐帧取样，避免 waitFor 可见后才检查，漏掉第一帧的透明卡片。
async function checkVisibility(name,change){
 const monitor=await page.evaluateHandle(()=>{
  const root=document.getElementById('gallery-fusion');
  const selectors=['[data-testid="ck-hero"]','[data-testid="ck-panel"]','[data-testid^="ck-row-"]','[data-testid="ck-cell"]','.ck-core','[data-testid^="ck-callout-"]'];
  const sample={frames:0,starts:[],hidden:null};
  const onStart=e=>{if(['ck-rise','ck-in','ck-core-in','ck-boot'].includes(e.animationName))sample.starts.push(e.animationName);};
  root.addEventListener('animationstart',onStart);
  let frame;
  function tick(){
   sample.frames++;
   for(const selector of selectors){
    const nodes=root.querySelectorAll(selector);
    if(!nodes.length)sample.hidden??=selector;
    for(const node of nodes){
     const style=getComputedStyle(node);
     if(!node.getClientRects().length||style.visibility!=='visible'||Number(style.opacity)<1)sample.hidden??=selector;
    }
   }
   frame=requestAnimationFrame(tick);
  }
  tick();
  return ()=>{cancelAnimationFrame(frame);root.removeEventListener('animationstart',onStart);return sample;};
 });
 await change();
 await page.waitForTimeout(1200);
 const sample=await monitor.evaluate(stop=>stop());
 await monitor.dispose();
 assert.ok(sample.frames>1,name+'未采到变化后的帧');
 assert.equal(sample.hidden,null,name+'时内容不可隐藏或淡入');
 assert.deepEqual(sample.starts,[],name+'时不应重播入场动画');
 return sample;
}

async function starMap(width){
 await page.setViewportSize({...viewport,width});
 return page.locator('.ck-stars').evaluate(async box=>{
  // 等布局和 ResizeObserver 完成。比较画布内容，不受星图外层缩放动画影响。
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  const canvases=[...box.querySelectorAll('canvas')];
  if(!canvases.length)throw Error('缺少星图画布');
  // 比较星线的位置。GPU 和软件栅格化的抗锯齿边缘可能相差几个色阶。
  const layers=canvases.map(canvas=>{
   const {data}=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height);
   const ink=[];
   for(let i=3;i<data.length;i+=4)if(data[i]>32)ink.push((i-3)/4);
   return ink;
  });
  return {width:box.clientWidth,height:box.clientHeight,layers};
 });
}
try{
 await page.setViewportSize(viewport);
 await page.goto(new URL('/?busy&dark',base).href);
 await page.emulateMedia({reducedMotion:'no-preference'});
 await page.getByRole('tab',{name:'首页视图',exact:true}).click();
 await running(true);
 await page.waitForTimeout(2000);
 const result=await page.evaluate(async()=>{
  const root=document.getElementById('gallery-fusion');let starts=[],min=1;
  const handler=e=>{if(['ck-rise','ck-core-in','ck-boot'].includes(e.animationName))starts.push(e.animationName)};
  root.addEventListener('animationstart',handler);
  for(let i=0;i<60;i++){
   window.dispatchEvent(new CustomEvent('workbench:demo-update',{detail:{id:'busy-28',patch:{title:'Live update '+i}}}));
   await new Promise(r=>setTimeout(r,100));
   for(const e of root.querySelectorAll('[data-testid="ck-panel"]'))min=Math.min(min,Number(getComputedStyle(e).opacity));
  }
  root.removeEventListener('animationstart',handler);
  const seams=['.ck-blip','.ck-sonar','.ck-attn'].map(selector=>{
   const e=root.querySelector(selector),a=e.getAnimations()[0],timing=a.effect.getTiming(),snap=()=>({opacity:Number(getComputedStyle(e).opacity),fill:getComputedStyle(e).fill,transform:getComputedStyle(e).transform});
   a.pause();a.currentTime=Number(timing.delay)+Number(timing.duration)-1;const end=snap();
   a.currentTime=Number(timing.delay)+Number(timing.duration)+1;const start=snap();a.play();return {selector,end,start};
  });
  return {starts,min,seams,updated:root.querySelector('[data-testid=ck-row-0]').textContent.includes('Live update 59'),titleOverlay:getComputedStyle(root.querySelector('.ck-title'),'::before').content};
 });
 assert.equal(result.updated,true,'必须实际更新可见任务');
 assert.deepEqual(result.starts,[],'数据刷新不应重播入场动画');assert.equal(result.min,1,'卡片应保持可见');
 assert.equal(result.titleOverlay,'none','标题不再叠加故障闪烁');
 for(const seam of result.seams){assert.ok(Math.abs(seam.end.opacity-seam.start.opacity)<.02,'动画循环边界亮度应连续');assert.equal(seam.start.fill,seam.end.fill,'循环边界不应突然变白');}
 // 人工合成的 pointermove 不会触发 :hover。用真实浏览器指针穿过卡片和圆盘，
 // 同时抽查合成后的标题像素，避免仅靠 DOM 透明度判断整页闪白/闪黑。
 const clip=await page.locator('.ck-title').boundingBox();
 const hero=await page.getByTestId('ck-hero').boundingBox();
 const whites=[];
 for(let i=0;i<16;i++){
  await page.mouse.move(hero.x+hero.width*(i+.5)/16,hero.y+hero.height*.76,{steps:4});
  const shot=await page.screenshot({clip});
  whites.push(await page.evaluate(async src=>{
   const image=new Image();image.src=src;await image.decode();
   const ctx=Object.assign(document.createElement('canvas'),{width:image.width,height:image.height}).getContext('2d');
   ctx.drawImage(image,0,0);
   const {data}=ctx.getImageData(0,0,image.width,image.height);
   let n=0;
   for(let j=0;j<data.length;j+=4)if(data[j]>210&&data[j+1]>210&&data[j+2]>210)n++;
   return n;
  },'data:image/png;base64,'+shot.toString('base64')));
 }
 result.pointer={samples:whites.length,min:Math.min(...whites),max:Math.max(...whites)};
 assert.ok(result.pointer.min>0&&result.pointer.min>result.pointer.max*.9,'移过卡片时标题亮像素数突变');
 result.resume=await checkVisibility('暂停再开启',async()=>{
  await page.getByRole('button',{name:'暂停指挥舱动效',exact:true}).click();
  await running(false);
  await page.getByRole('button',{name:'开启指挥舱动效',exact:true}).click();
  await running(true);
 });
 result.reduce=await checkVisibility('系统减少动态效果开关切换',async()=>{
  await page.emulateMedia({reducedMotion:'reduce'});await running(false);
  await page.emulateMedia({reducedMotion:'no-preference'});await running(true);
 });
 result.reorder=await checkVisibility('任务插入队首并加入新项目',async()=>{
  await page.evaluate(()=>{
   const patch={bucket:'decision',status:'idle',title:'Newest decision',updatedAt:new Date(0).toISOString(),project:'/Projects/flash-check'};
   window.dispatchEvent(new CustomEvent('workbench:demo-update',{detail:{id:'busy-2',patch}}));
  });
  await page.locator('[data-testid="ck-row-0"]').first().filter({hasText:'Newest decision'}).waitFor();
  await page.getByTestId('ck-cell').filter({hasText:'flash-check'}).waitFor();
 });
 const deck=await page.locator("#gallery-fusion").elementHandle();
 const original=await starMap(viewport.width);
 for(const width of [1280,960]){
  assert.notEqual((await starMap(width)).width,original.width,'必须实际改变星图宽度');
  assert.ok(await deck.evaluate(el=>el.isConnected),"缩到窄屏不应切到详情或重建指挥舱");
  const restored=await starMap(viewport.width);
  assert.equal(restored.layers.length,original.layers.length);
  for(const [i,layer] of original.layers.entries()){
   const current=new Set(restored.layers[i]);
   const overlap=layer.filter(p=>current.has(p)).length/Math.max(layer.length,current.size);
   console.log('Star pixel overlap',width,i,overlap);
   assert.ok(overlap>.98,'恢复窗口宽度后星图不应随机跳变');
  }
 }
 result.stableStarLayers=original.layers.length;
 await page.screenshot({path:`${out}/after.png`});
 await writeFile(`${out}/stability.json`,JSON.stringify({passed:true,...result},null,2));console.log(JSON.stringify(result,null,2));
}finally{await page.close();await browser.close();}
