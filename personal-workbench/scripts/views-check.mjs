import {chromium,expect} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
if(!process.env.WORKBENCH_CDP)throw Error('需要 browser-lease');
const browser=await chromium.connectOverCDP(process.env.WORKBENCH_CDP),page=await browser.contexts()[0].newPage(),errors=[],checks=[];
page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(8000);
const base=process.env.WORKBENCH_PREVIEW_URL||'http://127.0.0.1:5193',output='artifacts/flexible-views';await mkdir(output,{recursive:true});
const button=name=>page.getByRole('button',{name,exact:true}),tab=name=>page.getByRole('tab',{name,exact:true}),rows=()=>page.getByTestId('task-row'),search=page.getByLabel('搜索会话',{exact:true});
const names=()=>rows().evaluateAll(all=>all.map(r=>r.getAttribute('aria-label')));
try{
 await page.setViewportSize({width:1440,height:1000});await page.goto(base);await expect(page.getByText('交互预览 · 演示数据，与真实会话及验收记录隔离')).toBeVisible();await page.evaluate(()=>localStorage.removeItem('workbench-context-preview'));await page.reload();
 await expect(rows()).toHaveCount(6);await expect(page.getByText('1 / 6',{exact:true})).toBeVisible();await button('下一条').click();await expect(page.getByText('2 / 6',{exact:true})).toBeVisible();checks.push('宽屏自动打开首条详情，可逐条处理');
 // J / K 移动时，选中的行必须留在可见范围内；输入文字时不响应。
 await page.setViewportSize({width:1440,height:420});await page.goto(`${base}/?busy`);await expect(rows()).toHaveCount(36);await expect(page.getByText('1 / 36',{exact:true})).toBeVisible();
 for(let i=2;i<=14;i++){await page.keyboard.press('j');await expect(page.getByText(`${i} / 36`,{exact:true})).toBeVisible();}
 await expect(rows().nth(13)).toHaveAttribute('aria-pressed','true');await expect(rows().nth(13)).toBeInViewport({ratio:1});await expect(rows().first()).not.toBeInViewport();
 for(let i=13;i>=1;i--){await page.keyboard.press('k');await expect(page.getByText(`${i} / 36`,{exact:true})).toBeVisible();}
 await expect(rows().first()).toBeInViewport({ratio:1});
 await page.keyboard.press('/');await page.keyboard.type('jk');await expect(search).toHaveValue('jk');await page.keyboard.press('Escape');await expect(search).toHaveValue('');
 await page.keyboard.press('1');await expect(page.getByTestId('cockpit')).toBeVisible();for(const [key,count] of [[2,12],[3,12],[4,6],[5,6],[7,36]]){await page.keyboard.press(String(key));await expect(rows()).toHaveCount(count);}checks.push('键盘 J/K 逐条移动且当前行可见，/ 搜索，1–7 切换分页');
 // 换分页从头看起：列表回到顶部，宽屏打开第一条。
 for(let i=2;i<=12;i++){await page.keyboard.press('j');await expect(page.getByText(`${i} / 36`,{exact:true})).toBeVisible();}
 await expect(rows().first()).not.toBeInViewport();await tab('已交付 12').click();await expect(page.getByText('1 / 12',{exact:true})).toBeVisible();await expect(rows().first()).toBeInViewport({ratio:1});await expect(rows().first()).toHaveAttribute('aria-pressed','true');checks.push('换分页回到顶部并打开第一条');
 // 筛选：数量跟着分页走，收起后只留下生效的条件。
 await page.setViewportSize({width:1440,height:1000});await page.goto(base);await expect(rows()).toHaveCount(6);
 await tab('在等你 3').click();await expect(rows()).toHaveCount(3);await tab('全部 6').click();await button('筛选').click();await button('标签：课程').click();await expect(rows()).toHaveCount(3);await expect(tab('全部 3')).toBeVisible();await expect(button('标签：课程')).toHaveText('课程 3');checks.push('标签与分页计数一致');
 const recent=await names();await button('排序：最久没动').click();await expect.poll(names).toEqual([...recent].reverse());await button('排序：按项目').click();await expect(page.getByTestId('workbench-main').getByText('course 3',{exact:true})).toBeVisible();await expect(rows()).toHaveCount(3);checks.push('排序不改变范围');
 await button('收起筛选').click();await expect(page.getByTestId('filter-panel')).toHaveCount(0);await button('去掉标签：课程').click();await expect(rows()).toHaveCount(6);await button('清除筛选').click();await expect(page.getByTestId('active-filters')).toHaveCount(0);expect(await names()).toHaveLength(6);checks.push('收起后可逐项去掉或一次清除');
 // 搜索时说明别的分页有匹配。
 await tab('进行中 1').click();await search.fill('验证码');await expect(page.getByText('没有匹配的会话',{exact:true})).toBeVisible();await button('查看全部 1 个').click();await expect(rows()).toHaveCount(1);await search.fill('');checks.push('当前分页没有匹配时可跳到全部');
 await page.screenshot({path:`${output}/desktop.png`,fullPage:true});
 for(const width of [320,390,768,1100]){await page.setViewportSize({width,height:900});await expect(search).toBeVisible();await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),`${width}px 横向溢出`).toBeLessThanOrEqual(0);if(width===390)await page.screenshot({path:`${output}/mobile.png`,fullPage:true});}checks.push('320/390/768/1100px 布局');
 await page.setViewportSize({width:1440,height:1000});await page.goto(`${base}/?dark`);await expect(rows()).toHaveCount(6);await page.screenshot({path:`${output}/dark.png`,fullPage:true});checks.push('深色布局');
 if(errors.length)throw Error(errors.join('\n'));await writeFile(`${output}/checks.json`,JSON.stringify({passed:true,checkedAt:new Date().toISOString(),checks,pageErrors:errors},null,2));console.log(`${checks.length} flexible view checks passed`);
}finally{await page.close();await browser.close();}
