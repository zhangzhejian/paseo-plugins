import {taskKey} from './fleet';
import type {Task} from './model';
import {when} from './time';

const DAY=24*3600_000;
const VISIT_GAP=15*60_000;
const VISIT_KEY='personal-workbench.return-brief.v1';
type Visit={since:number|null;seen:number};
type LocalTimes=Pick<Storage,'getItem'|'setItem'>;

/** 一次查看期间保留同一条起点。短暂切到会话或重载插件后，刚看到的变化仍在。 */
export function briefVisit(store:LocalTimes|undefined,now:number,save=false,scope=''):Visit{
 const key=VISIT_KEY+':'+scope;
 const initial:Visit={since:null,seen:now};
 if(!store)return initial;
 try{
  let previous:Visit|null=null;
  try{previous=JSON.parse(store.getItem(key)??'null');}catch{}
  const valid=(t:unknown):t is number=>typeof t==='number'&&Number.isSafeInteger(t)&&t>0&&t<=now;
  const visit={...initial};
  if(previous&&valid(previous.seen)&&(previous.since===null||valid(previous.since)&&previous.since<=previous.seen)){
   visit.since=now-previous.seen<VISIT_GAP?previous.since:previous.seen;
  }
  if(save)store.setItem(key,JSON.stringify(visit));
  return visit;
 }catch{return initial;}
}

export type BriefRow={key:string;task:Task;goal:string;detail:string;label:string;at:number};
export type BriefSections={results:BriefRow[];risks:BriefRow[];follow:BriefRow[]};

/** 复查日按本机日历日比较。格式不合法时仍保留条件，不推断日期。 */
function reviewDay(day?:string){
 if(!day||!/^\d{4}-\d\d-\d\d$/.test(day))return;
 const date=new Date(day+'T00:00:00');
 if(Number.isFinite(+date)&&date.getDate()===Number(day.slice(-2)))return +date;
}

/** 汇总只看每组最新一次，以免已经恢复的旧故障反复出现。不同告警分别保留。 */
export function latestRuns(tasks:Task[]){
 const latest=new Map<string,Task>();
 const series=(t:Task)=>JSON.stringify([t.hostId,t.project,t.auto]);
 for(const task of tasks){
  if(!task.auto||task.auto==='告警分析'||task.stale||task.repeated)continue;
  const id=series(task),previous=latest.get(id);
  if(!previous||previous.updatedAt<task.updatedAt)latest.set(id,task);
 }
 return (task:Task)=>!task.repeated&&(!task.auto||task.auto==='告警分析'||latest.get(series(task))===task);
}

/** 只读每个在线会话的当前状态。交付看时间窗口，仍然卡住和有复查条件的事项跨窗口保留。 */
export function collectBrief(tasks:Task[],now:number,since:number|null):BriefSections{
 const sections:BriefSections={results:[],risks:[],follow:[]};
 const start=since??now-DAY,isCurrent=latestRuns(tasks);
 for(const task of tasks){
  if(task.stale||!isCurrent(task))continue;
  const entry=task.handoffFresh&&!/^(Paseo|宿主)/.test(task.reason)?task.handoff:undefined,card=entry?.card;
  const key=taskKey(task),updated=Date.parse(task.updatedAt);
  const at=entry?Date.parse(entry.at):updated;
  const goal=task.annotation.goal||task.auto||task.taskTitle||card?.request||task.title;
  const row={key,task,goal,at:Number.isFinite(at)?at:0};
  const result=task.summary&&task.summary!==task.reason?task.summary:task.reason;
  const blocked=task.bucket==='blocked';
  // 同一张卡可以同时记录已交付的结果和多个待复查的条件。这里只展示约定，不调度任务。
  card?.parked.forEach((x,i)=>{
   const date=reviewDay(x.reviewBy);
   const label=date===undefined?'等条件':`${x.reviewBy} 复查`;
   sections.follow.push({...row,key:`${key}/${i}`,at:date??Infinity,label,detail:`${x.item} · ${x.condition}`});
  });
  if(task.bucket==='decision'||task.bucket==='action'||card?.status==='decide'||card?.status==='act'||card?.actions.length||card?.decisions.length)continue;
  if(blocked||card?.status==='blocked'||card?.status==='delivered'&&card.notDone.length){
   const missing=card?.notDone[0];
   const detail=blocked&&task.status==='error'?task.reason:missing?`${missing.text} · ${missing.why}`:card?.headline||result;
   sections.risks.push({...row,label:'未完成',detail});
  }else if(card?.status==='progress'){
   const deadline=Date.parse(card.nextUpdateBy??'');
   if(Number.isFinite(deadline)){
    const late=deadline<=now;
    const label=late?'超时未汇报':'约定汇报';
    const detail=`${when(card.nextUpdateBy!)} 前 · ${card.headline}`;
    (late?sections.risks:sections.follow).push({...row,at:deadline,label,detail});
   }
  }else if(!task.auto&&at>start&&card?.status!=='discussion'&&(task.bucket==='review'||task.bucket==='accepted')){
   const evidence=card?.done.filter(d=>d.verified&&d.evidence?.trim()).length??0;
   const label=task.bucket==='accepted'?'已验收':!evidence?'仅自述':evidence===card?.done.length?'有证据':'部分有证据';
   const detail=task.annotation.result||card?.headline||result;
   sections.results.push({...row,label,detail});
  }
 }
 sections.results.sort((a,b)=>b.at-a.at);
 sections.risks.sort((a,b)=>Number(b.label==='超时未汇报')-Number(a.label==='超时未汇报')||b.at-a.at);
 sections.follow.sort((a,b)=>a.at-b.at);
 return sections;
}
