import {buildDecisionContext,type ContextRow} from '../shared/decision-context';
import {namesFromMessages} from '../shared/names';
import {classify,closeout,emptyAnnotation,type Board,type Task} from '../shared/model';
const examples=[
 ['decision','个人工作台第一版','当前进展：本地开发完成，界面检查已通过；尚未在真实多设备环境验证。\n决策背景：下一步要把插件安装到日常使用的 Paseo，开始读取真实会话，因此需要你决定是否接入。\n需要决定：是否现在安装个人工作台？\nA：并行安装，保留原观测台；可以查看真实会话，但多设备表现仍需验证。\nB：继续用演示数据预览；不改变现有环境，暂时无法验证真实会话体验。\n推荐及理由：推荐 B，先确认信息足够清楚，再接入真实会话，避免把难用的流程带入日常工作。\n不回复时：保留预览，不安装插件。\n【需要你决定】个人工作台：本地开发完成，等待确认是否安装。'],
 ['action','测试环境登录验证','【需要你操作】课程测试：请在测试环境完成登录，随后继续验证。\n- 在测试环境用自己的账号登录一次，完成后回复“已登录”。\n- 你不回复的话，验证暂停，不影响其他任务。'],
 ['review','登录验证码倒计时修复','【已完成】登录验证码倒计时：本地修复完成，8 项测试通过；尚未上线。\n产物：[修复说明](https://example.com/report)'],
 ['running','Agent 工作流规范整理',''],
 ['blocked','部署验证','【受阻】部署验证：外部测试服务不可用，等待恢复。'],
 ['unknown','课程执行记录分析','已整理出关键差异，下一步核查原始记录。'],
] as const;
export function fixture():Board{return {tasks:examples.map(([bucket,title,reply],i)=>{const annotation=emptyAnnotation();return {decisionContext:demoContext(i,reply),id:`demo-${i}`,...namesFromMessages(title,[i===0?'开发个人工作台并准备安装':title,...(i===0?['好的 那你改一下']:[])]),reply,workspace:'/Projects/personal-work',workspaceId:`workspace-${i}`,project:i%2?'/Projects/course':'/Projects/personal-work',workspaceLabels:i%2?['课程']:['工具'],provider:i%2?'claude':'codex',status:bucket==='running'?'running':'idle',updatedAt:new Date(Date.now()-[2*3600e3,25*60e3,26*3600e3,3*60e3,50*60e3,4*86400e3][i]).toISOString(),revision:`round-${i}`,version:0,bucket,...(()=>{const state=classify({status:bucket==='running'?'running':'idle',permission:false,error:false,background:false,reply,accepted:false});return {reason:state.reason,...closeout(reply,state)};})(),source:`demo-${i} · 演示回复 · seq 12–12`,warning:'',annotation} satisfies Task;}),fetchedAt:new Date().toISOString(),truncated:false,warning:''};}

export function demoContext(i:number,reply:string){
 const row=(seq:number,role:string,text:string):ContextRow=>({seqStart:seq,timestamp:new Date(Date.UTC(2026,10,30,0,seq)).toISOString(),item:{type:role,text}});
 const initial=row(1,'user_message',i===0?'帮我做一个个人工作台，把本机和 Mac mini 上各个会话需要我处理的事集中起来，减少反复切换。':'验证课程测试环境登录流程。');
 const previous=row(3,'assistant_message','【已完成】已准备独立插件预览，接下来检查交互是否清楚。');
 const request=row(5,'user_message','先保留原观测台，用预览确认好用，再考虑接入真实会话。');
 const ack=row(7,'user_message','好的，继续');
 const latest=row(12,'assistant_message',reply);
 return buildDecisionContext({rows:[initial,previous,request,ack,latest],head:[initial],headComplete:true,latestSeq:12,lastUserMessageAt:ack.timestamp,running:i===3,notes:['演示：多轮对话经正式提取逻辑生成，没有预填决策备注。']});
}
/** Denser demo for the dashboard: 36 sessions over three hosts and seven projects, deterministic. */
export function busyFixture():Board{
 const base=fixture(),projects=['personal-work','course','selfmedia-workbench','wechat-personal-agent','duopet','mingli','botlearn-course'],hosts=[['host-a','MacBook-Pro-24.local'],['host-b','Ouraca的Mac Mini'],['host-c','Danny']] as const;
 const buckets=['decision','review','running','review','action','unknown','review','blocked','review','accepted','decision','running'] as const;
 const ages=[5,40,90,200,600,1500,2900,5000,9000,14000,30000];
 const tasks=Array.from({length:36},(_,i)=>{const bucket=buckets[i%buckets.length],t=base.tasks.find(x=>x.bucket===bucket)??base.tasks.find(x=>x.bucket==='review')!,[hostId,hostLabel]=hosts[i%7<4?0:i%7<6?1:2];
  return {...t,id:`busy-${i}`,bucket,status:bucket==='running'?'running':'idle',hostId,hostLabel,project:`/Projects/${projects[(i*5)%projects.length]}`,workspace:`/Projects/${projects[(i*5)%projects.length]}`,updatedAt:new Date(Date.now()-ages[(i*7)%ages.length]*60e3).toISOString(),revision:`busy-round-${i}`};});
 return {...base,tasks,hosts:[{id:'host-a',label:'MacBook-Pro-24.local',status:'online',sync:'live',error:'',updatedAt:new Date().toISOString()},{id:'host-b',label:'Ouraca的Mac Mini',status:'online',sync:'polling',error:'',updatedAt:new Date().toISOString()},{id:'host-c',label:'Danny',status:'offline',sync:'polling',error:'Paseo 尚未连接此主机',updatedAt:''}]};
}

