import {useMemo,useState} from 'react';
import {Text,View} from 'react-native';
import {buildQueue,type QueueGroup} from '../shared/handoff-view';
import {taskKey,type HostView} from '../shared/fleet';
import {labels,type Bucket,type Task} from '../shared/model';
import {age} from '../shared/time';
import {Glyph,type Mark} from './icons';
import {WaitMatrix,type MatrixItem} from './matrix';
import {StatusMotion} from './motion';
import {TaskRow} from './task-row';
import {headline,plain,projectName} from './task-text';
import {tone,type,type Palette} from './theme';
import {Button,Empty,sticky} from './ui';

export type QueueGroups=ReturnType<typeof buildQueue>;
/** 每组用哪种状态色和标记；超时未汇报按“卡住”提醒。 */
const faces:Record<QueueGroup,{bucket:Bucket;mark:Mark}>={decide:{bucket:'decision',mark:'decision'},act:{bucket:'action',mark:'action'},blocked:{bucket:'blocked',mark:'blocked'},overdue:{bucket:'blocked',mark:'overdue'},release:{bucket:'review',mark:'review'}};

/** The default home: everything that waits for the user, grouped by what they need to do. */
export function Queue({groups,tasks,hosts,missing,p,now,selected,onOpen,onRelease}:{groups:QueueGroups;tasks:Task[];hosts:HostView[];missing:string[];p:Palette;now:number;selected:string|null;onOpen:(t:Task)=>void;onRelease:(tasks:Task[])=>Promise<void>}){
 const [sent,setSent]=useState<Set<string>>(()=>new Set()),[confirm,setConfirm]=useState(''),[busy,setBusy]=useState(''),[error,setError]=useState<{key:string;text:string}|null>(null);
 const shown=groups.filter(g=>g.tasks.length),waiting=shown.flatMap(g=>g.tasks),total=waiting.length,running=tasks.filter(t=>t.bucket==='running'&&!t.stale&&!waiting.includes(t));
 const offline=hosts.filter(h=>h.status!=='online'),noCard=hosts.filter(h=>missing.includes(h.id)&&h.status==='online');
 const signature=JSON.stringify([shown.map(g=>[g.group,g.tasks.map(t=>[taskKey(t),t.updatedAt,headline(t)])]),running.map(t=>[taskKey(t),t.updatedAt,headline(t)]),p.dark]);
 const dots=useMemo<MatrixItem[]>(()=>[
  ...shown.flatMap(g=>g.tasks.map(t=>({key:taskKey(t),updatedAt:t.updatedAt,color:tone(faces[g.group].bucket,p).mark,title:plain(headline(t)),note:`${g.label} · ${projectName(t)} · ${age(t.updatedAt,now)}`}))),
  ...running.map(t=>({key:taskKey(t),updatedAt:t.updatedAt,color:tone('running',p).mark,live:true,title:plain(headline(t)),note:`${labels.running} · ${projectName(t)} · ${age(t.updatedAt,now)}`})),
 ],[signature]);
 const oldest=waiting.reduce((min,t)=>t.updatedAt<min?t.updatedAt:min,waiting[0]?.updatedAt??'');
 async function release(list:Task[],key:string){
  if(confirm!==key){setConfirm(key);return;}
  setConfirm('');setBusy(key);setError(null);try{await onRelease(list);setSent(prev=>new Set([...prev,...list.map(taskKey)]));}catch(e){setError({key,text:e instanceof Error?e.message:String(e)});}finally{setBusy('');}
 }
 const warning=(text:string)=><Text accessibilityRole="alert" style={{...type.meta,color:tone('blocked',p).text,paddingHorizontal:40,paddingVertical:8,borderBottomWidth:1,borderBottomColor:p.line}}>{text}</Text>;
 const trailing=(t:Task)=>{const key=taskKey(t),on=confirm===key;return <View style={{paddingRight:14,flexShrink:0}}>{busy===key||sent.has(key)?<Text style={{...type.meta,color:p.muted}}>{busy===key?'正在发送…':'已发收尾消息'}</Text>:<Button label={`收尾归档：${t.title}`} text={on?'确认收尾归档':'收尾归档'} onPress={()=>void release([t],key)} p={p} kind={on?'primary':'outline'} small disabled={!!busy}/>}</View>;};
 const note={...type.meta,color:p.muted};
 return <View>
  <View style={{paddingHorizontal:16,paddingTop:14,paddingBottom:12,gap:10,borderBottomWidth:1,borderBottomColor:p.line,zIndex:3}}>
   <View style={{flexDirection:'row',alignItems:'center',gap:8}}>
    <Text accessibilityRole="header" accessibilityLabel={`在等你的事${total?` · ${total}`:''}`} style={{color:p.ink,...type.heading,flex:1}}>在等你的事</Text>
    {!!running.length&&<><StatusMotion bucket="running" color={tone('running',p).mark} p={p}/><Text style={{...type.code,color:p.sub}}>另有 {running.length} 个会话正在跑</Text></>}
   </View>
   <WaitMatrix value={total} items={dots} p={p} now={now} selected={selected} onOpen={key=>{const task=tasks.find(t=>taskKey(t)===key);if(task)onOpen(task);}} label={total?`${total} 件事在等你，最久的 ${age(oldest,now)}更新；另有 ${running.length} 个会话正在跑`:'没有在等你的事'}/>
   {!!offline.length&&<Text style={{...note,color:p.ink}}>{offline.map(h=>h.label).join('、')} 没有同步，它们的会话没有计入。</Text>}
   {!!noCard.length&&<Text style={note}>{noCard.map(h=>h.label).join('、')} 没装新版插件，只能按回复末尾的状态行判断。</Text>}
  </View>
  {!total&&<Empty title={offline.length?'已同步的设备上没有在等你的事':'没有在等你的事'} note={offline.length?'未同步的设备恢复后再确认一次。':'Agent 需要你时会出现在这里。'} p={p}/>}
  {shown.map(g=>{const c=tone(faces[g.group].bucket,p),release1=g.group==='release',confirming=release1&&(confirm==='all'||g.tasks.some(t=>taskKey(t)===confirm));return <View key={g.group}>
   <View style={{...sticky(),flexDirection:'row',alignItems:'center',gap:10,minHeight:32,paddingLeft:16,paddingRight:14,backgroundColor:p.panel,borderBottomWidth:1,borderBottomColor:p.line}}>
    <Glyph mark={faces[g.group].mark} color={c.mark} cut={p.panel}/>
    <Text style={{color:p.ink,fontSize:12.5,lineHeight:18,fontWeight:'600',flex:1}}>{g.label} <Text style={{...type.code,color:p.muted,fontWeight:'400'}}>{g.tasks.length}</Text></Text>
    {release1&&g.tasks.length>1&&<Button label={confirm==='all'?`确认收尾归档全部 ${g.tasks.length} 个`:'全部收尾归档'} onPress={()=>void release(g.tasks,'all')} p={p} kind={confirm==='all'?'primary':'ghost'} small disabled={!!busy}/>}
   </View>
   {release1&&error?.key==='all'&&warning(`部分会话没有发出：${error.text}`)}
   {confirming&&<Text style={{...note,paddingLeft:40,paddingRight:16,paddingVertical:9,borderBottomWidth:1,borderBottomColor:p.line}}>先给会话发一条收尾消息，让它停掉自己启动的进程、清理临时文件。收尾完成且没有要你处理的事，会话自动归档；它提出要你决定或操作的事时，会话留在队列里。</Text>}
   {g.tasks.map(t=>{const key=taskKey(t);return <View key={key}>
    <TaskRow task={t} p={p} now={now} active={selected===key} label={`查看：${t.summary||t.title}`} onOpen={onOpen} mark={g.group==='overdue'?'overdue':undefined} trailing={release1?trailing(t):undefined}
     meta={[t.title!==headline(t)?t.title:'',projectName(t),t.hostLabel,t.handoffFresh?t.handoff?.source==='fork'?'补写的卡':'':'无交接卡'].filter(Boolean).join(' · ')}/>
    {error?.key===key&&warning(`收尾归档没有发出：${error.text}`)}
   </View>;})}
  </View>;})}
 </View>;
}
