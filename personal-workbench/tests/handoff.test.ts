import test from 'node:test';
import assert from 'node:assert/strict';
import {parseHandoff} from '../shared/handoff';
const base={status:'delivered',headline:'笔记格式已定为 Markdown，文件已创建',request:'在这个目录建一份笔记',done:[{text:'创建 notes.md',verified:true,evidence:'ls notes.md'}],notDone:[],decisions:[],actions:[]};
const decision={question:'笔记用什么格式？',context:'只影响新文件，不改已有文件。',options:[{label:'A',action:'Markdown',cost:'无',risk:'原文有符号'},{label:'B',action:'纯文本',cost:'无',risk:'无标题层级'}],recommend:'A',reason:'便于渲染',ifNoReply:'不创建文件'};
test('accepts a well-formed delivered card',()=>{assert.equal(parseHandoff(base).ok,true);});
test('rejects decisions hidden in delivered',()=>{const r=parseHandoff({...base,decisions:[decision]});assert.equal(r.ok,false);assert.match((r as {problems:string[]}).problems[0],/decide/);});
test('rejects verified without evidence',()=>{const r=parseHandoff({...base,done:[{text:'跑了测试',verified:true}]});assert.equal(r.ok,false);});
test('rejects recommend outside options',()=>{const r=parseHandoff({...base,status:'decide',decisions:[{...decision,recommend:'C'}]});assert.equal(r.ok,false);});
test('requires nextUpdateBy for progress',()=>{assert.equal(parseHandoff({...base,status:'progress'}).ok,false);assert.equal(parseHandoff({...base,status:'progress',nextUpdateBy:'2026-12-08T12:00:00+08:00'}).ok,true);});
test('rejects English-dominant headline',()=>{assert.equal(parseHandoff({...base,headline:'Notes file created as markdown 已完成'}).ok,false);});

import {mkdtemp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {extractJson,forkCommand,parseForkOutput} from '../server/fork-card';
import {spawnSync} from 'node:child_process';
import {writeFileSync} from 'node:fs';
import {HandoffStore} from '../server/handoff-store';
test('extractJson tolerates prose and code fences',()=>{assert.deepEqual(extractJson('好的：\n```json\n{"a":1}\n```'),{a:1});assert.equal(extractJson('没有 JSON'),null);});
test('store keeps the latest cards per agent and counts coverage',async()=>{
 const store=new HandoffStore(join(await mkdtemp(join(tmpdir(),'handoff-')),'h.json'));
 const card=parseHandoff(base);assert.ok(card.ok);
 for(let i=0;i<7;i++)await store.add({agentId:'a',turnId:`t${i}`,at:'2026-12-08T10:00:00Z',source:i%2?'fork':'tool',provider:'claude',card:card.card});
 await store.miss('2026-12-08T11:00:00Z');
 const got=await store.read(['a','b']);assert.equal(got.a.length,5);assert.equal(got.a[0].turnId,'t6');assert.deepEqual(got.b,[]);
 assert.deepEqual((await store.coverage())['2026-12-08'],{tool:4,fork:3,none:1});
});

test('fork commands stay read-only and resume the original session',()=>{
 const bins={claude:'claude',codex:'codex'};
 const c=forkCommand({provider:'claude',sessionId:'s1',model:'claude-opus-5-5',cwd:'/tmp'},bins)!;
 assert.deepEqual(c.args.slice(0,4),['-p','--resume','s1','--fork-session']);assert.ok(c.args.includes('--no-session-persistence'));assert.equal(c.args[c.args.indexOf('--tools')+1],'');assert.match(c.args[c.args.indexOf('--settings')+1],/disableAllHooks/);
 const x=forkCommand({provider:'codex',sessionId:'t1',model:null,cwd:'/tmp'},bins)!;
 assert.deepEqual(x.args.slice(0,2),['exec','fork']);assert.ok(x.args.includes('sandbox_mode="read-only"'));assert.ok(x.args.includes('t1'));
 assert.equal(forkCommand({provider:'pi',sessionId:'p',model:null,cwd:'/tmp'},bins),null);
});
test('fork output parsing for both providers',()=>{
 assert.deepEqual(parseForkOutput('claude',JSON.stringify({structured_output:{a:1}})),{a:1});
 assert.deepEqual(parseForkOutput('claude',JSON.stringify({result:'好的 {"a":2}'})),{a:2});
 assert.deepEqual(parseForkOutput('codex',['{"type":"thread.started"}',JSON.stringify({type:'item.completed',item:{type:'agent_message',text:'{"a":3}'}})].join('\n')),{a:3});
 assert.equal(parseForkOutput('codex','not json'),null);
});
test('stop hook blocks once, passes with a card, ignores other sessions',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'gate-')),hook=join(import.meta.dirname,'..','bin','handoff-gate.py');
 const run=(env:Record<string,string>,input:object)=>spawnSync(hook,{input:JSON.stringify(input),env:{...process.env,...env},encoding:'utf8'}).stdout;
 const env={PASEO_HANDOFF_AGENT:'agent-1',PASEO_HANDOFF_GATE_DIR:dir};
 assert.equal(run({PASEO_HANDOFF_AGENT:'',PASEO_HANDOFF_GATE_DIR:''},{stop_hook_active:false}),'');
 assert.match(run(env,{stop_hook_active:false}),/"decision": "block"/);
 assert.equal(run(env,{stop_hook_active:true}),'');
 writeFileSync(join(dir,'agent-1.ok'),'x');assert.equal(run(env,{stop_hook_active:false}),'');
});

