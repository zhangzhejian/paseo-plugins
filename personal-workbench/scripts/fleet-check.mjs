import {chromium,expect} from '@playwright/test';
import {writeFile,mkdir} from 'node:fs/promises';
if(!process.env.WORKBENCH_CDP)throw Error('需要 browser-lease 专属 websocket_url');
const browser=await chromium.connectOverCDP(process.env.WORKBENCH_CDP),page=await browser.contexts()[0].newPage(),errors=[];
page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(8000);
const output=process.env.WORKBENCH_ARTIFACTS||'artifacts/fleet';await mkdir(output,{recursive:true});
const checks=[],b=name=>page.getByRole('button',{name,exact:true}),tab=name=>page.getByRole('tab',{name:new RegExp(`^${name}( \\d+)?$`)}),rows=()=>page.getByTestId('task-row'),row=name=>rows().filter({hasText:name});
try{
 await page.setViewportSize({width:1440,height:1000});
 const url=(process.env.WORKBENCH_PREVIEW_URL||'http://127.0.0.1:5187')+'/?fleet',waiting=page.getByTestId('matrix-hero').locator('canvas').first();
 // 第一次打开：还有设备没读完时，不能写成 0。
 await page.goto(url+'&boardDelay=1200');await expect(b('指挥中心页面')).toHaveAttribute('aria-pressed','true');
 await expect(waiting).toHaveAttribute('aria-label','在等你 —');await expect(page.getByTestId('cockpit-projects')).toContainText('正在核对会话…');
 await expect(page.getByTestId('cockpit-project')).toHaveCount(1);await expect(page.getByText('正在核对会话…')).toHaveCount(0);await expect(waiting).toHaveAttribute('aria-label','在等你 —');
 await expect(waiting).toHaveAttribute('aria-label','在等你 0');checks.push('设备都读完之前指挥舱不写 0');
 await page.goto(url);
 await expect(page.getByText('多主机集成预览 · 三台模拟主机，复用正式 Screen 与 RemoteReader')).toBeVisible();
 await expect(b('指挥中心页面')).toHaveAttribute('aria-pressed','true');await expect(page.getByTestId('cockpit')).toBeVisible();checks.push('正式 Screen 打开即进入指挥舱');
 await b('工作收件箱页面').click();await tab('全部').click();await b('筛选').click();await expect(row('本机任务')).toBeVisible();
 await expect(b('开发服务器 · 读取中')).toBeVisible();checks.push('慢主机不阻塞本机');
 await expect(rows()).toHaveCount(3);checks.push('三个主机同 ID 任务完整聚合');
 await expect(row('开发机任务')).toContainText('repo · 开发服务器');await expect(row('本机任务')).not.toContainText('repo · 本机');checks.push('只有别的设备上的会话才写设备名');
 await page.screenshot({path:`${output}/fleet-desktop.png`,fullPage:true});
 await b('开发服务器 · 在线').click();await expect(rows()).toHaveCount(1);await expect(tab('全部')).toHaveAccessibleName('全部 1');await row('开发机任务').click();checks.push('主机筛选');
 await page.evaluate(()=>{window.addEventListener('workbench:navigation',e=>{window.__navigation=e.detail;});});await b('打开会话').click();expect(await page.evaluate(()=>window.__navigation)).toEqual({agentId:'same-id',serverId:'remote-a'});checks.push('原会话导航携带来源主机');
 await page.evaluate(()=>window.dispatchEvent(new CustomEvent('workbench:host-status',{detail:{hostId:'remote-a',status:'offline'}})));
 await expect(b('开发服务器 · 离线')).toBeVisible();await expect(b('打开会话')).toBeDisabled();await expect(row('开发机任务')).toContainText('旧数据');await expect(page.getByText('来源数据尚未核实，下方内容可能不是最新。')).toBeVisible();await expect(page.getByText('2/3 台在线',{exact:true})).toBeVisible();checks.push('离线标记、旧数据禁止跳转');
 await b('同步状态与提示').click();await expect(page.getByTestId('status-panel')).toContainText('列表里是旧数据');await expect(page.getByTestId('status-panel')).toContainText('不计入「在等你」');await page.keyboard.press('Escape');await expect(page.getByTestId('status-panel')).toHaveCount(0);checks.push('同步状态说明离线的影响');
 await page.screenshot({path:`${output}/fleet-offline.png`,fullPage:true});
 await b('设备：全部').click();await expect(rows()).toHaveCount(3);await row('测试机任务').click();await expect(b('打开会话')).toBeEnabled();checks.push('单主机离线不影响其他主机操作');
 await page.evaluate(()=>window.dispatchEvent(new CustomEvent('workbench:host-status',{detail:{hostId:'remote-a',status:'online'}})));await expect(b('开发服务器 · 在线')).toBeVisible();await expect(page.getByText(/旧数据/)).toHaveCount(0);checks.push('重连自动恢复');
 await page.setViewportSize({width:390,height:844});await b('关闭详情').click();await expect(b('设备：全部')).toBeVisible();expect(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)).toBe(false);await page.screenshot({path:`${output}/fleet-mobile.png`,fullPage:true});checks.push('390px 主机筛选无横向溢出');
 expect(errors).toEqual([]);await writeFile(`${output}/fleet-check.json`,JSON.stringify({checkedAt:new Date().toISOString(),passed:true,checks,pageErrors:errors,scope:'Three simulated hosts, production Screen and RemoteReader; not a real multi-host deployment'},null,2));console.log(`Fleet checks passed: ${checks.length}`);
}finally{await page.close();await browser.close();}
