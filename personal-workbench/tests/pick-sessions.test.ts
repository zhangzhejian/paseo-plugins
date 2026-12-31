import {test} from 'node:test';
import assert from 'node:assert/strict';
import {automation,pickSessions,SessionScan,RECENT,RUNS,type Entry} from '../shared/pick-sessions';
import {applyHandoffs,kindOf,queueGroup} from '../shared/handoff-view';
import type {HandoffEntry} from '../shared/handoff';
import type {Task} from '../shared/model';
const uuid='66215435-feea-5401-a063-4504988b1346';
const time=(minutesAgo:number)=>new Date(Date.parse('2026-12-31T00:00:00Z')-minutesAgo*60000).toISOString();
const entry=(id:string,ago:number,workspaceName='修工作台',over:object={}):Entry=>({agent:{id,title:'任务',status:'closed',updatedAt:time(ago),...over},project:{workspaceName}});
const step={step:'新建令牌',whyYou:'要你的账号'};
const card=(ago:number,status:HandoffEntry['card']['status'],actions=[step]):HandoffEntry[]=>[{agentId:'x',turnId:null,at:time(ago),source:'tool',provider:'codex',card:{status,headline:'结果',request:'要求',done:[],notDone:[],decisions:[],actions,parked:[],terms:[],carryOver:[]}}];
const ids=(list:ReturnType<typeof pickSessions>)=>list.map(x=>x.agent.id);

test('按工作区执行编号、告警标题和定时标签认出自动任务，不误伤人工会话',()=>{
 assert.equal(automation(entry('a',0,`Sentry 跟进 ${uuid}`)),'Sentry 跟进');
 assert.equal(automation(entry('a',0,'告警分析',{title:'告警分析：练习执行失败 [om_1]'})),'告警分析');
 assert.equal(automation(entry('a',0,'主目录',{title:'巡检',labels:{'paseo.schedule-id':'s1'}})),'巡检');
 assert.equal(automation(entry('a',0,'生产验收 · 全部 · 100 项')),undefined);
 assert.equal(automation(entry('a',0,'分析告警分析的质量')),undefined);
 assert.equal(automation({agent:entry('a',0).agent}),undefined);
});
test('大量定时运行挤不掉人工会话，每个自动任务只留最近几次',()=>{
 const evals=Array.from({length:300},(_,i)=>entry(`e${i}`,i*60,`体验评测 ${uuid}`));
 const people=Array.from({length:70},(_,i)=>entry(`p${i}`,i*200+1));
 const all=[...evals,...people].sort((a,b)=>b.agent.updatedAt.localeCompare(a.agent.updatedAt));
 const got=ids(pickSessions(all,{}));
 assert.deepEqual(got.filter(x=>x[0]==='e'),['e0','e1','e2'].slice(0,RUNS));
 assert.equal(got.filter(x=>x[0]==='p').length,RECENT);
});
test('很久以前等用户的人工会话仍会读出来并排在最前；卡片过期或没有要做的事就不算',()=>{
 const all=[...Array.from({length:RECENT},(_,i)=>entry(`p${i}`,i)),entry('ask',9000),entry('old-card',9001),entry('stuck',9002),entry('permission',9003,'x',{attentionReason:'permission'})];
 const got=ids(pickSessions(all,{ask:card(9000,'act'),'old-card':card(9999,'act'),stuck:card(9002,'blocked',[])}));
 assert.deepEqual(got.slice(0,2),['ask','permission']);
 assert.ok(!got.includes('old-card')&&!got.includes('stuck'));
});
test('同一个定时任务重复要求只留最近一次，较新的正常运行不会盖掉它；告警互不合并',()=>{
 const s=(id:string,ago:number)=>entry(id,ago,`Sentry 跟进 ${uuid}`),a=(id:string,ago:number)=>entry(id,ago,'告警分析',{title:`告警分析：${id}`});
 const got=pickSessions([s('ok',1),s('s1',2),s('s2',3),a('a1',4),a('a2',5),s('s3',6)],{ok:card(1,'delivered',[]),s1:card(2,'act'),s2:card(3,'act'),s3:card(6,'act'),a1:card(4,'act'),a2:card(5,'act')});
 assert.deepEqual(ids(got),['s1','a1','a2','ok','s2']);
 assert.deepEqual(got.filter(x=>x.repeated).map(x=>x.agent.id),['s2']);
});
test('在等你只收真要用户处理的；没做完但没有要做的事时，人工进其他、自动进自动任务',()=>{
 const now=Date.parse('2026-12-31T00:00:00Z');
 const task=(over:Partial<Task>):Task=>({id:'x',title:'任务',workspace:'/w',provider:'codex',status:'closed',updatedAt:time(1),revision:'r',version:0,bucket:'unknown',reason:'未识别',summary:'',reply:'',source:'',warning:'',annotation:{} as Task['annotation'],...over});
 const with_=(over:Partial<Task>,c?:HandoffEntry[])=>applyHandoffs([task(over)],{[JSON.stringify(['','x'])]:c?.[0]})[0];
 const kind=(over:Partial<Task>,c?:HandoffEntry[])=>kindOf(with_(over,c),now);
 assert.equal(kind({auto:'评测'},card(1,'blocked',[])),'auto');
 assert.equal(kind({},card(1,'blocked',[])),'other');
 assert.equal(queueGroup(with_({},card(1,'blocked')),now),'blocked');
 assert.equal(kind({auto:'评测'},card(1,'blocked')),'needs');
 assert.equal(kind({auto:'Sentry'},card(1,'act')),'needs');
 assert.equal(kind({auto:'Sentry',repeated:true},card(1,'act')),'auto');
 assert.equal(kind({auto:'日报'},card(1,'delivered',[])),'auto');
 assert.equal(kind({auto:'日报',status:'running',bucket:'running'}),'auto');
 // 没有卡、由 Paseo 报告出错的人工会话照旧提醒。
 assert.equal(kind({bucket:'blocked',reason:'Paseo 报告执行错误'}),'needs');
});
test('更早的会话不必每次重读；总数变化或满一分钟才重读，归档的不残留',async()=>{
 let now=1000,calls:number[]=[],all=Array.from({length:150},(_,i)=>entry(`p${i}`,i));
 const list=async({limit,cursor}:{limit:number;cursor?:string})=>{calls.push(limit);const from=Number(cursor??0),end=from+limit;return {entries:all.slice(from,end),pageInfo:{hasMore:end<all.length,nextCursor:String(end),totalCount:all.length}};};
 const scan=new SessionScan(()=>now);
 assert.equal((await scan.read(list)).entries.length,150);assert.equal(calls.length,2);
 await scan.read(list);assert.equal(calls.length,3);
 all=all.filter(e=>e.agent.id!=='p120');
 assert.ok(!(await scan.read(list)).entries.some(e=>e.agent.id==='p120'));assert.equal(calls.length,5);
 now+=60_000;await scan.read(list);assert.equal(calls.length,7);
});
