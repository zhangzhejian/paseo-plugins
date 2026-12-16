import {chromium,expect} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
if(!process.env.WORKBENCH_CDP)throw Error('先申请 browser-lease');
const browser=await chromium.connectOverCDP(process.env.WORKBENCH_CDP),page=await browser.contexts()[0].newPage(),checks=[],errors=[];
page.on('pageerror',e=>errors.push(e.message));
const base=process.env.WORKBENCH_PREVIEW_URL||'http://127.0.0.1:5193',out=process.env.WORKBENCH_ARTIFACTS||'artifacts/home';await mkdir(out,{recursive:true});
const b=name=>page.getByRole('button',{name,exact:true}),cards=()=>page.getByRole('button',{name:/^查看任务：/}),tab=name=>page.getByRole('tab',{name,exact:true});
try{
 // 首页：正式插件每次打开都进入融合版任务指挥台；只有「首页」「列表」两个视图
 await page.setViewportSize({width:1440,height:1100});await page.goto(base+'/?busy&home');await expect(page.getByRole('heading',{name:'首页',exact:true})).toBeVisible();await expect(page.getByTestId('design-fusion')).toBeVisible();
 await expect(page.getByRole('tab',{name:/视图$/})).toHaveCount(2);for(const gone of ['仪表盘视图','指挥中心视图','风格对比视图'])await expect(tab(gone)).toHaveCount(0);checks.push('只有首页与列表两个视图');
 await tab('列表视图').click();await expect(cards().first()).toBeVisible();await page.reload();await expect(page.getByRole('heading',{name:'首页',exact:true})).toBeVisible();checks.push('重开回到首页');
 await page.screenshot({path:`${out}/home.png`,fullPage:true});
 for(const width of [320,390,768]){await page.setViewportSize({width,height:900});if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth))throw Error(`首页 ${width}px 横向溢出`);}checks.push('320/390/768px 无横向溢出');
 await page.setViewportSize({width:1440,height:1100});
 await page.getByRole('button',{name:/^设计预览打开任务：/}).first().click();await expect(cards().first()).toBeVisible();await expect(b('下一条')).toBeVisible();checks.push('首页打开任务进入列表详情');
 await tab('首页视图').click();await page.setViewportSize({width:960,height:900});
 await b('设计预览需要你处理 12').click();await expect(cards()).toHaveCount(12);
 await expect(b('关闭详情')).toHaveCount(0);checks.push('宽屏打开过详情后，缩窄指挥舱仍能通过指标进入对应列表');
 await page.setViewportSize({width:1440,height:1100});
 await b('重置全部筛选').click();await tab('首页视图').click();await page.getByRole('textbox',{name:'搜索任务',exact:true}).fill('no-match-home-20261204');
 await expect(b('设计预览需要你处理 0')).toBeVisible();await expect(page.getByTestId('design-fusion')).not.toContainText('NaN');checks.push('空任务范围显示零值，无无效数值');
 await page.getByRole('textbox',{name:'搜索任务',exact:true}).fill('');
 // 指挥舱动效：运行、暂停后画面静止、恢复、系统减少动态效果
 await page.emulateMedia({reducedMotion:'no-preference'});
 const fusion=page.getByTestId('design-fusion'),core=page.locator('.ck-core');
 const animated=()=>fusion.evaluate(el=>el.getAnimations({subtree:true}).filter(a=>a.playState==='running').length);
 const stars=()=>page.locator('.ck-stars').getAttribute('data-running');
 // 间隔 0.4 秒截两次核心区域，统计变化的像素数。3D 图层的栅格化会有个位数像素抖动，所以静止阈值取 100。
 const changed=async()=>{const shots=[await core.screenshot()];await page.waitForTimeout(400);shots.push(await core.screenshot());return page.evaluate(async urls=>{const [a,b]=await Promise.all(urls.map(async url=>{const image=new Image();image.src=url;await image.decode();const g=Object.assign(document.createElement('canvas'),{width:image.width,height:image.height}).getContext('2d');g.drawImage(image,0,0);return g.getImageData(0,0,image.width,image.height).data;}));let n=0;for(let i=0;i<a.length;i+=4)if(Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2])>24)n++;return n;},shots.map(x=>'data:image/png;base64,'+x.toString('base64')));};
 const moving=async()=>await changed()>2000,still=async()=>await changed()<100;
 await expect(page.getByRole('button',{name:/^设计预览设备：/})).toHaveCount(3);await expect(page.locator('.ck-ticker span')).toHaveCount(24);checks.push('设备入口与待处理滚动队列来自真实任务');
 await expect.poll(animated).toBeGreaterThan(60);await expect.poll(stars).toBe('true');if(!await moving())throw Error('核心画面没有变化');
 await core.hover();await expect.poll(()=>fusion.evaluate(e=>['.ck-light','.ck-tilt'].every(s=>e.querySelector(s).style.transform)&&!e.style.getPropertyValue('--mx'))).toBe(true);checks.push('鼠标聚光与核心倾斜可响应');
 const edges=page.locator('.ck-edge');await expect(edges).toHaveCount(9);
 const edge=()=>edges.evaluateAll(nodes=>nodes.map(el=>[...el.children].map(e=>({
  bg:getComputedStyle(e).backgroundImage,transform:getComputedStyle(e).transform,width:e.offsetWidth,height:e.offsetHeight,
  offscreen:!!el.closest('[data-ck-offscreen=true]'),state:getComputedStyle(e).animationPlayState
 }))));
 const bounds=await page.getByTestId('ck-hero').evaluate(hero=>{
  const edge=hero.querySelector('.ck-edge');
  return [edge.offsetLeft,edge.offsetTop,edge.offsetWidth-hero.clientWidth,edge.offsetHeight-hero.clientHeight];
 });
 expect(bounds).toEqual([0,0,0,0]);
 const before=await edge();await page.waitForTimeout(200);const after=await edge();
 for(const [index,tracks] of after.entries()){
  expect(tracks).toHaveLength(2);
  expect(tracks[0].height).toBe(1);expect(tracks[1].width).toBe(1);
  for(const [i,t] of tracks.entries()){
   expect(t.bg).toContain('linear-gradient');expect(t.bg).toBe(before[index][i].bg);
   expect(t.state).toBe(t.offscreen?'paused':'running');
   if(t.offscreen)expect(t.transform).toBe(before[index][i].transform);
   else expect(t.transform).not.toBe(before[index][i].transform);
  }
 }
 checks.push('九处流光边框用两条 1px 固定渐变平移');
 await page.waitForTimeout(1500);await page.screenshot({path:`${out}/fusion-running.png`});
 const orbit=await page.locator('.ck-orbit').first().evaluateHandle(el=>el.getAnimations()[0]);
 // 使用工作台内部的 ScrollView，避免窗口本身没有滚动而误判为通过。
 const hero=page.getByTestId('ck-hero'),ticker=page.locator('.ck-ticker');
 const scrollDeck=async bottom=>{
  await fusion.evaluate((deck,bottom)=>{
   let scroll=deck.parentElement;
   while(scroll&&!['auto','scroll'].includes(getComputedStyle(scroll).overflowY))scroll=scroll.parentElement;
   if(!scroll||scroll.scrollHeight<=scroll.clientHeight)throw Error('找不到可滚动的工作台');
   scroll.scrollTop=bottom?scroll.scrollHeight:0;
  },bottom);
  for(const section of [hero,ticker]){
   if(bottom){
    await expect(section).not.toBeInViewport();
    await expect(section).toHaveAttribute('data-ck-offscreen','true');
   }else{
    await expect(section).toBeInViewport();
    await expect(section).not.toHaveAttribute('data-ck-offscreen','true');
   }
  }
 };
 const animationCount=(section,state)=>section.evaluate((el,state)=>el.getAnimations({subtree:true})
  .filter(a=>a instanceof CSSAnimation&&a.playState===state).length,state);
 await page.setViewportSize({width:1440,height:620});
 await scrollDeck(false);
 const loops=await animationCount(hero,'running');
 expect(loops).toBeGreaterThan(0);
 await scrollDeck(true);
 await expect.poll(()=>animationCount(hero,'paused')).toBe(loops);
 await expect.poll(()=>animationCount(hero,'running')).toBe(0);
 await expect.poll(()=>animationCount(ticker,'paused')).toBe(1);
 await page.evaluate(()=>window.dispatchEvent(new CustomEvent('workbench:demo-update',{detail:{id:'busy-28',patch:{title:'屏外刷新测试'}}})));
 await expect(ticker).toContainText('屏外刷新测试');
 await expect.poll(()=>animationCount(hero,'paused')).toBe(loops);
 await scrollDeck(false);
 await expect.poll(()=>animationCount(hero,'running')).toBe(loops);
 await expect.poll(()=>animationCount(ticker,'running')).toBe(1);
 await expect.poll(()=>orbit.evaluate(a=>a.playState)).toBe('running');
 await expect(ticker).toContainText('屏外刷新测试');
 await page.setViewportSize({width:1440,height:1100});
 await expect(b('设计预览打开任务：屏外刷新测试')).toBeInViewport();
 checks.push(`屏外暂停主面板全部 ${loops} 个动效和滚动队列，滚回后恢复且新标题可见`);
 await b('暂停指挥舱动效').click();await expect.poll(animated).toBe(0);await expect.poll(stars).toBe('false');
 await page.setViewportSize({width:1440,height:620});
 await scrollDeck(true);await expect.poll(animated).toBe(0);
 await scrollDeck(false);await expect.poll(animated).toBe(0);
 await expect.poll(()=>animationCount(hero,'paused')).toBe(loops);
 await page.setViewportSize({width:1440,height:1100});
 checks.push('手动暂停后滚出再滚回仍保持暂停');
 await page.waitForTimeout(600);// 等核心倾斜的 0.3 秒归位过渡结束
 if(!await still())throw Error('暂停后核心画面仍在变化');
 await b('开启指挥舱动效').click();await expect.poll(animated).toBeGreaterThan(60);await expect.poll(stars).toBe('true');await expect.poll(()=>orbit.evaluate(a=>a.playState)).toBe('running');checks.push('指挥舱动效：运行、暂停后画面静止、恢复');
 await page.emulateMedia({reducedMotion:'reduce'});await expect.poll(animated).toBe(0);await expect.poll(stars).toBe('false');await page.waitForTimeout(600);if(!await still())throw Error('减少动态效果时画面仍在变化');await page.emulateMedia({reducedMotion:'no-preference'});checks.push('系统减少动态效果时全部动效停止');
 // 更换排序第一的任务，数量、项目及设备都不变，主面板仍要打开最新任务。
 await page.evaluate(()=>window.dispatchEvent(new CustomEvent('workbench:demo-update',{detail:{
  id:'busy-0',patch:{updatedAt:'2000-01-01T00:00:00.000Z',title:'最新队首测试'}
 }})));
 await expect(page.getByTestId('ck-row-0').first()).toContainText('最新队首测试');
 await b('开始处理优先任务').click();
 await expect(page.getByRole('heading',{name:'最新队首测试',exact:true})).toBeVisible();
 checks.push('任务数量不变且优先级变化时，按钮打开当前队首');
 // 侧栏底部：正式 FlowFooter + 多主机 SDK 模拟（两台有采集器，一台未接入）
 await page.setViewportSize({width:700,height:520});await page.goto(base+'/?footer');await expect(b('实时 30 tok/s')).toBeVisible();await b('实时 30 tok/s').click();await expect(page.getByLabel('输出 30 token 每秒',{exact:true})).toBeVisible();await expect(page.getByLabel('测试服务器：未接入',{exact:true})).toBeVisible();await expect(page.getByLabel('今日花费约 $12.50',{exact:true})).toBeVisible();await expect(page.getByText(/未计入 · 3,000 tokens 无单价$/)).toBeVisible();await b('打开个人工作台').click();await expect(page.getByText('已请求打开：workbench')).toBeVisible();await expect(page.getByTestId('footer-popover')).toHaveCount(0);checks.push('侧栏底部实时流速：合计、今日花费、未接入设备、浮层打开工作台');
 if(errors.length)throw Error(errors.join('\n'));await writeFile(`${out}/checks.json`,JSON.stringify({passed:true,checks,pageErrors:errors},null,2));console.log(`${checks.length} home checks passed`);
}finally{await page.close();await browser.close();}
