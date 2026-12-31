import assert from 'node:assert/strict';
import test from 'node:test';
import {emptyAnnotation,type Task} from '../shared/model';
import type {Handoff} from '../shared/handoff';
import {briefVisit,collectBrief} from '../shared/return-brief';

const h=3600_000,now=Date.UTC(2027,0,1,10),iso=(ms:number)=>new Date(ms).toISOString();
function session(id:string,extra:Partial<Handoff>={},over:Partial<Task>={}):Task{
 const card:Handoff={status:'delivered',headline:'导出已修复',request:'修复订单导出',done:[],notDone:[],decisions:[],actions:[],parked:[],terms:[],carryOver:[],...extra};
 const updatedAt=over.updatedAt??iso(now-h);
 return {id,title:'排查问题',workspace:'/repo',provider:'codex',status:'idle',updatedAt,revision:'1',version:1,
  bucket:'review',reason:'交接卡',summary:card.headline,reply:'',source:'',warning:'',annotation:emptyAnnotation(),
  handoff:{card,agentId:id,turnId:null,at:updatedAt,source:'tool',provider:'codex'},handoffFresh:true,...over};
}

test('首次只看最近一天的新交付，防止把会话交付当成业务验收',()=>{
 const evidence={text:'有附件',evidence:'report.md',verified:true};
 const tasks=[session('old',{},{updatedAt:iso(now-25*h)}),session('fresh',{done:[evidence]}),
  session('plain'),session('partial',{done:[evidence,{text:'另有结果',verified:false}]}),
  session('accepted',{},{bucket:'accepted'}),session('discuss',{status:'discussion'}),
  session('stale',{},{stale:true}),session('repeat',{},{repeated:true}),session('approval',{},{bucket:'decision'})];
 const {results}=collectBrief(tasks,now,null);
 assert.deepEqual(results.map(r=>[r.task.id,r.label]),[['fresh','有证据'],['plain','仅自述'],['partial','部分有证据'],['accepted','已验收']]);
 assert.equal(results[0].goal,'修复订单导出');
 assert.equal(results[0].detail,'导出已修复');
 assert.deepEqual(collectBrief(tasks,now,now-h).results,[]);
 assert.equal(collectBrief(tasks,now,now-26*h).results.at(-1)?.task.id,'old');
});

test('保留跨次查看的风险和到期条件，跳过重复决定与过时卡片',()=>{
 const recent={status:'progress' as const,nextUpdateBy:iso(now-h/2)};
 const late=session('late',recent,{bucket:'running'});
 const upcoming=session('upcoming',{...recent,nextUpdateBy:iso(now+h)},{bucket:'running'});
 const old=session('old',{status:'blocked',notDone:[{text:'演练未完成',why:'等维护结束'}]},{bucket:'blocked',updatedAt:iso(now-72*h)});
 const stale=session('obsolete',recent,{bucket:'running',handoffFresh:false});
 const parked=session('park',{parked:[
  {item:'确认转化',condition:'发布后',reviewBy:'2027-01-05'},
  {item:'查新样本',condition:'收集完成'},
  {item:'复查失败量',condition:'有反馈',reviewBy:'2026-12-31'},
  {item:'验证',condition:'排期确定',reviewBy:'2027-02-30'}
 ]});
 const notDue=session('undated',{...recent,nextUpdateBy:'未约定'},{bucket:'running'});
 const {risks,follow,results}=collectBrief([old,late,upcoming,stale,parked,notDue],now,now-100);
 assert.deepEqual(results,[]);
 assert.deepEqual(risks.map(r=>r.label),['超时未汇报','未完成']);
 assert.match(risks[1].detail,/等维护结束/);
 assert.deepEqual(follow.map(r=>r.label),['2026-12-31 复查','约定汇报','2027-01-05 复查','等条件','等条件']);
 assert.match(follow[0].detail,/有反馈/);
});

test('同一轮查看中刷新和切页不吞变化，持久化只写时间',()=>{
 let saved:string|null=null;
 const store={getItem:()=>saved,setItem:(_key:string,s:string)=>{saved=s;}};
 assert.equal(briefVisit(store,now).since,null);
 assert.equal(saved,null);
 assert.equal(briefVisit(store,now,true).since,null);
 assert.equal(briefVisit(store,now+30_000,true).since,null);
 assert.equal(briefVisit(store,now+h,true).since,now+30_000);
 assert.equal(briefVisit(store,now+h+1000,true).since,now+30_000);
 assert.deepEqual(JSON.parse(saved!),{since:now+30_000,seen:now+h+1000});
 assert.equal(briefVisit(store,now+2*h).since,now+h+1000);
});

test('首次、无权限、损坏记录和本地时钟回拨会回退最近一天',()=>{
 const fail=()=>{throw new Error('不可用');};
 assert.equal(briefVisit(undefined,now,true).since,null);
 assert.equal(briefVisit({getItem:fail,setItem:fail},now,true).since,null);
 const readOnly={getItem:()=>JSON.stringify({since:now-2*h,seen:now-h}),setItem:fail};
 assert.equal(briefVisit(readOnly,now,true).since,null);
 for(const raw of ['{}','x','null',JSON.stringify({seen:now+h,since:now-h})]){
  assert.equal(briefVisit({getItem:()=>raw,setItem:fail},now).since,null);
 }
});

test('自动巡检成功不挤占交付，旧故障已恢复不反复出现，跨设备单列',()=>{
 const auto='日报';
 const blocked={status:'blocked' as const,notDone:[{text:'缺数据',why:'缺少样本'}]};
 const recent=session('ok',{},{auto,hostId:'A'});
 const old=session('old',blocked,{auto,hostId:'A',bucket:'blocked',updatedAt:iso(now-2*h)});
 const other=session('other',blocked,{auto,hostId:'B',bucket:'blocked'});
 const {risks,results}=collectBrief([old,recent,other],now,null);
 assert.deepEqual(risks.map(r=>r.task.id),['other']);
 assert.deepEqual(results,[]);
});

test('单列决策卡上的复查条件，不重复列出决定，宿主报错不使用上轮卡片',()=>{
 const decision=session('decision',{status:'decide',parked:[{item:'查失败率',condition:'发布后'}]},{bucket:'decision'});
 const error=session('error',{status:'delivered',parked:[{item:'不应出现',condition:'上周'}]},{bucket:'blocked',status:'error',reason:'Paseo 报告执行错误'});
 const due=session('due',{status:'progress',nextUpdateBy:iso(now)},{bucket:'running'});
 const {risks,follow,results}=collectBrief([decision,error,due],now,null);
 assert.deepEqual(follow.map(r=>r.detail),['查失败率 · 发布后']);
 assert.deepEqual(risks.map(r=>r.task.id),['due','error']);
 assert.equal(risks[1].detail,'Paseo 报告执行错误');
 assert.deepEqual(results,[]);
});

test('在不同主机打开工作台时互不推进查看时间',()=>{
 const saved=new Map<string,string>();
 const store={getItem:(k:string)=>saved.get(k)??null,setItem:(k:string,v:string)=>{saved.set(k,v);}};
 briefVisit(store,now,true,'a');
 assert.equal(briefVisit(store,now+h,true,'b').since,null);
 assert.equal(briefVisit(store,now+2*h,true,'a').since,now);
});
