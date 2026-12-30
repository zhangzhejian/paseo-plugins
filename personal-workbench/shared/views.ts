import {taskKey} from './fleet';
import type {Task} from './model';

/** 工作收件箱的筛选条件：host 为 all、其余为空表示不限。 */
export type Scope={host:string;project:string;label:string;query:string;sort:'recent'|'oldest'|'project'};
export const everything:Scope={host:'all',project:'',label:'',query:'',sort:'recent'};
export const projectOf=(task:Task)=>task.project||task.workspace;

/** 能搜到的字：标题、结论、项目、标签，以及交接卡里要用户做的事和没做的事。 */
function searchText(t:Task){
 const card=t.handoff?.card;
 return [t.title,t.taskTitle,t.summary,t.annotation.goal,t.workspace,t.project,...(t.workspaceLabels??[]),
  ...(card?[card.headline,...card.decisions.map(d=>d.question),...card.actions.map(a=>a.step),...card.notDone.map(n=>n.text)]:[])].filter(Boolean).join(' ').toLowerCase();
}
export function scopeTasks(tasks:Task[],scope:Scope){
 const query=scope.query.trim().toLowerCase();
 return tasks.filter(t=>(scope.host==='all'||t.hostId===scope.host)&&(!scope.project||projectOf(t)===scope.project)&&(!scope.label||!!t.workspaceLabels?.includes(scope.label))&&(!query||searchText(t).includes(query)));
}
/** 没有核实的旧数据排在后面，其余按更新时间；按项目时先把同一个项目排在一起。checking：正在重新核对的缓存，先留在原来的位置。 */
export function sortTasks(tasks:Task[],sort:Scope['sort'],checking:(task:Task)=>boolean=()=>false){
 const order=sort==='oldest'?1:-1,old=(t:Task)=>Number(!!t.stale&&!checking(t));
 return [...tasks].sort((a,b)=>(sort==='project'?projectOf(a).localeCompare(projectOf(b)):0)||old(a)-old(b)||order*a.updatedAt.localeCompare(b.updatedAt)||taskKey(a).localeCompare(taskKey(b)));
}
