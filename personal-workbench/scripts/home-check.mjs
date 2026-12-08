import {chromium,expect} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
if(!process.env.WORKBENCH_CDP)throw Error('先申请 browser-lease');
const browser=await chromium.connectOverCDP(process.env.WORKBENCH_CDP),page=await browser.contexts()[0].newPage(),checks=[],errors=[];
page.on('pageerror',e=>errors.push(e.message));
const base=process.env.WORKBENCH_PREVIEW_URL||'http://127.0.0.1:5193',out=process.env.WORKBENCH_ARTIFACTS||'artifacts/home';await mkdir(out,{recursive:true});
const b=name=>page.getByRole('button',{name,exact:true}),cards=()=>page.getByRole('button',{name:/^查看任务：/}),tab=name=>page.getByRole('tab',{name,exact:true});
try{
 // 首页：正式插件每次打开都进入融合版任务指挥台；只有「首页」「列表」两个视图
 await page.setViewportSize({width:1440,height:1100});await page.goto(base+'/?busy&home');await expect(page.getByRole('heading',{name:'指挥舱',exact:true})).toBeVisible();await expect(page.getByTestId('design-fusion')).toBeVisible();
 await expect(page.getByRole('tab',{name:/视图$/})).toHaveCount(3);await expect(tab('队列视图')).toBeVisible();for(const gone of ['仪表盘视图','指挥中心视图','风格对比视图'])await expect(tab(gone)).toHaveCount(0);checks.push('队列、指挥舱、列表三个视图');
 await tab('列表视图').click();await expect(cards().first()).toBeVisible();await page.reload();await expect(page.getByRole('heading',{name:'指挥舱',exact:true})).toBeVisible();checks.push('带 home 参数重开回到指挥舱');
 await page.screenshot({path:`${out}/home.png`,fullPage:true});
 for(const width of [320,390,768]){await page.setViewportSize({width,height:900});if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth))throw Error(`首页 ${width}px 横向溢出`);}checks.push('320/390/768px 无横向溢出');
 await page.setViewportSize({width:1440,height:1100});
 await page.getByRole('button',{name:/^设计预览打开任务：/}).first().click();await expect(cards().first()).toBeVisible();await expect(b('下一条')).toBeVisible();checks.push('首页打开任务进入列表详情');
 await tab('指挥舱视图').click();await b('设计预览需要你处理 12').click();await expect(cards()).toHaveCount(12);checks.push('首页指标跳转到对应列表');
 await b('重置全部筛选').click();await tab('指挥舱视图').click();await page.getByRole('textbox',{name:'搜索任务',exact:true}).fill('no-match-home-20261204');
 await expect(b('设计预览需要你处理 0')).toBeVisible();await expect(page.getByTestId('design-fusion')).not.toContainText('NaN');checks.push('空任务范围显示零值，无无效数值');
 await page.getByRole('textbox',{name:'搜索任务',exact:true}).fill('');
 // 指挥舱动效：运行、暂停后画面静止、恢复、系统减少动态效果
 await page.emulateMedia({reducedMotion:'no-preference'});
 const fusion=page.getByTestId('design-fusion'),core=page.locator('.ck-core');
 const animated=()=>fusion.evaluate(el=>[...el.querySelectorAll('*')].filter(e=>getComputedStyle(e).animationName!=='none').length);
 const stars=()=>page.locator('.ck-stars').getAttribute('data-running');
 // 间隔 0.4 秒截两次核心区域，统计变化的像素数。3D 图层的栅格化会有个位数像素抖动，所以静止阈值取 100。
 const changed=async()=>{const shots=[await core.screenshot()];await page.waitForTimeout(400);shots.push(await core.screenshot());return page.evaluate(async urls=>{const [a,b]=await Promise.all(urls.map(async url=>{const image=new Image();image.src=url;await image.decode();const g=Object.assign(document.createElement('canvas'),{width:image.width,height:image.height}).getContext('2d');g.drawImage(image,0,0);return g.getImageData(0,0,image.width,image.height).data;}));let n=0;for(let i=0;i<a.length;i+=4)if(Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2])>24)n++;return n;},shots.map(x=>'data:image/png;base64,'+x.toString('base64')));};
 const moving=async()=>await changed()>2000,still=async()=>await changed()<100;
 await expect(page.getByRole('button',{name:/^设计预览设备：/})).toHaveCount(3);await expect(page.locator('.ck-ticker span')).toHaveCount(24);checks.push('设备入口与待处理滚动队列来自真实任务');
 await expect.poll(animated).toBeGreaterThan(60);await expect.poll(stars).toBe('true');if(!await moving())throw Error('核心画面没有变化');
 await core.hover();await expect.poll(()=>page.locator('#gallery-fusion').evaluate(e=>e.style.getPropertyValue('--mx'))).not.toBe('');checks.push('鼠标聚光与核心倾斜可响应');
 const edges=page.locator('.ck-edge i');await expect(edges).toHaveCount(9);
 const edge=()=>edges.first().evaluate(e=>({bg:getComputedStyle(e).backgroundImage,transform:getComputedStyle(e).transform}));
 const before=await edge();await page.waitForTimeout(200);const after=await edge();if(before.bg!==after.bg||before.transform===after.transform)throw Error('边框应旋转固定渐变，不应重画渐变');checks.push('九处流光边框使用固定渐变和旋转变换');
 await page.waitForTimeout(1500);await page.screenshot({path:`${out}/fusion-running.png`});
 await b('暂停指挥舱动效').click();await expect.poll(animated).toBe(0);await expect.poll(stars).toBe('false');
 await page.waitForTimeout(600);// 等核心倾斜的 0.3 秒归位过渡结束
 if(!await still())throw Error('暂停后核心画面仍在变化');
 await b('开启指挥舱动效').click();await expect.poll(animated).toBeGreaterThan(60);await expect.poll(stars).toBe('true');checks.push('指挥舱动效：运行、暂停后画面静止、恢复');
 await page.emulateMedia({reducedMotion:'reduce'});await expect.poll(animated).toBe(0);await expect.poll(stars).toBe('false');await page.waitForTimeout(600);if(!await still())throw Error('减少动态效果时画面仍在变化');await page.emulateMedia({reducedMotion:'no-preference'});checks.push('系统减少动态效果时全部动效停止');
 // 侧栏底部：正式 FlowFooter + 多主机 SDK 模拟（两台有采集器，一台未接入）
 await page.setViewportSize({width:700,height:520});await page.goto(base+'/?footer');await expect(b('实时 30 tok/s')).toBeVisible();await b('实时 30 tok/s').click();await expect(page.getByLabel('输出 30 token 每秒',{exact:true})).toBeVisible();await expect(page.getByLabel('测试服务器：未接入',{exact:true})).toBeVisible();await expect(page.getByLabel('今日花费约 $12.50',{exact:true})).toBeVisible();await expect(page.getByText(/未计入 · 3,000 tokens 无单价$/)).toBeVisible();await b('打开个人工作台').click();await expect(page.getByText('已请求打开：workbench')).toBeVisible();await expect(page.getByTestId('footer-popover')).toHaveCount(0);checks.push('侧栏底部实时流速：合计、今日花费、未接入设备、浮层打开工作台');
 if(errors.length)throw Error(errors.join('\n'));await writeFile(`${out}/checks.json`,JSON.stringify({passed:true,checks,pageErrors:errors},null,2));console.log(`${checks.length} home checks passed`);
}finally{await page.close();await browser.close();}
