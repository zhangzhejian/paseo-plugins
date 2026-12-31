import type {HandoffEntry} from './handoff';

/**
 * 决定每台设备读哪些会话。定时任务每次运行都新建会话，只按更新时间取前 60 个，
 * 几天前在等用户的会话会被挤掉。所以人工会话和自动任务分开算，等用户的会话不占名额。
 */
export const RECENT=60,RUNS=3;
const PAGE=200,MAX=1000,RESCAN_MS=60_000;
/** 触发器新建的工作区名以执行编号结尾，例如“Sentry 跟进 66215435-feea-…”。 */
const execution=/^(.*\S)\s+[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i,alert=/^告警分析[：:]/;

type Agent={id:string;title?:string|null;status:string;updatedAt:string;labels?:Record<string,string>;attentionReason?:string|null;pendingPermissions?:readonly unknown[]};
export type Entry<A extends Agent=Agent>={agent:A;project?:{workspaceName?:string|null}|null};
type Cards=Record<string,HandoffEntry[]|undefined>;
export type Picked<A extends Agent=Agent>={agent:A;auto?:string;repeated?:boolean};

/** 自动任务的名称，同一个任务的多次运行名称相同；人工会话返回 undefined。 */
export function automation({agent,project}:Entry):string|undefined{
 const workspace=project?.workspaceName?.trim()??'',title=agent.title?.trim()??'';
 const run=execution.exec(workspace);
 if(run)return run[1].slice(0,80);
 if(alert.test(title))return '告警分析';
 if(agent.labels?.['paseo.schedule-id'])return (title||workspace||'定时任务').slice(0,80);
 return undefined;
}

/** 卡上有没有要用户决定或操作的事。 */
export const asks=(card:HandoffEntry['card'])=>card.decisions.length>0||card.actions.length>0;
/** 卡片写于最近一轮：之后没有新的一轮开始或结束。 */
export function isFresh(entry:HandoffEntry,task:{status:string;updatedAt:string}){
 if(['running','initializing'].includes(task.status))return false;
 const at=Date.parse(entry.at),updated=Date.parse(task.updatedAt);
 return Number.isFinite(at)&&(!Number.isFinite(updated)||at>=updated-10*60*1000);
}

/** entries 按更新时间从新到旧。等用户的排在最前，清单因大小受限时先保留它们。 */
export function pickSessions<A extends Agent>(entries:readonly Entry<A>[],cards:Cards):Picked<A>[]{
 const first:Picked<A>[]=[],rest:Picked<A>[]=[],runs=new Map<string,number>(),asked=new Set<string>();
 let recent=0;
 for(const entry of entries){
  const {agent}=entry,auto=automation(entry),card=cards[agent.id]?.[0];
  const permission=agent.attentionReason==='permission'||!!agent.pendingPermissions?.length;
  const running=['running','initializing'].includes(agent.status);
  const waiting=permission||!!card&&isFresh(card,agent)&&asks(card.card);
  if(!auto){
   if(waiting)first.push({agent});
   else if(recent++<RECENT||running||agent.attentionReason==='error')rest.push({agent});
   continue;
  }
  const nth=(runs.get(auto)??0)+1;runs.set(auto,nth);
  // 定时任务没解决的事每次都会再报一遍，只留最近一次；每条告警是不同的事，不合并。
  const repeated=waiting&&!permission&&auto!=='告警分析'&&asked.has(auto);
  if(waiting&&!repeated){asked.add(auto);first.push({agent,auto});}
  else if(nth<=RUNS||running)rest.push({agent,auto,...(repeated?{repeated}:{})});
 }
 return [...first,...rest];
}

type Page<A extends Agent>={entries:Entry<A>[];pageInfo:{hasMore:boolean;nextCursor?:string|null;totalCount?:number}};
export type ListPage<A extends Agent>=(page:{limit:number;cursor?:string})=>Promise<Page<A>>;
/**
 * 读一台设备的未归档会话。每次只读最近一页；更早的变化少，总数变了或满一分钟才重读，
 * 免得远程设备每次刷新都传一遍全部会话。
 */
export class SessionScan<A extends Agent>{
 private older:Entry<A>[]=[];private at=0;private total?:number;private capped=false;
 constructor(private now:()=>number=Date.now){}
 async read(list:ListPage<A>):Promise<{entries:Entry<A>[];capped:boolean}>{
  const head=await list({limit:RECENT});
  if(!head.pageInfo.hasMore){this.older=[];this.at=0;return {entries:head.entries,capped:false};}
  const total=head.pageInfo.totalCount;
  if(!this.at||this.now()-this.at>=RESCAN_MS||total!==this.total){
   const older:Entry<A>[]=[];let info=head.pageInfo;
   while(info.hasMore&&info.nextCursor&&head.entries.length+older.length<MAX){
    const page=await list({limit:PAGE,cursor:info.nextCursor});
    older.push(...page.entries);info=page.pageInfo;
   }
   this.older=older;this.capped=info.hasMore;this.total=total;this.at=this.now();
  }
  // 缓存里比首页还新的，如果没出现在首页，就是已经归档了。
  const seen=new Set(head.entries.map(e=>e.agent.id)),edge=head.entries.at(-1)?.agent.updatedAt??'';
  return {entries:[...head.entries,...this.older.filter(e=>!seen.has(e.agent.id)&&e.agent.updatedAt<=edge)],capped:this.capped};
 }
}
