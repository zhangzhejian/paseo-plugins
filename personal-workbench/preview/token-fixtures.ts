import type {Counts,TokenSnapshot,TokenRange,TokenLive} from '../shared/tokens';
const multipliers:Record<string,number>={local:1,'remote-a':2,'remote-b':3};
const daily={calls:20,input:10000,cacheRead:80000,cacheWrite:2000,output:8000,reasoning:2000,genOutput:8000,genMs:80000};
/** 一周里每天用量占平均的百分比，合计正好 7 天；最后一天是平均值，和实时的“今日”一致。 */
const week=[60,110,140,90,150,50,100];
const split={
 models:[['GPT 演示模型',60],['Claude 演示模型',30],['轻量演示模型',10]],
 sources:[['Codex',70],['Claude Code',30]],
 projects:[['演示项目',40],['示例商城',20],['数据看板',12],['移动端',8],['文档站',6],['__other__',5],['设计系统',3],['脚本工具',2.5],['接口网关',2],['实验仓库',1],['__temporary__',.5]],
} as const satisfies Record<string,readonly (readonly [string,number])[]>;
export function tokenSnapshot(host:string,range:TokenRange):TokenSnapshot{
 const k=multipliers[host],days=parseInt(range),now=new Date(),date=(offset:number)=>new Date(now.getTime()-offset*86400000).toLocaleDateString('en-CA');
 const counts=(share:number)=>Object.fromEntries(Object.entries(daily).map(([key,n])=>[key,Math.round(n*k*share)])) as Counts;
 // 和真实采集端一样，汇总行和临时目录只有编号，名称是空的。
 const rows=(list:readonly (readonly [string,number])[])=>list.map(([key,percent])=>({...counts(days*percent/100),key,label:key.startsWith('__')?'':key,sessions:2}));
 const session=(sessionId:string,percent:number,title:string|null,agentId:string|null)=>({...counts(days*percent/100),sessionId,source:'codex',model:'GPT 演示模型',project:'演示项目',agentId,title,lastAt:now.toISOString()});
 return {generatedAt:now.toISOString(),range,from:date(days-1),to:date(0),totals:counts(days),previous:counts(0),allTime:counts(days),
  daily:Array.from({length:days},(_,i)=>({...counts(i<days%7?1:week[(i-days%7)%7]/100),day:date(days-i-1)})),hours:Array(24).fill(100*k),
  models:rows(split.models),sources:rows(split.sources),projects:rows(split.projects),
  sessions:[session('same-session',18,host==='local'?'本机高用量任务':'远程高用量任务','same-id'),session('sub-01a23820',9,null,null),session('review',4,'核对订单状态回归，确认三处的完成状态与更新时间一致','same-id'),
   ...['整理发布说明','迁移登录接口','补充导出测试','清理旧配置','排查超时告警','重写搜索页'].map((title,i)=>session(`more-${i}`,2-i*.2,title,'same-id'))],
  coverage:{backfill:{done:true,files:2,filesDone:2},roots:[{source:'codex',files:2,error:null}]}};
}
export function tokenLive(host:string,windowMinutes:30|60):TokenLive{const k=multipliers[host],end=Math.floor(Date.now()/10000)*10000,count=windowMinutes*6;return {generatedAt:new Date().toISOString(),start:new Date(end-(count-1)*10000).toISOString(),bucketMs:10000,output:Array.from({length:count},(_,i)=>Math.floor((Math.sin(i/9)+1.2)*80*k)),arrivalOutput:Array.from({length:count},(_,i)=>i%18===0?300*k:0),now:{outputPerSec:10*k,inputPerSec:500*k,callsPerMin:2*k},today:{total:100000*k,output:8000*k,calls:20*k,...(k===2?{}:{cost:{usd:12.5*k,unpricedTokens:3000*k}})},agents:[{sessionId:'same-session',agentId:'same-id',title:'模拟输出中的会话',model:'GPT 演示模型',outputPerSec:10*k,output10m:6000*k}]};}