/** busyFixture 加上自动任务：6 次评测和日报归组，Sentry 两次报同一件事，只有较新的一次在等用户。 */
export function autoFixture():Board{
 const base=busyFixture(),make=(i:number,auto:string,bucket:'blocked'|'review'|'action',summary:string,repeated?:boolean)=>({...base.tasks[1],id:`auto-${i}`,auto,repeated,title:'Hub agent',taskTitle:undefined,bucket,summary,reason:'交接卡',project:'/Projects/course',workspace:'/Projects/course',hostId:'host-b',hostLabel:'Ouraca的Mac Mini',updatedAt:new Date(Date.now()-(i+1)*36e5).toISOString(),revision:`auto-round-${i}`});
 return {...base,tasks:[...base.tasks,make(0,'生产任务体验评测','blocked','计划已到期，本次没有启动评测；不需要你处理'),make(1,'生产任务体验评测','blocked','计划已到期，本次没有启动评测；不需要你处理'),make(2,'生产任务体验评测','review','单次轮询正常结束，无新增失败；不需要你处理'),make(3,'DevOps 日报','review','日报已生成：24 小时合入 60 个 PR，不需要你处理'),make(4,'Sentry 跟进','action','Sentry 检查没做成：本机没有令牌，需要你配置'),make(28,'Sentry 跟进','action','Sentry 检查没做成：本机没有令牌，需要你配置',true)]};
}

import type {HandoffEntry} from '../shared/handoff';
/** Demo cards for the preview: a decision card for demo-2 and a delivered card for demo-5 (keyed by task id). */
export function demoCards(updatedAt:(id:string)=>string):Record<string,HandoffEntry>{
 const at=(id:string)=>updatedAt(id);
 return {
  'demo-2':{agentId:'demo-2',turnId:null,at:at('demo-2'),source:'tool',provider:'claude',card:{status:'decide',headline:'验证码倒计时修好了，本地 8 项测试通过；上线前要你定一件事',request:'修复登录页验证码倒计时不走的问题',
   done:[{text:'倒计时改为按服务器时间计算，刷新页面不会重置',verified:true,evidence:'pnpm test 8/8 通过'},{text:'在 Safari 和 Chrome 手动点过一遍',verified:false}],notDone:[{text:'没有上线',why:'等你决定发布方式'}],
   decisions:[{question:'怎么上线这个修复？',context:'修复只改了登录页前端，不动后端接口。现在只在本地验证过。',options:[{label:'A',action:'今晚随常规发布一起上线',cost:'要等到今晚',risk:'几乎没有'},{label:'B',action:'现在单独热修复上线',cost:'占用一次发布窗口',risk:'和下午的发布冲突'}],recommend:'A',reason:'问题不影响登录本身，只是倒计时显示不对',ifNoReply:'按 A 处理，今晚随常规发布上线'}],
   actions:[],parked:[{item:'上线后看一天登录失败率',condition:'发布完成',reviewBy:'2026-12-10'}],terms:[{term:'热修复',meaning:'不等常规发布，单独发一个只含这处修改的版本'}],carryOver:[]}},
  'demo-5':{agentId:'demo-5',turnId:null,at:at('demo-5'),source:'fork',provider:'codex',card:{status:'delivered',headline:'执行记录分析完了，不需要你处理',request:'分析课程执行记录',done:[{text:'找出 3 处与计划不一致的步骤',verified:false}],notDone:[],decisions:[],actions:[],parked:[],terms:[],carryOver:[]}},
 };
}
