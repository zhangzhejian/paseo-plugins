// 指挥舱的 Token 流速、用量和排行：多设备合计、换范围、筛选、离线、只在看得见时读取、各种宽度。
import {chromium,expect} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
if(!process.env.WORKBENCH_CDP)throw Error('先申请独立 browser-lease');
const browser=await chromium.connectOverCDP(process.env.WORKBENCH_CDP),page=await browser.contexts()[0].newPage(),checks=[],errors=[];
page.setDefaultTimeout(8000);page.on('pageerror',e=>errors.push(e.message));
const base=process.env.WORKBENCH_PREVIEW_URL||'http://127.0.0.1:5193',out=process.env.WORKBENCH_ARTIFACTS||'artifacts/tokens';await mkdir(out,{recursive:true});
const b=name=>page.getByRole('button',{name,exact:true}),pick=name=>page.getByRole('radio',{name,exact:true}),tab=name=>page.getByRole('tab',{name:new RegExp(`^${name}( \\d+)?$`)});
const panes=page.getByTestId('token-panes'),usage=page.getByTestId('token-usage'),ranking=page.getByTestId('token-ranking'),notes=page.getByTestId('token-notes');
const speed=n=>expect(panes.getByLabel(`输出 ${n} token 每秒`,{exact:true})).toBeVisible();
const tile=(name,value)=>expect(usage.getByLabel(new RegExp(`^${name} ${value}，`))).toBeVisible();
const status=(hostId,value)=>page.evaluate(detail=>window.dispatchEvent(new CustomEvent('workbench:host-status',{detail})),{hostId,status:value});
const reads=()=>page.evaluate(()=>window.__tokenLiveReads??0);
try{
 await page.setViewportSize({width:1440,height:1100});await page.goto(base+'/?fleet&usage&dark');
 await speed(30);await expect(tab('指挥舱')).toHaveAttribute('aria-selected','true');checks.push('从侧栏「查看用量」打开时直接到指挥舱');
 await expect(panes).toContainText('输出最快的会话 · 近 2 分钟平均');await tile('今日','30\\.0万');await tile('近 30 天','900\\.0万');await expect(notes).toContainText('测试服务器：未接入，没有计入');await expect(notes).toContainText('不是订阅账单（开发服务器 未计入 · 3,000 tokens 无单价）');checks.push('两台设备合计；未接入的设备写明没有计入');
 await page.screenshot({path:`${out}/desktop.png`});

 await pick('7 天').click();await tile('近 7 天','210\\.0万');await expect(pick('7 天')).toHaveAttribute('aria-checked','true');await expect(ranking).toContainText('近 7 天');
 await pick('60 分').click();await expect(panes.getByText('-60m',{exact:true})).toBeVisible();await speed(30);await pick('30 分').click();await expect(panes.getByText('-30m',{exact:true})).toBeVisible();checks.push('流速 30/60 分钟、用量 7/30/90 天可切换');
 const plot=page.getByTestId('usage-trend'),area=await plot.boundingBox();await page.mouse.move(area.x+area.width-3,area.y+area.height-3);await expect(usage).toContainText(/今天 周.\s+30\.0万 · 输出 2\.4万 · 60 次/);
 await page.mouse.move(2,2);await expect(usage).toContainText('最高一天');checks.push('悬停看每天的合计、输出和调用次数');

 await pick('项目').click();await expect(ranking).toContainText('演示项目');await expect(ranking).toContainText('其余合计 6.5%');
 const names=()=>ranking.evaluate(box=>box.innerText.split('\n').map(t=>t.trim()).filter(Boolean)),folded=(await ranking.boundingBox()).height;await b('展开全部 11 项').click();await expect(b('收起')).toHaveAttribute('aria-expanded','true');
 const all=(await names()).filter(t=>!/^[<\d.]+(%|万|亿)?$/.test(t));expect(all.slice(-5)).toEqual(['接口网关','实验仓库','临时目录','其他','收起']);await b('收起').click();await expect(b('展开全部 11 项')).toBeVisible();expect((await ranking.boundingBox()).height).toBe(folded);checks.push('排行可展开到全部；汇总行和临时目录有名称，“其他”放在最后');
 await pick('设备').click();await expect(ranking).toContainText(/开发服务器66\.7%/);
 await pick('会话').click();await page.evaluate(()=>window.addEventListener('workbench:navigation',e=>{window.__navigation=e.detail;}));
 await ranking.getByRole('button',{name:'打开会话：远程高用量任务，在 开发服务器 上',exact:true}).click();expect(await page.evaluate(()=>window.__navigation)).toEqual({agentId:'same-id',serverId:'remote-a'});
 await expect(ranking.getByText('开发服务器',{exact:true}).first()).toBeVisible();await expect(ranking.getByRole('button',{name:'打开会话：本机高用量任务',exact:true})).toBeVisible();await expect(panes.getByRole('button',{name:'打开会话：模拟输出中的会话，在 开发服务器 上',exact:true})).toBeVisible();
 await expect(ranking.getByRole('button',{name:/Codex 会话/})).toHaveCount(0);await expect(ranking.getByText(/Codex 会话/).first()).toBeVisible();checks.push('排行可按模型、项目、会话、来源、设备看；会话在它所在的设备上打开，只有别的设备上的才写设备名');

 // 切走再回来：停止读取，选择和上次的数还在，第一帧不能先空一下。
 await tab('在等你').click();await page.waitForTimeout(300);const idle=await reads();await page.waitForTimeout(5600);expect(await reads(),'离开指挥舱后仍在读取').toBe(idle);
 const first=await tab('指挥舱').evaluate(async el=>{el.click();await new Promise(r=>requestAnimationFrame(r));return document.querySelector('[data-testid="token-panes"]')?.innerText??'';});
 expect(first).toContain('210.0万');expect(first).toMatch(/30\s*tok\/s/);expect(first).not.toContain('—');await expect(pick('会话')).toHaveAttribute('aria-checked','true');
 await page.getByRole('button',{name:'统一待办页面',exact:true}).click();await page.waitForTimeout(300);const hidden=await reads();await page.waitForTimeout(5600);expect(await reads(),'切到统一待办后仍在读取').toBe(hidden);
 await page.getByRole('button',{name:'工作收件箱页面',exact:true}).click();await expect.poll(reads).toBeGreaterThan(hidden);checks.push('看不见时不读取；回来时先显示上次的数，再更新');

 await status('remote-a','offline');await speed(10);await tile('近 7 天','210\\.0万');await expect(notes).toContainText(/开发服务器：离线，用量停在 \d\d:\d\d/);await expect(ranking.getByRole('button',{name:'打开会话：远程高用量任务，在 开发服务器 上',exact:true})).toHaveCount(0);checks.push('离线设备保留用量并写明时间，不计入流速，会话不能点开');
 await status('remote-a','online');await speed(30);
 await b('筛选').click();await page.getByTestId('filter-panel').getByRole('button',{name:/^开发服务器 · /}).click();await speed(20);await tile('今日','20\\.0万');await expect(pick('设备')).toHaveCount(0);await b('清除筛选').click();await speed(30);
 const search=page.getByRole('textbox',{name:'搜索会话',exact:true});await search.fill('本机');await expect(usage).toContainText('全部项目');await speed(30);await search.fill('');checks.push('设备筛选对 Token 生效；按项目或搜索筛选时写明是全部项目');

 // 慢设备：范围和数字始终配对，加载前后高度不变。
 await page.goto(base+'/?fleet&usage&dark&tokenDelay=700');await panes.waitFor();const before=(await panes.boundingBox()).height;await tile('近 30 天','900\\.0万');expect((await panes.boundingBox()).height,'读到用量后高度变了').toBe(before);
 await page.evaluate(()=>{window.__pairs=new Set();const box=document.querySelector('[data-testid="token-usage"]');const note=()=>{const text=[...box.querySelectorAll('[aria-label]')].map(n=>n.getAttribute('aria-label')).find(t=>/^近 \d+ 天 /.test(t));window.__pairs.add(text.split('，')[0]);};note();new MutationObserver(note).observe(box,{subtree:true,childList:true,characterData:true,attributes:true});});
 await pick('90 天').click();await tile('近 90 天','2700\\.0万');expect([...await page.evaluate(()=>[...window.__pairs])].sort()).toEqual(['近 30 天 900.0万','近 90 天 1800.0万','近 90 天 2700.0万']);checks.push('有设备较慢时，范围和数字始终对得上，版面不跳');

 for(const [width,theme] of [[320,'dark'],[390,'light'],[768,'dark'],[1024,'light']]){
  await page.setViewportSize({width,height:900});await page.goto(`${base}/?fleet&usage&theme=${theme}`);await tile('近 30 天','900\\.0万');
  for(const name of ['项目','会话','设备']){await pick(name).click();expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),`${width}px 横向溢出`).toBeLessThanOrEqual(0);}
  // 数字不能被截断：单行文字的内容宽度不超过自己的格子。
  const cut=await usage.evaluate(box=>[...box.querySelectorAll('[aria-label] > *')].filter(n=>n.scrollWidth>n.clientWidth+1).map(n=>n.innerText));expect(cut,`${width}px 数字被截断`).toEqual([]);
  await panes.screenshot({path:`${out}/${width}.png`});
 }checks.push('320/390/768/1024px 无横向溢出，数字不截断');
 if(errors.length)throw Error(errors.join('\n'));await writeFile(`${out}/checks.json`,JSON.stringify({passed:true,checks,pageErrors:errors},null,2));console.log(`${checks.length} token checks passed`);
}finally{await page.close();await browser.close();}
