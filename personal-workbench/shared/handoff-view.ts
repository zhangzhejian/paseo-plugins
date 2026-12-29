import type {HandoffEntry} from './handoff';
import {taskKey} from './fleet';
import {labels,type Bucket,type Task} from './model';

/** Slack between the turn ending (card time) and the host's last update of the session. */
const FRESH_SLACK_MS=10*60*1000;
const cardBuckets:Record<HandoffEntry['card']['status'],Bucket>={decide:'decision',act:'action',blocked:'blocked',progress:'running',delivered:'review',discussion:'review'};
export const statusLabels:Record<HandoffEntry['card']['status'],string>={decide:'待你决定',act:'待你操作',blocked:'未完成',progress:'进行中',delivered:'已交付',discussion:'讨论'};

/** A card describes the latest turn only while no newer turn has started or ended without a card. */
export function isFresh(entry:HandoffEntry,task:Pick<Task,'status'|'updatedAt'>){
 if(['running','initializing'].includes(task.status))return false;
 const at=Date.parse(entry.at),updated=Date.parse(task.updatedAt);
 return Number.isFinite(at)&&(!Number.isFinite(updated)||at>=updated-FRESH_SLACK_MS);
}

/**
 * Attach each task's latest card. A fresh card decides the bucket and the one-line result,
 * except when the host itself reports a pending permission or an error.
 */
export function applyHandoffs(tasks:Task[],cards:Record<string,HandoffEntry|undefined>):Task[]{
 return tasks.map(task=>{
  const entry=cards[taskKey(task)];if(!entry)return task;
  const fresh=isFresh(entry,task),hostDriven=/^(Paseo|宿主)/.test(task.reason);
  if(!fresh||hostDriven||task.bucket==='accepted')return {...task,handoff:entry,handoffFresh:fresh};
  return {...task,handoff:entry,handoffFresh:true,bucket:cardBuckets[entry.card.status],reason:`交接卡：${statusLabels[entry.card.status]}`,summary:entry.card.headline,card:[]};
 });
}

export type QueueGroup='decide'|'act'|'blocked'|'overdue'|'release';
export const queueLabels:Record<QueueGroup,string>={decide:'待你决定',act:'待你操作',blocked:'未完成',overdue:'超时未汇报',release:'已交付'};
const DAY=24*3600*1000;

/**
 * Which queue group a task belongs to, or null when it does not need the user.
 * `checking`: its device is re-reading a cached board, so the last known state still counts for that moment.
 */
export function queueGroup(task:Task,now=Date.now(),checking=false):QueueGroup|null{
 if(task.stale&&!checking)return null;
 const card=task.handoffFresh?task.handoff?.card:undefined;
 if(card?.status==='progress'){const due=Date.parse(card.nextUpdateBy??'');return Number.isFinite(due)&&due<now?'overdue':null;}
 if(task.bucket==='decision')return 'decide';
 if(task.bucket==='action')return 'act';
 if(task.bucket==='blocked')return 'blocked';
 if(card?.status==='discussion')return now-Date.parse(task.updatedAt)>DAY?'release':null;
 if(task.bucket==='review')return 'release';
 return null;
}

/** 每个会话只归一类，四类相加就是全部会话。分页的数量和指挥舱共用这一套。 */
export type Kind='needs'|'release'|'running'|'other';
export const kinds:readonly Kind[]=['needs','release','running','other'];
export const kindLabels:Record<Kind,string>={needs:'在等你',release:'已交付',running:'进行中',other:'其他'};
export function kindOf(task:Task,now=Date.now(),checking=false):Kind{
 const group=queueGroup(task,now,checking);
 if(group)return group==='release'?'release':'needs';
 return task.bucket==='running'&&(!task.stale||checking)?'running':'other';
}
/** 状态由交接卡决定时用卡上的词（例如“讨论”），否则用状态桶的词。 */
export const stateLabel=(task:Task)=>task.handoff&&task.reason.startsWith('交接卡：')?statusLabels[task.handoff.card.status]:labels[task.bucket];

/** Queue groups in fixed order; inside a group the longest wait comes first. */
export function buildQueue(tasks:Task[],now=Date.now(),checking:(task:Task)=>boolean=()=>false){
 const groups:Record<QueueGroup,Task[]>={decide:[],act:[],blocked:[],overdue:[],release:[]};
 for(const task of tasks){const group=queueGroup(task,now,checking(task));if(group)groups[group].push(task);}
 for(const list of Object.values(groups))list.sort((a,b)=>a.updatedAt.localeCompare(b.updatedAt)||taskKey(a).localeCompare(taskKey(b)));
 return (Object.keys(queueLabels) as QueueGroup[]).map(group=>({group,label:queueLabels[group],tasks:groups[group]}));
}
