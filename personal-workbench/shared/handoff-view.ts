import type {HandoffEntry} from './handoff';
import {taskKey} from './fleet';
import {asks,isFresh} from './pick-sessions';
import {deadlineOf,priorities,priorityOf,type Priority} from './priority';
export {isFresh};
import {labels,type Bucket,type Task} from './model';

const cardBuckets:Record<HandoffEntry['card']['status'],Bucket>={decide:'decision',act:'action',blocked:'blocked',progress:'running',delivered:'review',discussion:'unknown'};
export const statusLabels:Record<HandoffEntry['card']['status'],string>={decide:'待你决定',act:'待你操作',blocked:'未完成',progress:'进行中',delivered:'已交付',discussion:'讨论'};

/**
 * Attach each task's latest card. A fresh card decides the bucket and the one-line result,
 * except when the host itself reports a pending permission or an error.
 */
export function applyHandoffs(tasks:Task[],cards:Record<string,HandoffEntry|undefined>):Task[]{
 return tasks.map(task=>{
  const entry=cards[taskKey(task)];if(!entry)return task;
  const fresh=isFresh(entry,task),hostDriven=/^(Paseo|宿主)/.test(task.reason);
  if(!fresh||hostDriven||task.bucket==='accepted')return {...task,handoff:entry,handoffFresh:fresh&&!hostDriven};
  const card=entry.card;
  // 旧卡可能同时写了“讨论”或“进行中”和明确待办，不能让待办随讨论一起移到其他。
  const bucket:Bucket=asks(card)&&['discussion','progress','delivered'].includes(card.status)
   ?card.decisions.length?'decision':'action'
   :card.status==='delivered'&&card.notDone.length?'blocked':cardBuckets[card.status];
  return {...task,handoff:entry,handoffFresh:true,bucket,reason:`交接卡：${statusLabels[card.status]}`,summary:card.headline,card:[]};
 });
}

export type QueueGroup='decide'|'act'|'blocked'|'overdue'|'release';
export const queueLabels:Record<QueueGroup,string>={decide:'待你决定',act:'待你操作',blocked:'未完成',overdue:'超时未汇报',release:'已交付'};

/**
 * Which queue group a task belongs to, or null when it does not need the user.
 * `checking`: its device is re-reading a cached board, so the last known state still counts for that moment.
 * 自动任务只有真要用户决定或操作时才进来；重复报同一件事的旧运行不算。
 */
export function queueGroup(task:Task,now=Date.now(),checking=false):QueueGroup|null{
 if(task.stale&&!checking)return null;
 const card=task.handoffFresh?task.handoff?.card:undefined;
 if(task.repeated)return null;
 if(task.bucket==='decision')return 'decide';
 if(task.bucket==='action')return 'act';
 if(card?.status==='progress'&&task.bucket==='running'&&!task.auto)return deadlineOf(task)<=now?'overdue':null;
 // 没做完，但卡上没有要用户做的事：留在「其他」里看得到，不算在等用户。
 if(task.bucket==='blocked'){
  if(card&&!asks(card)&&['blocked','delivered'].includes(card.status))return null;
  if(!task.auto||card&&asks(card))return 'blocked';
 }
 if(task.auto)return null;
 if(card?.status==='discussion')return null;
 if(task.bucket==='review')return 'release';
 return null;
}

/** 每个会话只归一类，五类相加就是全部会话。分页的数量和指挥舱共用这一套。 */
export type Kind='needs'|'release'|'running'|'other'|'auto';
export const kinds:readonly Kind[]=['needs','release','running','other','auto'];
export const kindLabels:Record<Kind,string>={needs:'在等你',release:'已交付',running:'进行中',other:'其他',auto:'自动任务'};
export function kindOf(task:Task,now=Date.now(),checking=false):Kind{
 const group=queueGroup(task,now,checking);
 if(group)return group==='release'?'release':'needs';
 if(task.auto)return 'auto';
 return task.bucket==='running'&&(!task.stale||checking)?'running':'other';
}
/** 状态由交接卡决定时用卡上的词（例如“讨论”），否则用状态桶的词。 */
export const stateLabel=(task:Task)=>task.handoff&&task.reason.startsWith('交接卡：')&&task.bucket===cardBuckets[task.handoff.card.status]?statusLabels[task.handoff.card.status]:labels[task.bucket];

const prefixes:Record<Priority,string>={critical:'优先处理 · ',urgent:'临近或已到期 · ',normal:'',routine:'日常测试 · '};

/** 首页与收件箱共用顺序。先按影响和时限跨组排序，同一组内先到期、再等得久的靠前。 */
export function buildQueue(tasks:Task[],now=Date.now(),checking:(task:Task)=>boolean=()=>false){
 const groups=new Map<string,Task[]>();
 for(const task of tasks){
  const group=queueGroup(task,now,checking(task));
  if(!group)continue;
  const key=group==='release'?'release':priorityOf(task,now)+'-'+group;
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key)!.push(task);
 }
 const result:{key:string;group:QueueGroup;label:string;tasks:Task[]}[]=[];
 function append(key:string,group:QueueGroup,prefix=''){
  const list=groups.get(key);
  if(!list)return;
  list.sort((a,b)=>{
   const left=deadlineOf(a),right=deadlineOf(b);
   if(left!==right)return left-right;
   return a.updatedAt.localeCompare(b.updatedAt)||taskKey(a).localeCompare(taskKey(b));
  });
  result.push({key,group,label:prefix+queueLabels[group],tasks:list});
 }
 for(const priority of priorities){
  for(const group of ['decide','act','blocked','overdue'] as const){
   append(priority+'-'+group,group,group==='overdue'&&priority==='urgent'?'':prefixes[priority]);
  }
 }
 append('release','release');
 return result;
}