import {applyHandoffs,buildQueue,isFresh,kindOf,kinds,queueGroup,stateLabel} from '../shared/handoff-view';
import {priorityOf} from '../shared/priority';
import type {Task} from '../shared/model';
import type {HandoffEntry} from '../shared/handoff';
const baseTask=(over:Partial<Task>={}):Task=>({id:'a1',title:'任务',workspace:'/w',provider:'claude',status:'idle',updatedAt:'2026-12-08T10:00:00.000Z',revision:'r',version:0,bucket:'unknown',reason:'未识别明确收尾状态',summary:'旧摘要',reply:'',source:'',warning:'',annotation:{} as Task['annotation'],...over});
const entry=(status:HandoffEntry['card']['status'],at='2026-12-08T10:00:05.000Z',extra:Partial<HandoffEntry['card']>={}):HandoffEntry=>({agentId:'a1',turnId:null,at,source:'tool',provider:'claude',card:{status,headline:'一句话结果',request:'要做的事',done:[],notDone:[],decisions:[],actions:[],parked:[],terms:[],carryOver:[],...extra}});
const key=JSON.stringify(['','a1']);
test('fresh cards decide the bucket; stale or running ones do not',()=>{
 assert.equal(isFresh(entry('decide'),baseTask()),true);
 assert.equal(isFresh(entry('decide'),baseTask({status:'running'})),false);
 assert.equal(isFresh(entry('decide','2026-12-08T09:00:00.000Z'),baseTask()),false);
 const [fresh]=applyHandoffs([baseTask()],{[key]:entry('decide')});
 assert.equal(fresh.bucket,'decision');assert.equal(fresh.summary,'一句话结果');assert.equal(fresh.handoffFresh,true);
 const [old]=applyHandoffs([baseTask()],{[key]:entry('decide','2026-12-08T09:00:00.000Z')});
 assert.equal(old.bucket,'unknown');assert.equal(old.handoffFresh,false);assert.ok(old.handoff);
 const [host]=applyHandoffs([baseTask({bucket:'decision',reason:'Paseo 正在等待权限处理，请在原会话决定'})],{[key]:entry('delivered')});
 assert.equal(host.bucket,'decision');
 assert.equal(host.handoffFresh,false);
 const [partial]=applyHandoffs([baseTask()],{[key]:entry('delivered',undefined,{notDone:[{text:'目标未验收',why:'待环境恢复'}]})});
 assert.equal(kindOf(partial),'other');
 assert.equal(stateLabel(partial),'未完成');
});
test('queue groups by what the user must do, longest wait first',()=>{
 const now=Date.parse('2026-12-10T00:00:00.000Z');
 const overdue=applyHandoffs([baseTask({id:'a1'})],{[key]:entry('progress',undefined,{nextUpdateBy:'2026-12-08T12:00:00.000Z'})})[0];
 assert.equal(queueGroup(overdue,now),'overdue');
 const notDue=applyHandoffs([baseTask()],{[key]:entry('progress',undefined,{nextUpdateBy:'2026-12-11T12:00:00.000Z'})})[0];
 assert.equal(queueGroup(notDue,now),null);
 const discussion=applyHandoffs([baseTask()],{[key]:entry('discussion')})[0];
 assert.equal(queueGroup(discussion,now),null);
 assert.equal(kindOf(discussion,now),'other');
 assert.equal(queueGroup(discussion,Date.parse('2026-12-08T11:00:00.000Z')),null);
 const [legacy]=applyHandoffs([baseTask()],{[key]:entry('discussion',undefined,{actions:[{step:'在手机确认',whyYou:'设备只在本人手中'}]})});
 assert.equal(queueGroup(legacy,now),'act');
 assert.equal(stateLabel(legacy),'待你操作');
 assert.equal(queueGroup(baseTask({bucket:'review'}),now),'release');
 assert.equal(queueGroup(baseTask({bucket:'decision',stale:true}),now),null);
 const groups=buildQueue([baseTask({id:'new',bucket:'decision',updatedAt:'2026-12-09T00:00:00.000Z'}),baseTask({id:'old',bucket:'decision',updatedAt:'2026-12-01T00:00:00.000Z'}),baseTask({id:'run',bucket:'running'})],now);
 assert.deepEqual(groups.find(g=>g.group==='decide')!.tasks.map(t=>t.id),['old','new']);
 assert.equal(groups.reduce((n,g)=>n+g.tasks.length,0),2);
});
test('四条旧复测问题不会把生产中断挤出首页，普通操作和常规决定都保留',()=>{
 const now=Date.parse('2026-12-10T00:00:00.000Z');
 const old=['复测导出功能用哪个测试账号？','能否在原预算内继续复测？','手机端复测用哪个测试账号？','可否重跑一次已授权的回归测试？']
  .map((summary,i)=>baseTask({summary,id:'old-'+i,bucket:'decision'}));
 const regular=baseTask({id:'regular',bucket:'decision',summary:'生产验收是否允许给测试账号提额？'});
 const incident=baseTask({id:'incident',bucket:'action',updatedAt:new Date(now).toISOString(),summary:'生产支付中断，是否批准回退？'});
 const groups=buildQueue([...old,regular,incident],now);
 assert.deepEqual(groups.flatMap(g=>g.tasks.map(t=>t.id)),['incident','regular','old-0','old-1','old-2','old-3']);
 assert.equal(new Set(groups.map(g=>g.key)).size,groups.length);
 assert.equal(priorityOf({...incident,summary:'生产支付中断已恢复，待复盘'},now),'normal');
 assert.equal(priorityOf({...old[0],reason:'Paseo 正在等待权限处理'},now),'normal');
});
test('影响和时限字段可选，按时区比较明确期限，过期卡片不提高优先级',()=>{
 const now=Date.parse('2026-12-10T00:00:00.000Z');
 const reason='到期后错过本次窗口',dueBy='2026-12-10T09:00:00+08:00';
 assert.equal(parseHandoff({...base,attention:{impact:'normal',reason,dueBy}}).ok,true);
 assert.equal(parseHandoff({...base,attention:{impact:'normal',reason,dueBy:'2026-12-10T09:00:00'}}).ok,false);
 const act=(id:string,dueBy:string)=>({...baseTask(),id,bucket:'action' as const,handoffFresh:true,handoff:entry('act',undefined,{attention:{impact:'normal',reason,dueBy}})});
 const soon=act('soon',dueBy),past=act('past','2026-12-09T23:59:59Z');
 const critical={...soon,id:'critical',handoff:entry('act',undefined,{attention:{impact:'critical',reason:'全体用户无法下单'}})};
 const overdue={...soon,id:'missed',bucket:'running' as const,handoff:entry('progress',undefined,{nextUpdateBy:new Date(now).toISOString()})};
 assert.equal(priorityOf(soon,now-1),'normal');
 assert.equal(priorityOf(soon,now),'urgent');
 assert.equal(priorityOf(critical,now),'critical');
 assert.equal(priorityOf({...critical,handoffFresh:false},now),'normal');
 assert.equal(priorityOf({...critical,reason:'Paseo 正在等待权限处理'},now),'normal');
 assert.deepEqual(buildQueue([baseTask({bucket:'decision'}),soon,overdue,critical,past],now).flatMap(g=>g.tasks.map(t=>t.id)),['critical','past','soon','missed','a1']);
 assert.equal(queueGroup({...overdue,bucket:'decision',reason:'Paseo 正在等待权限处理'},now),'decide');
});
test('每个会话只归一类，五类相加就是全部；离线会话不算在等你',()=>{
 const now=Date.parse('2026-12-10T00:00:00.000Z');
 assert.deepEqual((['decision','action','blocked','review','running','unknown','accepted'] as const).map(bucket=>kindOf(baseTask({bucket}),now)),['needs','needs','needs','release','running','other','other']);
 assert.equal(kindOf(baseTask({bucket:'decision',stale:true}),now),'other');
 assert.equal(kindOf(baseTask({bucket:'running',stale:true}),now),'other');
 assert.deepEqual([...kinds],['needs','release','running','other','auto']);
});
test('重新打开时用缓存核对期间，旧状态仍归在原来的分页，清单不会先空一下',()=>{
 const now=Date.parse('2026-12-10T00:00:00.000Z'),cached=baseTask({bucket:'decision',stale:true}),live=baseTask({id:'run',bucket:'running',stale:true});
 assert.equal(kindOf(cached,now,true),'needs');assert.equal(kindOf(live,now,true),'running');
 const count=(checking:boolean)=>buildQueue([cached],now,()=>checking).reduce((n,g)=>n+g.tasks.length,0);
 assert.equal(count(true),1);assert.equal(count(false),0);
});
test('状态词以交接卡为准，没有卡时用会话状态',()=>{
 assert.equal(stateLabel(applyHandoffs([baseTask()],{[key]:entry('discussion')})[0]),'讨论');
 assert.equal(stateLabel(applyHandoffs([baseTask()],{[key]:entry('delivered')})[0]),'已交付');
 assert.equal(stateLabel(baseTask({bucket:'review'})),'已交付');assert.equal(stateLabel(baseTask({bucket:'running'})),'进行中');
});

