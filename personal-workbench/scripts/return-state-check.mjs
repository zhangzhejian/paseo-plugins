import {chromium,expect} from '@playwright/test';
if(!process.env.WORKBENCH_CDP)throw Error('需要 browser-lease');
const browser=await chromium.connectOverCDP(process.env.WORKBENCH_CDP);
const page=await browser.contexts()[0].newPage(),errors=[];
page.on('pageerror',e=>errors.push(e.message));
page.setDefaultTimeout(5000);
const main=page.getByTestId('workbench-main');
// 窄屏打开详情后没有清单区域，用页面标签判断工作台是否开着。
const shell=page.getByRole('button',{name:'工作收件箱页面',exact:true});
const visible=detail=>page.evaluate(detail=>window.dispatchEvent(new CustomEvent('workbench:screen-visible',{detail})),detail);
async function reopen(){
  await visible(false);
  await expect(shell).toHaveCount(0);
  await visible(true);
  await expect(shell).toHaveCount(1);
}
try{
  await page.setViewportSize({width:1200,height:170});
  const url=(process.env.WORKBENCH_PREVIEW_URL||'http://127.0.0.1:5187')+'/?fleet';
  await page.goto(url);
  const all=page.getByRole('tab',{name:/^全部/});
  await shell.click();await all.click();
  const search=page.getByPlaceholder('搜索会话或项目');
  await search.fill('任务');
  const remote=page.getByTestId('task-row').filter({hasText:'测试机任务'});
  await remote.click();
  await expect(remote).toHaveAttribute('aria-pressed','true');
  await main.evaluate(el=>{el.scrollTop=60;});
  const offset=()=>main.evaluate(el=>el.scrollTop);
  await expect.poll(offset).toBeGreaterThan(35);
  const y=await offset();
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
  await reopen();
  await reopen();
  await expect(all).toHaveAttribute('aria-selected','true');
  await expect(search).toHaveValue('任务');
  await expect(remote).toHaveAttribute('aria-pressed','true');
  await expect.poll(offset).toBe(y);
  const todo=page.getByRole('button',{name:'统一待办页面'});
  await todo.click();
  await reopen();
  await expect(todo).toHaveAttribute('aria-pressed','true');
  await page.getByRole('button',{name:'工作收件箱页面'}).click();
  await expect(remote).toHaveAttribute('aria-pressed','true');
  await expect.poll(offset).toBe(y);
  await page.setViewportSize({width:1200,height:850});
  await page.getByRole('button',{name:'筛选',exact:true}).click();
  await page.getByRole('button',{name:'开发服务器 · 在线'}).click();
  await reopen();
  await expect(page.getByRole('button',{name:'开发服务器 · 在线'})).toBeVisible();
  await expect(page.getByTestId('task-row')).toHaveCount(1);
  await expect(page.getByTestId('task-row')).toContainText('开发机任务');
  await page.setViewportSize({width:390,height:844});
  await page.getByTestId('task-row').click();
  const close=page.getByRole('button',{name:'关闭详情'});
  await expect(close).toBeVisible();
  await reopen();
  await expect(close).toBeVisible();
  await close.click();
  await reopen();
  await expect(page.getByRole('button',{name:'开发服务器 · 在线'})).toBeVisible();
  await expect(close).toHaveCount(0);
  console.log('收件箱恢复分页、搜索、跨设备同 ID 选中项和列表位置',y);

  // 刚回来、设备还在核对就点「处理下一件」：按钮一直在，核对完就打开那个会话，不报错。
  await page.goto(url+'&cards&boardDelay=1000');
  const next=page.getByRole('button',{name:'处理下一件',exact:true});
  await expect(next).toBeVisible();
  await reopen();
  await next.click({timeout:400});
  await expect(page.getByRole('tab',{name:/^在等你/})).toHaveAttribute('aria-selected','true');
  await expect(page.getByText('数据尚未核实')).toHaveCount(0);
  await expect(close).toBeVisible();
  await expect(page.getByRole('heading',{name:'导出改好了，上线时间要你定'})).toBeVisible();
  console.log('刚回来就能处理下一件');

  // 统一待办、Prod 发布和每日检查：回来后第一次画出来就和离开前一样，之后也不再变。
  const button=name=>page.getByRole('button',{name,exact:true}).filter({visible:true});
  const tab=name=>page.getByRole('tab',{name:new RegExp(`^${name}( \\d+)?$`)}).filter({visible:true});
  const row=text=>page.getByTestId('task-row').filter({visible:true,hasText:text});
  const go=name=>button(name+'页面').click();
  const note=page.getByPlaceholder('填写验收证据或复查条件');
  const scroll=async(id,top)=>{
    const area=page.getByTestId(id).filter({visible:true});
    await area.evaluate((el,top)=>{el.scrollTop=top;},top);
    // 滚动停下 100ms 后才会记下最终位置。
    await page.waitForTimeout(150);
    expect(await area.evaluate(el=>el.scrollTop)).toBeGreaterThan(0);
  };
  /** 看得见的文字、选中和展开状态、输入内容、滚动位置，合起来就是用户看到的界面。 */
  function look(){
    const marks=[];
    for(const el of document.querySelectorAll('#root *')){
      if(!el.getClientRects().length)continue;
      const name=el.getAttribute('aria-label')||el.dataset?.testid||el.placeholder||'';
      for(const state of ['selected','pressed','expanded','checked','disabled'])
        if(el.getAttribute('aria-'+state)==='true')marks.push(state+' '+name);
      if(el.value)marks.push(name+' = '+el.value);
      if(el.scrollTop>1)marks.push('滚动 '+name+' '+Math.round(el.scrollTop));
    }
    // 右上角的读取时间会走，不参与比较。
    return JSON.stringify({marks,text:document.querySelector('#root').innerText.replace(/\d\d:\d\d/g,'')});
  }
  /** steady=false：回来后有一段要重新读取，只比较最后的样子。 */
  async function unchanged(what,steady=true){
    const before=JSON.parse(await page.evaluate(look));
    await visible(false);
    await expect(shell).toHaveCount(0);
    // 开发服务器要 900ms 才答复，这段时间会话来自缓存，画面同样不能变。
    const seen=await page.evaluate(async look=>{
      const read=(0,eval)('('+look+')'),list=[],end=performance.now()+1300;
      window.dispatchEvent(new CustomEvent('workbench:screen-visible',{detail:true}));
      while(performance.now()<end){
        await new Promise(resolve=>requestAnimationFrame(resolve));
        if(!document.querySelector('[aria-label="工作收件箱页面"]'))continue;
        const now=read();
        if(list.at(-1)!==now)list.push(now);
      }
      return list;
    },look.toString());
    for(const now of steady?seen:seen.slice(-1))expect(JSON.parse(now),what).toEqual(before);
    console.log('  '+what);
  }
  await page.setViewportSize({width:1200,height:460});
  await page.goto(url+'&desk&dispatch&busy&cards');
  await button('用量详情').click();
  await expect(page.getByTestId('token-ranking')).toContainText('GPT 演示模型');
  await expect(button('刷新')).toBeEnabled();
  await unchanged('工作收件箱 · 指挥舱的数量和 Token');
  await shell.click();await all.click();
  await expect(page.getByTestId('task-row')).toHaveCount(3);

  await go('统一待办');
  await row('核对新用户的课程领取流程').click();
  await scroll('inbox.list',60);
  await unchanged('统一待办 · 今日关注的选中项和位置');
  await tab('全部').click();
  await button('筛选').click();
  await button('来源：GitHub').click();
  const find=page.getByPlaceholder('搜索标题、编号或标签').filter({visible:true});
  await find.fill('10');
  await row('核对多设备会话状态').click();
  await scroll('inbox.list',230);
  await unchanged('统一待办 · 搜索、筛选、选中项和位置');
  await find.fill('');
  await button('来源：全部').click();
  await button('收起筛选').click();
  await button('多选').click();
  for(const name of ['学习报告导出格式复验','检查通知的送达时间'])await row(name).click();
  await unchanged('统一待办 · 多选勾上的事项');
  await button('退出多选').click();
  await tab('验收看板').click();
  await row('检查通知的送达时间').click();
  await scroll('inbox.column.待执行',120);
  await unchanged('统一待办 · 验收看板的列和详情');
  await button('记录验收').click();
  await button('未通过').click();
  await note.fill('写到一半的证据');
  await unchanged('统一待办 · 没写完的验收记录');

  // 点了保存就切走：结果照样落到回来的页面，只存一次，提示看过一次就不再出现。
  const saved=page.getByText('已保存至验收记录'),save=button('保存验收记录');
  await page.evaluate(()=>{window.__saveDelay=1200;});
  await save.click();
  await reopen();
  await expect(note).toHaveValue('写到一半的证据');
  await expect(save).toBeDisabled();
  await expect(saved).toBeVisible();
  await expect(note).toHaveCount(0);
  await button('记录验收').click();
  await note.fill('切走时才存完');
  await save.click();
  await visible(false);
  await page.waitForTimeout(1300);
  await visible(true);
  await expect(saved).toBeVisible();
  await expect(note).toHaveCount(0);
  await reopen();
  await expect(tab('验收看板')).toHaveAttribute('aria-selected','true');
  await expect(saved).toHaveCount(0);
  await button('验收记录').click();
  for(const text of ['写到一半的证据','切走时才存完'])await expect(page.getByText(text,{exact:true})).toHaveCount(1);
  await unchanged('统一待办 · 验收记录');
  await button('返回列表').click();

  await tab('全部').click();
  await row('检查通知的送达时间').click();
  await button('派发给 Agent').click();
  await page.getByPlaceholder('派发内容').fill('改写到一半的内容');
  await page.getByRole('button',{name:/^本机 · /}).click();
  await expect(button('确认发送给 Agent')).toBeEnabled();
  await unchanged('统一待办 · 改过的派发内容和选好的会话');

  await go('Prod 发布');
  await tab('待发布').click();
  await button('再显示 30 条').click();
  await scroll('prod',1100);
  await unchanged('Prod 发布 · 展开的清单和位置');
  await button('缺陷修复').click();
  await page.getByRole('textbox',{name:'搜索',exact:true}).filter({visible:true}).fill('练习');
  await unchanged('Prod 发布 · 分类和搜索');
  await tab('发布记录').click();
  await button('展开全文').click();
  await scroll('prod',300);
  await unchanged('Prod 发布 · 展开的决定单和位置');
  await button('准备下一次发布').click();
  await button('开发服务器').click();
  await unchanged('Prod 发布 · 新建会话选好的设备',false);
  await tab('已有会话').click();
  await button('选择会话').first().click();
  await expect(button('确认发送给 Agent')).toBeEnabled();
  await unchanged('Prod 发布 · 选好的已有会话');

  await go('每日检查');
  await button('虚拟学员巡检，看近 7 天').click();
  await scroll('daily',90);
  await unchanged('每日检查 · 正在看的检查项和位置');
  // 切走时没显示的页面，回来再打开也还在。
  await go('Prod 发布');
  await expect(button('确认发送给 Agent')).toBeEnabled();
  await go('统一待办');
  await expect(page.getByPlaceholder('派发内容')).toHaveValue('改写到一半的内容');
  expect(errors).toEqual([]);
  console.log('统一待办、Prod 发布和每日检查切走再回来保持原样');
}finally{await page.close();await browser.close();}
