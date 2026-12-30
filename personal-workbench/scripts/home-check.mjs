import {chromium,expect} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
if(!process.env.WORKBENCH_CDP)throw Error('先申请 browser-lease');
const browser=await chromium.connectOverCDP(process.env.WORKBENCH_CDP),page=await browser.contexts()[0].newPage(),checks=[],errors=[];
page.setDefaultTimeout(8000);page.on('pageerror',e=>errors.push(e.message));
const base=process.env.WORKBENCH_PREVIEW_URL||'http://127.0.0.1:5193',out=process.env.WORKBENCH_ARTIFACTS||'artifacts/home';await mkdir(out,{recursive:true});
const b=name=>page.getByRole('button',{name,exact:true}),rows=()=>page.getByTestId('task-row'),tab=name=>page.getByRole('tab',{name:new RegExp(`^${name}( \\d+)?$`)});
const deck=page.getByTestId('cockpit'),matrix=page.getByTestId('matrix-hero');
const fits=(name)=>expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),name).toBeLessThanOrEqual(0);
const counts=()=>page.getByRole('tab').evaluateAll(all=>all.map(t=>t.getAttribute('aria-label')));
const home=async()=>{const reset=b('清除筛选');if(await reset.count())await reset.first().click();await tab('指挥舱').click();await expect(deck).toBeVisible();};
try{
 await page.setViewportSize({width:1440,height:1100});await page.goto(base+'/?busy&home&dark');await expect(deck).toBeVisible();
 await expect.poll(counts).toEqual(['指挥舱','在等你 12','已交付 12','进行中 6','其他 6','全部 36']);checks.push('四类会话互不重叠，加起来等于全部');
 await tab('全部').click();await expect(rows()).toHaveCount(36);await page.reload();await expect(deck).toBeVisible();checks.push('带 home 参数重开回到指挥舱');
 await page.screenshot({path:`${out}/home.png`});
 for(const width of [320,390,768]){await page.setViewportSize({width,height:900});await fits(`指挥舱 ${width}px 横向溢出`);await expect(tab('指挥舱'),`${width}px 看不全当前分页`).toBeInViewport({ratio:1});}checks.push('320/390/768px 无横向溢出，当前分页看得全');
 await page.setViewportSize({width:1440,height:1100});

 // 点阵屏的色块数量必须等于会话数。1440px 宽时每个会话占 2×2 个灯珠，按状态色逐格数。
 const blocks=()=>matrix.evaluate(box=>{
  const pitch=8,colors={needs:[226,131,45],release:[55,175,144],running:[74,156,241],other:[147,153,162]},count={needs:0,release:0,running:0,other:0};
  for(const canvas of box.querySelectorAll(':scope > canvas')){
   const ratio=canvas.width/parseFloat(canvas.style.width),{data,width,height}=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height);
   for(let y=pitch/2;y*ratio<height;y+=pitch)for(let x=pitch/2;x*ratio<width;x+=pitch){
    const i=(Math.floor(y*ratio)*width+Math.floor(x*ratio))*4;if(data[i+3]<200)continue;
    for(const [key,rgb] of Object.entries(colors))if(rgb.every((c,n)=>Math.abs(c-data[i+n])<5))count[key]++;
   }
  }
  return Object.fromEntries(Object.entries(count).map(([k,n])=>[k,n/4]));
 });
 await expect(matrix.getByText('在等你',{exact:true})).toBeVisible();
 await expect(matrix.locator('canvas').first()).toHaveAttribute('aria-label','在等你 12');
 await expect.poll(blocks).toEqual({needs:12,release:12,running:6,other:6});
 await expect(matrix).toHaveAttribute('aria-label',/在等你 12，已交付 12，进行中 6，其他 6，共 36 个会话/);checks.push('点阵屏的色块与 36 个会话一一对应');
 // 悬停说明是哪个会话，点击打开它。提示框要盖住下方内容：临时允许命中，看框内各点最上层是不是它自己。
 const hover=async area=>{
  const box=await area.boundingBox();
  for(let x=box.x+box.width-6;x>box.x+box.width*.3;x-=8){await page.mouse.move(x,box.y+box.height-28);if(await page.getByTestId('matrix-tip').count())break;}
  return page.getByTestId('matrix-tip').evaluate(tip=>{tip.style.pointerEvents='auto';const r=tip.getBoundingClientRect(),top=[.1,.5,.9].every(x=>[.15,.85].every(y=>tip.contains(document.elementFromPoint(r.left+r.width*x,r.top+r.height*y))));tip.style.pointerEvents='none';return {text:tip.innerText,top};});
 };
 const large=await hover(matrix);expect(large.text).toMatch(/前|刚刚/);expect(large.top,'指挥舱点阵的提示框被下方内容盖住').toBe(true);
 // 停在色块上时别的会话有更新、点阵重画，提示框仍说同一个会话。
 await page.evaluate(()=>window.dispatchEvent(new CustomEvent('workbench:demo-update',{detail:{id:'busy-5',patch:{updatedAt:new Date(Date.now()-10*864e5).toISOString()}}})));
 await page.waitForTimeout(200);expect(await page.getByTestId('matrix-tip').allInnerTexts(),'数据刷新后提示框消失').toEqual([large.text]);
 await page.mouse.down();await page.mouse.up();await expect(page.getByTestId('task-detail')).toBeVisible();checks.push('点阵屏悬停显示会话且不被遮挡，数据刷新后仍在，点击打开详情');

 await home();await b('处理下一件').click();await expect(tab('在等你')).toHaveAttribute('aria-selected','true');await expect(rows().first()).toHaveAttribute('aria-pressed','true');await expect(b('下一条')).toBeVisible();checks.push('处理下一件打开「在等你」的第一条');
 for(const [name,count] of [['在等你',12],['已交付',12],['进行中',6],['其他',6]]){await home();await tab(name).click();await expect(rows()).toHaveCount(count);}checks.push('四个分页各自数量一致');
 await home();const project=page.getByTestId('cockpit-project').first(),size=Number((await project.innerText()).trim().split(/\s+/).at(-1));await project.click();await expect(tab('全部')).toHaveAttribute('aria-selected','true');await expect(rows()).toHaveCount(size);await expect(page.getByTestId('active-filters')).toContainText('项目：');
 await home();await expect(page.getByRole('button',{name:/^设备：/})).toHaveCount(3);await page.getByRole('button',{name:/^设备：/}).nth(1).click();await expect(b('去掉设备：Ouraca的Mac Mini')).toBeVisible();await expect(tab('全部')).toHaveAttribute('aria-selected','true');checks.push('项目和设备进入对应范围，生效的条件显示在工具栏下方');
 await home();await page.setViewportSize({width:820,height:900});await tab('在等你').click();await expect(rows()).toHaveCount(12);await expect(b('关闭详情')).toHaveCount(0);checks.push('宽屏打开过详情后，缩窄再切分页仍是列表');
 await page.setViewportSize({width:1440,height:1100});await home();
 const search=page.getByRole('textbox',{name:'搜索会话',exact:true});await search.fill('no-match-home-20261204');await expect.poll(counts).toEqual(['指挥舱','在等你 0','已交付 0','进行中 0','其他 0','全部 0']);await expect(deck).not.toContainText('NaN');await expect(page.getByText('当前范围没有会话。')).toBeVisible();await expect(b('处理下一件')).toHaveCount(0);await expect.poll(blocks).toEqual({needs:0,release:0,running:0,other:0});await expect(matrix.locator('canvas').first()).toHaveAttribute('aria-label','在等你 0');checks.push('没有匹配的会话时显示零值，无无效数值');
 await search.fill('');

 // 动效：运行、暂停后画面静止、恢复、系统减少动态效果、滚出屏幕即暂停。只截点阵：旁边按钮的圆角每次截图会有一两个像素的抗锯齿误差。
 await page.emulateMedia({reducedMotion:'no-preference'});await page.mouse.move(2,2);
 const running=node=>node.evaluate(el=>el.getAnimations({subtree:true}).filter(a=>a.playState==='running').length);
 const changed=async()=>{const shots=[await matrix.screenshot()];await page.waitForTimeout(400);shots.push(await matrix.screenshot());return page.evaluate(async urls=>{const [a,b]=await Promise.all(urls.map(async url=>{const image=new Image();image.src=url;await image.decode();const g=Object.assign(document.createElement('canvas'),{width:image.width,height:image.height}).getContext('2d');g.drawImage(image,0,0);return g.getImageData(0,0,image.width,image.height).data;}));let n=0;for(let i=0;i<a.length;i+=4)if(Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2])>24)n++;return n;},shots.map(x=>'data:image/png;base64,'+x.toString('base64')));};
 const still=async name=>{await page.waitForTimeout(500);const n=await changed();if(n>0)throw Error(`${name}后画面仍有 ${n} 个像素在变化`);};
 await expect.poll(()=>running(matrix)).toBe(3);if(!await changed())throw Error('点阵屏没有动效');
 await b('暂停指挥舱动效').click();await expect.poll(()=>running(deck)).toBe(0);await still('暂停');
 await b('开启指挥舱动效').click();await expect.poll(()=>running(matrix)).toBe(3);
 await page.emulateMedia({reducedMotion:'reduce'});await expect.poll(()=>running(deck)).toBe(0);await still('系统减少动态效果');await page.emulateMedia({reducedMotion:'no-preference'});await expect.poll(()=>running(matrix)).toBe(3);checks.push('动效可运行、可暂停且静止、可恢复，并跟随系统减少动态效果');
 await page.setViewportSize({width:1440,height:340});
 const scroll=bottom=>page.getByTestId('workbench-main').evaluate((el,bottom)=>{if(el.scrollHeight<=el.clientHeight)throw Error('找不到可滚动的工作台');el.scrollTop=bottom?el.scrollHeight:0;},bottom);
 await scroll(true);await expect(matrix).toHaveAttribute('data-off','');await expect.poll(()=>running(matrix)).toBe(0);
 await page.evaluate(()=>window.dispatchEvent(new CustomEvent('workbench:demo-update',{detail:{id:'busy-28',patch:{bucket:'running',status:'running'}}})));
 await scroll(false);await expect(matrix).not.toHaveAttribute('data-off','');await expect.poll(()=>running(matrix)).toBe(3);await expect.poll(blocks).toEqual({needs:11,release:12,running:7,other:6});checks.push('滚出屏幕即暂停，滚回后恢复且点阵是最新的');
 await b('暂停指挥舱动效').click();await scroll(true);await scroll(false);await expect.poll(()=>running(deck)).toBe(0);await b('开启指挥舱动效').click();checks.push('手动暂停后滚出再滚回仍保持暂停');
 await page.setViewportSize({width:1440,height:1100});

 // 更换排在最前的会话，数量、项目及设备都不变，主按钮仍要打开最新的第一条。
 await page.evaluate(()=>window.dispatchEvent(new CustomEvent('workbench:demo-update',{detail:{id:'busy-0',patch:{updatedAt:'2000-01-01T00:00:00.000Z',summary:'最新队首测试'}}})));
 await b('处理下一件').click();await expect(page.getByRole('heading',{name:'最新队首测试',exact:true})).toBeVisible();checks.push('数量不变但先后变化时，按钮打开当前第一条');
 // 侧栏底部：正式 FlowFooter + 多主机 SDK 模拟（两台有采集器，一台未接入）
 await page.setViewportSize({width:700,height:520});await page.goto(base+'/?footer');await b('实时 30 tok/s').click();await expect(page.getByLabel('输出 30 token 每秒',{exact:true})).toBeVisible();await expect(page.getByLabel('测试服务器：未接入',{exact:true})).toBeVisible();await expect(page.getByLabel('今日花费约 $12.50',{exact:true})).toBeVisible();await expect(page.getByText(/未计入 · 3,000 tokens 无单价$/)).toBeVisible();await b('查看用量').click();await expect(page.getByText('已请求打开：workbench')).toBeVisible();await expect(page.getByTestId('footer-popover')).toHaveCount(0);checks.push('侧栏底部实时流速：合计、今日花费、未接入设备、浮层打开用量');
 if(errors.length)throw Error(errors.join('\n'));await writeFile(`${out}/checks.json`,JSON.stringify({passed:true,checks,pageErrors:errors},null,2));console.log(`${checks.length} home checks passed`);
}finally{await page.close();await browser.close();}
