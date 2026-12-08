import type {HandoffEntry} from './handoff';
import {taskKey} from './fleet';
import type {Bucket,Task} from './model';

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
export const queueLabels:Record<QueueGroup,string>={decide:'等你决定',act:'等你操作',blocked:'卡住了',overdue:'超时未汇报',release:'可以收尾归档'};
const DAY=24*3600*1000;

/** Which queue group a task belongs to, or null when it does not need the user. */
export function queueGroup(task:Task,now=Date.now()):QueueGroup|null{
 if(task.stale)return null;
 const card=task.handoffFresh?task.handoff?.card:undefined;
 if(card?.status==='progress'){const due=Date.parse(card.nextUpdateBy??'');return Number.isFinite(due)&&due<now?'overdue':null;}
 if(task.bucket==='decision')return 'decide';
 if(task.bucket==='action')return 'act';
 if(task.bucket==='blocked')return 'blocked';
 if(card?.status==='discussion')return now-Date.parse(task.updatedAt)>DAY?'release':null;
 if(task.bucket==='review')return 'release';
 return null;
}

/** Queue groups in fixed order; inside a group the longest wait comes first. */
export function buildQueue(tasks:Task[],now=Date.now()){
 const groups:Record<QueueGroup,Task[]>={decide:[],act:[],blocked:[],overdue:[],release:[]};
 for(const task of tasks){const group=queueGroup(task,now);if(group)groups[group].push(task);}
 for(const list of Object.values(groups))list.sort((a,b)=>a.updatedAt.localeCompare(b.updatedAt)||taskKey(a).localeCompare(taskKey(b)));
 return (Object.keys(queueLabels) as QueueGroup[]).map(group=>({group,label:queueLabels[group],tasks:groups[group]}));
}
