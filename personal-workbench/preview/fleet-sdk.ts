import {prodPreview} from './prod';
import {tokenSnapshot,tokenLive} from './token-fixtures';
import {registerCollector} from '../client/token-bridge';
// Browser-only host fixtures. Production plugin builds never alias the real SDK.
import {useEffect,useState} from 'react';
import {emptyAnnotation,classify,footer,type Task} from '../shared/model';
import {taskKey,type Observation} from '../shared/fleet';
const hosts=[{serverId:'local',label:'本机',status:'online'},{serverId:'remote-a',label:'开发服务器',status:'online'},{serverId:'remote-b',label:'测试服务器',status:'online'}];
const titles:Record<string,string>={local:'本机任务','remote-a':'开发机任务','remote-b':'测试机任务'};
const records=new Map<string,{version:number;annotation:ReturnType<typeof emptyAnnotation>}>();
const businessDemo=new URLSearchParams(location.search).has('business');
/** ?boardDelay=毫秒：每台设备的会话都晚一点读到，用来检查第一次打开时的样子。 */
const boardDelay=Number(new URLSearchParams(location.search).get('boardDelay')??0),boardReady=()=>new Promise(r=>setTimeout(r,boardDelay));
const raw=(hostId:string)=>({id:'same-id',title:businessDemo?'核对 demo/studio#100':titles[hostId],cwd:'/repo',provider:'codex',status:businessDemo?'running':'idle',updatedAt:'2026-11-30T01:00:00Z',lastUserMessageAt:'2026-11-30T00:00:00Z',attentionReason:'finished'});
function task(o:Observation):Task{const revision=o.hostId+'-round-1',record=records.get(JSON.stringify([o.hostId,o.id]))??{version:0,annotation:emptyAnnotation()};return {...o,revision,...record,...classify({...o,accepted:record.annotation.accepted}),summary:footer(o.reply)?.summary||''};}
function observation(hostId:string):Observation{const a=raw(hostId);return {hostId,hostLabel:hosts.find(h=>h.serverId===hostId)!.label,id:a.id,title:a.title,workspace:a.cwd,provider:a.provider,status:a.status,updatedAt:a.updatedAt,lastUserMessageAt:a.lastUserMessageAt,permission:false,error:false,background:false,reply:'【已完成】测试交付：尚未上线',source:'same-id · seq 2',warning:''};}
let external=[
 {id:'gh:demo/sample#42',title:'生产验收 · 导出报表',source:'GitHub',project:'demo/sample',url:'https://github.com/demo/sample/issues/42',tags:['生产验收','验收：缺陷复验'],due:'',revision:'2026-12-18T01:00:00Z'},
 {id:'fs:demo',title:'[等外部] sample：核对 #42 的导出结果',source:'飞书',project:'sample',url:'https://applink.feishu.cn/client/todo/detail?guid=demo',tags:['等外部'],created:'2026-10-20T00:00:00Z',due:'2026-11-01T00:00:00Z',revision:'2'},
 {id:'fs:optional',title:'[可选] sample：整理笔记',source:'飞书',project:'sample',url:'https://applink.feishu.cn/client/todo/detail?guid=optional',tags:['可选'],due:'',revision:'3'}
];
if(new URLSearchParams(location.search).has('desk')){
 const samples=['核对新用户的课程领取流程','学习报告导出格式复验','检查结算单中的试用额度','核对多设备会话状态','补充移动端布局截图','生产环境订单状态回归','核查课程进度同步：学员切换设备后，列表、详情和导出表三处的完成状态与更新时间应当一致，断网重连后不重复计数','检查通知的送达时间','复查归档后的会话入口','课程详情页兼容性验收','确认验收记录可追溯','检查续费提醒展示'];
 samples.forEach((title,n)=>{const repo=['studio','reader','sample'][n%3];external.push({id:'gh:demo/'+repo+'#'+(100+n),title,source:'GitHub',project:'demo/'+repo,url:'https://github.com/demo/'+repo+'/issues/'+(100+n),tags:['生产验收',...([1,5].includes(n)?['验收：缺陷复验']:n===4?['验收：补证据']:n===7?['验收：观察中']:[])],due:'',revision:'2026-12-20T02:00:00Z'})});
}
if(new URLSearchParams(location.search).has('dispatch')){
 external.push({id:'gh:botlearn-ai/botlearn-course#142',title:'生产验收 · 草稿恢复',source:'GitHub',project:'demo/course',url:'https://github.com/botlearn-ai/botlearn-course/issues/142',tags:['生产验收'],due:'',revision:'1'});
}
let plans:any[]=[];
/** 演示用的新建：按真实接口的顺序报告进度。window.__launchFail 指定在哪一步失败。 */
const created:Task[]=[];
const profiles=[{id:'general',name:'日常开发',provider:'codex',model:'demo-large',modeId:'auto'},{id:'course-dev',name:'botlearn-course-dev',provider:'codex',model:'demo-large',modeId:'full-access',thinkingOptionId:'medium'},{id:'course-claude',name:'botlearn-course-claude',provider:'claude',model:'demo-claude',modeId:'bypassPermissions'}];
const projects=['botlearn-course-studio','botlearn-course'].map(name=>({projectId:'prj-'+name,projectDisplayName:name,projectRootPath:'/repo/'+name,projectKind:'git'}));
async function createWorkspace(hostId:string,{onEvent,...input}:any){
 const w=window as any,fail=w.__launchFail,step=()=>new Promise(r=>setTimeout(r,250)),workspace={id:'ws-new'},agent={id:'new-session'};
 (w.__launches??=[]).push({hostId,...input});
 onEvent({phase:'accepted'});await step();
 if(fail==='workspace'){onEvent({phase:'failed',outcomeUnknown:true});throw Error('找不到基准分支');}
 onEvent({phase:'workspace_ready',workspace});await step();
 if(fail==='agent'){onEvent({phase:'failed',workspace});throw Error('Agent 未登录');}
 onEvent({phase:'agent_ready',workspace,agent});await step();
 if(fail==='prompt'){onEvent({phase:'failed',workspace,agent,outcomeUnknown:true});throw Error('连接中断');}
 onEvent({phase:'completed',workspace,agent,agentId:agent.id});
 created.push(task({...observation(hostId),id:agent.id,title:input.title,workspace:'botlearn-course',status:'running',reply:''}));
 return workspace;
}
/** window.__saveDelay 让保存验收记录慢下来，用来检查保存途中离开页面。 */
const reviews:unknown[]=[];
const synced={busy:false,error:'',at:Date.now()};
const rpc:Record<string,(input:any)=>Promise<any>>={
 'workbench.reply.read':async()=>null,
 'workbench.reply.claim':async()=>({messageId:'preview-dispatch'}),
 'workbench.reply.sent':async()=>({state:'sent'}),
 // 加 ?cards 后本机会话带一张交接卡；平时不提供，和没装新版插件的主机一样。
 ...(new URLSearchParams(location.search).has('cards')?{'workbench.handoff.read':async({agentIds}:{agentIds:string[]})=>Object.fromEntries(agentIds.map(id=>[id,[{agentId:id,turnId:null,at:raw('local').updatedAt,source:'tool',provider:'codex',card:{status:'decide',headline:'导出改好了，上线时间要你定',request:'修复导出',done:[],notDone:[],decisions:[{question:'什么时候上线？',context:'只改了导出。',options:[{label:'A',action:'今晚上线',cost:'无',risk:'无'},{label:'B',action:'明天上线',cost:'晚一天',risk:'无'}],recommend:'A',reason:'改动小',ifNoReply:'等你回复'}],actions:[],parked:[],terms:[],carryOver:[]}}]]))}:{}),
 'inbox.business':async()=>new URLSearchParams(location.search).has('business')?[{name:'小店履约（演示）',summary:'已兑换 12 · 已发码 3 · 已发货 1 · 三类实付 ¥1600.00',detail:'2 笔发码已满 7 天仍无兑换时间，先核对回填，再安排跟进。仅演示数据。',at:Date.now(),url:''}]:[],
 'inbox.plans':async input=>plans.slice(input.offset,input.offset+10),
 'inbox.arrange':async input=>{plans=plans.filter(x=>!input.ids.includes(x.id));if(input.kind!=='恢复')plans.push(...input.ids.map((id:string)=>({id,kind:input.kind,until:input.until})));return true},
 'workbench.prod.read':prodPreview,
 'workbench.prod.acceptance-count':async()=>({at:Date.now(),busy:false,count:new URLSearchParams(location.search).has('batch')?35:1}),
 'workbench.daily.read':async({kind}:{kind:string})=>({at:Date.now(),busy:false,error:'',rows:[0,1,2,3,4,6].map(i=>({session:kind==='nightly'?undefined:{agentId:kind+'-'+i,serverId:i?'unavailable':'remote-a',source:kind==='review'?'owner':'matched'},day:new Date(Date.now()+28800000-i*86400000).toISOString().slice(0,10),state:kind==='nightly'?i===3?'attention':'ok':i===0||i===4?'attention':i===6?'pending':'ok',detail:kind==='review'?'审查完成 · 修复完成 · 验收'+(i===0||i===4?'部分完成':'完成'):kind==='patrol'?i===0||i===4?'9/10 项通过 · 评审完成 · 虚拟学员停止尝试':'10/10 项通过 · 评审完成':i===3?'05:48 · 定时 · 接口失败 · 页面通过':'05:48 · 定时 · 接口通过 · 页面通过',...(kind==='nightly'?{url:'https://github.com/botlearn-ai/botlearn-course/actions/runs/'+(1000-i)}:{})}))}),
 'inbox.read':async()=>({items:external,more:false,generation:0,github:synced,lark:synced}),
 'inbox.finish':async input=>{external=external.filter(x=>x.id!==input.id);return {done:true}},
 'inbox.review':async input=>{await new Promise(r=>setTimeout(r,(window as any).__saveDelay??0));const r={...external.find(x=>x.id===input.id),...input,at:new Date().toISOString()};reviews.unshift(r);return r},
 'inbox.history':async input=>reviews.slice(input.offset,input.offset+3),
 'workbench.tokens.snapshot':async input=>{const ms=Number(new URLSearchParams(location.search).get('tokenDelay')??0);if(ms)await new Promise(r=>setTimeout(r,ms));return tokenSnapshot('local',input.range);},
 'workbench.tokens.live':async input=>{(window as any).__tokenLiveReads=((window as any).__tokenLiveReads??0)+1;return tokenLive('local',input.windowMinutes);},
 'workbench.board':async()=>{await boardReady();return {tasks:[task(observation('local')),...created],fetchedAt:new Date().toISOString(),truncated:false,warning:''};},
 'workbench.detail':async()=>task(observation('local')),
 'workbench.remote.read':async(o:Observation)=>task(o),
 'workbench.remote.save':async(input:any)=>{const key=JSON.stringify([input.observation.hostId,input.observation.id]);const current=records.get(key)?.version??0;if(current!==input.version)throw Error('记录冲突');records.set(key,{version:current+1,annotation:input.annotation});return task(input.observation);},
 'workbench.save':async(input:any)=>{records.set(taskKey({hostId:'local',id:input.id}),{version:input.version+1,annotation:input.annotation});return task(observation('local'));},
};
export function useRpc(contract:{name:string}){return rpc[contract.name];}
export function useHosts(){const [list,setList]=useState(hosts);useEffect(()=>{const update=(e:Event)=>{const {hostId,status}=(e as CustomEvent).detail;const h=hosts.find(h=>h.serverId===hostId);if(h)h.status=status;setList(hosts.map(h=>({...h})));};window.addEventListener('workbench:host-status',update);return()=>window.removeEventListener('workbench:host-status',update);},[]);return list;}
export function useSubscription(){return {status:'live' as const};}
export function getPaseoClient(hostId:string){if(hosts.find(h=>h.serverId===hostId)?.status!=='online')throw Error('主机离线');const a=raw(hostId);return {projects:{list:async()=>({projects:hostId==='remote-b'?[]:projects})},config:{get:async()=>({config:{agentProfiles:hostId==='local'?profiles:profiles.slice(0,1)}})},workspaces:{create:(input:any)=>createWorkspace(hostId,input)},agents:{list:async(input:any)=>{await boardReady();if(hostId==='remote-a')await new Promise(r=>setTimeout(r,900));return {entries:[{agent:a}],pageInfo:{hasMore:false},...(input.subscribe?{subscription:{subscribe:()=>()=>{},release:async()=>{}}}:{})};},ref:(id:string)=>({send:async(text:string)=>{(window as any).__dispatch=text},refresh:async()=>({agent:a}),timeline:{refetch:async()=>{const counters=((window as any).__timelineReads??={});counters[hostId]=(counters[hostId]??0)+1;return {entries:[{seqStart:2,seqEnd:2,timestamp:a.updatedAt,item:{type:'assistant_message',text:id==='new-session'?sampleReport():observation(hostId).reply}}]};}}})}};}
export async function openExternalUrl(){}

const removeRemoteToken=registerCollector('remote-a',{snapshot:async input=>tokenSnapshot('remote-a',input.range),live:async input=>tokenLive('remote-a',input.windowMinutes)});
window.addEventListener('workbench:collector-remove',()=>removeRemoteToken());

function sampleReport(){
 const prompt = (window as any).__launches?.at(-1)?.agent.prompt ?? '';
 const marker = prompt.match(/【验收进度 [\w-]+】/)?.[0];
 return marker ? marker + '#142 已实测 1/3 未通过 0 等待验收资源' : '';
}
