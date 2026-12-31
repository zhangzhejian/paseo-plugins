import type {Task,Bucket} from './model';
import type {Kind} from './handoff-view';
import {deadlineOf,priorityOf} from './priority';

// 表示项目内最需要关注的一类会话。沉默、离线或没有交接卡均不能证明项目正常。
const signals=[
 ['优先处理','blocked'],['临近或到期','blocked'],['有阻塞','blocked'],['等你处理','decision'],
 ['待同步','unknown'],['有待跟进','action'],['推进中','running'],['有交付','review'],['有自动任务','action'],['待核对','unknown']
] as const satisfies readonly (readonly [string,Bucket])[];
export function projectSignal(t:Task,kind:Kind,now:number){
 const card=t.handoffFresh?t.handoff?.card:undefined;
 if(t.stale)return 4;
 if(t.repeated)return 9;
 if(kind==='needs'){
  const level=priorityOf(t,now);
  if(level==='critical')return 0;
  if(level==='urgent')return 1;
 }
 if(t.bucket==='blocked'||card?.status==='blocked'||card?.status==='delivered'&&card.notDone.length)return 2;
 if(kind==='needs')return 3;
 if(card?.status==='progress'&&deadlineOf(t)<=now)return 1;
 if(card?.parked.length)return 5;
 if(t.bucket==='running')return 6;
 if(kind==='release'||card?.status==='delivered')return 7;
 return kind==='auto'?8:9;
}
export const projectSignalLabel=(index:number)=>signals[index]??signals[9];