import {canArchiveAfter} from '../shared/handoff';
test('收尾归档 archives only when the card leaves nothing for the user',()=>{
 assert.equal(canArchiveAfter(entry('delivered').card),true);
 assert.equal(canArchiveAfter(entry('discussion').card),true);
 assert.equal(canArchiveAfter(entry('decide').card),false);
 assert.equal(canArchiveAfter(entry('blocked').card),false);
 assert.equal(canArchiveAfter(entry('delivered',undefined,{actions:[{step:'登录',whyYou:'需要本人账号'}]}).card),false);
});

import {reviewRoutine} from '../shared/priority';
import {projectSignal,projectSignalLabel} from '../shared/project-signal';
test('日常测试先自查，不把有时限、超额或授权范围不明的请示当作已批准',()=>{
 const question='导出复测用哪个测试账号？';
 const card=entry('decide',undefined,{decisions:[{...decision,question}]}).card;
 assert.equal(reviewRoutine(card),true);
 for(const context of ['已核对登记账号，均失效','需要提额','生产回退','现有授权未覆盖','需要真人账号']){
  assert.equal(reviewRoutine({...card,decisions:[{...decision,question,context}]}),false);
 }
 assert.equal(reviewRoutine({...card,attention:{impact:'normal',reason:'截止前需要确认'}}),false);
 assert.equal(reviewRoutine({...card,decisions:[...card.decisions,decision]}),false);
});
test('项目按当前需关注的问题排序，旧数据不代表推进中',()=>{
 const now=Date.now();
 const label=(task:Task)=>projectSignalLabel(projectSignal(task,kindOf(task,now),now))[0];
 assert.equal(label(baseTask({bucket:'decision',summary:'生产支付中断'})),'优先处理');
 assert.equal(label(baseTask({bucket:'blocked'})),'有阻塞');
 assert.equal(label(baseTask({bucket:'running',stale:true})),'待同步');
 assert.equal(label(baseTask({bucket:'running'})),'推进中');
 assert.equal(label(baseTask({bucket:'review',handoffFresh:true,handoff:entry('delivered',undefined,{parked:[{item:'复查',condition:'上线后'}]})})),'有待跟进');
});

