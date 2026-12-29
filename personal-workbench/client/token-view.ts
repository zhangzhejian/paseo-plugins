import {OTHER,emptyCounts,streamName,summarize,total,type TokenRange} from '../shared/tokens';
import type {DeviceTokens} from './use-tokens';

/** 用量排行的几种分法。 */
export type Rank='models'|'projects'|'sessions'|'sources'|'devices';
export type RankRow={key:string;label:string;value:number;open?:{agentId:string;hostId:string};
 /** 会话所在的设备。 */
 device?:{id:string;label:string}};

/** 本机日历上的某一天，和账本里的日期写法一致。 */
export const dayOf=(at:number|Date)=>new Date(at).toLocaleDateString('en-CA');
const clock=(at:string)=>new Date(at).toLocaleTimeString('zh-CN',{hour12:false,hour:'2-digit',minute:'2-digit'});

/** 能用的实时数据。重新开始读取时先沿用上次的值，免得先闪成“无数据”；离线、失败和未接入的设备不算。 */
export const liveOf=(d:DeviceTokens)=>d.status==='ready'||d.status==='loading'?d.live:undefined;

/**
 * 把各设备的账本合成一份用量。`range` 是这些数字实际属于的范围：
 * 切换范围后，新数据到达之前仍是上一个范围的数字，按它自己的范围标注。
 */
export function usageOf(devices:DeviceTokens[],wanted:TokenRange,today=dayOf(Date.now())){
 const have=devices.filter(d=>d.snapshot),range=have.length&&have.every(d=>d.snapshot!.range!==wanted)?have[0].snapshot!.range:wanted;
 const loaded=have.filter(d=>d.snapshot!.range===range),days=parseInt(range);
 const {totals,daily,models,sources,projects}=summarize(loaded.map(d=>d.snapshot!));
 // “其他”是许多行的合计，不和单个项目或模型比大小，放在最后。
 const rows=(list:Array<Parameters<typeof total>[0]&{label:string}>):RankRow[]=>list.map(r=>({key:r.label,label:r.label,value:total(r)})).sort((a,b)=>Number(a.key===OTHER)-Number(b.key===OTHER));
 const byValue=(list:RankRow[])=>list.sort((a,b)=>b.value-a.value);
 // 在线设备的今日数每 5 秒更新；离线设备只有账本里当天的那一格，日期对不上就不算今天。
 const known=devices.filter(d=>liveOf(d)||d.snapshot);
 return {range,days,loaded:loaded.length,totals,daily:daily.slice(-days),
  today:known.length?known.reduce((n,d)=>n+(liveOf(d)?.today.total??total(d.snapshot!.daily.find(x=>x.day===today)??emptyCounts())),0):null,
  ranks:{models:rows(models),projects:rows(projects),sources:rows(sources),
   // 每台设备只给出用量最高的 20 个，合并后也只有前 20 名是准的。
   sessions:byValue(loaded.flatMap(d=>d.snapshot!.sessions.map(s=>({key:JSON.stringify([d.id,s.source,s.sessionId]),label:streamName(s),value:total(s),device:{id:d.id,label:d.label},...(s.agentId&&(d.status==='ready'||d.status==='loading')?{open:{agentId:s.agentId,hostId:d.id}}:{})})))).slice(0,20),
   devices:byValue(loaded.map(d=>({key:d.id,label:d.label,value:total(d.snapshot!.totals)}))),
  } satisfies Record<Rank,RankRow[]>};
}

/** 哪些设备或日志没有算全，每台设备一句。 */
export function gapsOf(devices:DeviceTokens[],range:TokenRange){
 const some=devices.some(d=>d.snapshot?.range===range);
 return devices.flatMap(d=>{
  const s=d.snapshot?.range===range?d.snapshot:undefined,said:string[]=[],kept=s?`用量停在 ${clock(s.generatedAt)}`:'没有计入';
  if(d.status==='missing')said.push('未接入，没有计入');
  else if(d.status==='offline')said.push(`离线，${kept}`);
  else if(d.snapshotError)said.push(`读取失败，${kept}`);
  else if(d.status==='error')said.push('实时流速读取失败');
  else if(some&&!s)said.push('用量读取中');
  if(s&&!s.coverage.backfill.done)said.push(`正在导入历史日志 ${s.coverage.backfill.filesDone}/${s.coverage.backfill.files}`);
  if(s&&Object.values(s.coverage.truncated??{}).some(Boolean))said.push('日志超过导入上限，较早的没有计入');
  const broken=[...new Set(s?.coverage.roots.filter(r=>r.error).map(r=>r.source.charAt(0).toUpperCase()+r.source.slice(1)))];
  if(broken.length)said.push(`${broken.join('、')} 日志读取失败`);
  return said.length?[(devices.length>1?`${d.label}：`:'')+said.join('，')]:[];
 });
}