import {recheckTime} from '../shared/priority';
test('跨日的相对时间和逾期决定应重新核对，不给过期推荐快捷草稿',()=>{
 const now=Date.now(),at=new Date(now).toISOString(),old=new Date(now-48*3600000).toISOString();
 const card=entry('decide',at,{decisions:[{...decision,question:'今晚更新吗？'}]}).card;
 assert.equal(recheckTime(card,at,now),false);
 assert.equal(recheckTime(card,old,now),true);
 assert.equal(recheckTime({...card,decisions:[decision]},old,now),false);
 assert.equal(recheckTime({...card,attention:{impact:'normal',reason:'截止时间已过',dueBy:old}},at,now),true);
});

import {registerHandoff} from '../server/handoff';
import {rm} from 'node:fs/promises';
test('交接工具同一轮只退回核对一次，保留确需本人决定的问题，历史同题只作提示',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'workbench-review-'));
 const hooks=new Map<string,(event:unknown,ctx?:unknown)=>Promise<unknown>>();
 const noop=()=>{};
 const service=registerHandoff({
  registerSettings:()=>({read:async()=>({status:'empty'}),subscribe:()=>noop}),
  addHook:(name:string,handler:(event:unknown,ctx?:unknown)=>Promise<unknown>)=>{hooks.set(name,handler);return noop;},
 } as unknown as Parameters<typeof registerHandoff>[0],dir,noop);
 t.after(async()=>{service.close();await rm(dir,{recursive:true,force:true});});
 const agent={id:'a1',provider:'codex'};
 const open=await hooks.get('agent.open.before')!({request:{agentId:agent.id,purpose:'interactive',labels:{},tools:[]}}) as {
  tools:{execute:(card:unknown,ctx:{agent:typeof agent})=>Promise<{text:string;isError?:boolean}>}[]
 };
 const submit=(question:string)=>open.tools[0].execute({...base,status:'decide',decisions:[{...decision,question}]},{agent});
 const ask='本地复测用哪个测试账号？';
 await hooks.get('agent.turn.before')!({agent});
 assert.equal((await submit(ask)).isError,true);
 assert.equal((await submit(ask)).isError,undefined);
 await hooks.get('agent.turn.after')!({agent,turnId:'1',outcome:{kind:'completed'}},{});
 const saved=(await service.store.read(['a1'])).a1[0].card;
 assert.equal(saved.decisions[0].question,ask);
 await hooks.get('agent.turn.before')!({agent});
 assert.match((await submit(ask)).text,/曾问过相同问题/);
 await hooks.get('agent.turn.before')!({agent});
 assert.equal((await submit('是否同意本次生产回退？')).isError,undefined);
});
