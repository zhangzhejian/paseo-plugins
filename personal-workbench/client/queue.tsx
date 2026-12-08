import {useState} from 'react';
import {Pressable,Text,View} from 'react-native';
import {buildQueue} from '../shared/handoff-view';
import {taskKey,type HostView} from '../shared/fleet';
import type {Task} from '../shared/model';
import {age,type Palette} from './board';

const project=(t:Task)=>(t.project||t.workspace).split('/').filter(Boolean).at(-1)||t.workspace;

/** One line under the headline: what exactly the user has to do. */
function ask(t:Task){
 const c=t.handoffFresh?t.handoff?.card:undefined;
 if(!c)return t.card?.find(line=>/推荐/.test(line))??'';
 if(c.decisions.length){const d=c.decisions[0];const rec=d.options.find(o=>o.label===d.recommend);return `${c.decisions.length>1?`${c.decisions.length} 个决定 · `:''}${d.question}${rec?` → 推荐 ${rec.label}：${rec.action}`:''}`;}
 if(c.actions.length)return `要你做：${c.actions[0].step}`;
 if(c.status==='progress')return `说好 ${c.nextUpdateBy??''} 前汇报，已超时`;
 if(c.notDone.length)return `没做：${c.notDone[0].text}`;
 if(c.parked.length)return `挂起 ${c.parked.length} 项：${c.parked[0].item}`;
 return '';
}

/** The default home: everything that waits for the user, grouped by what they need to do. */
export function Queue({tasks,hosts,missing,p,now,selected,onOpen,onRelease}:{tasks:Task[];hosts:HostView[];missing:string[];p:Palette;now:number;selected:string|null;onOpen:(t:Task)=>void;onRelease:(tasks:Task[])=>Promise<void>}){
 const groups=buildQueue(tasks,now),[sent,setSent]=useState<Set<string>>(()=>new Set()),[confirm,setConfirm]=useState(''),[busy,setBusy]=useState(''),[error,setError]=useState<{key:string;text:string}|null>(null);
 const offline=hosts.filter(h=>h.status!=='online'),total=groups.reduce((n,g)=>n+g.tasks.length,0),running=tasks.filter(t=>t.bucket==='running').length;
 const noCard=hosts.filter(h=>missing.includes(h.id)&&h.status==='online');
 async function release(list:Task[],key:string){
  if(confirm!==key){setConfirm(key);return;}
  setConfirm('');setBusy(key);setError(null);try{await onRelease(list);setSent(prev=>new Set([...prev,...list.map(taskKey)]));}catch(e){setError({key,text:e instanceof Error?e.message:String(e)});}finally{setBusy('');}
 }
 const item=(t:Task,canRelease:boolean)=>{const key=taskKey(t),line=ask(t),active=selected===key;
  return <View key={key} style={{gap:4}}><View style={{flexDirection:'row',alignItems:'center',gap:8}}>
   <Pressable accessibilityRole="button" accessibilityLabel={`查看：${t.summary||t.title}`} accessibilityState={{selected:active}} onPress={()=>onOpen(t)} style={({pressed})=>({flex:1,minWidth:0,backgroundColor:active?p.tint:pressed?p.bg:p.panel,borderWidth:1,borderColor:active?p.accent:p.line,borderRadius:10,padding:12,gap:4})}>
    <Text numberOfLines={2} style={{color:p.ink,fontSize:14,fontWeight:'600',lineHeight:21}}>{t.summary||t.taskTitle||t.title}</Text>
    {!!line&&<Text numberOfLines={1} style={{color:p.ink,fontSize:12,lineHeight:18}}>{line}</Text>}
    <Text numberOfLines={1} style={{color:p.muted,fontSize:11,lineHeight:17}}>{[t.title!==t.summary?t.title:'',project(t),t.hostLabel,`等了 ${age(t.updatedAt,now).replace('前','')}`,t.handoff?.source==='fork'&&t.handoffFresh?'补写的卡':t.handoffFresh?'':'无交接卡 · 规则摘录'].filter(Boolean).join(' · ')}</Text>
   </Pressable>
   {canRelease&&busy===key&&<Text style={{color:p.muted,fontSize:12}}>正在发送…</Text>}
   {canRelease&&sent.has(key)&&<Text style={{color:p.muted,fontSize:12}}>已发收尾消息</Text>}
   {canRelease&&!sent.has(key)&&busy!==key&&<Pressable accessibilityRole="button" accessibilityLabel={`收尾归档：${t.title}`} disabled={!!busy} onPress={()=>void release([t],key)} style={{paddingHorizontal:10,paddingVertical:8,borderRadius:8,borderWidth:1,borderColor:confirm===key?p.accent:p.line,backgroundColor:confirm===key?p.accent:'transparent'}}><Text style={{color:confirm===key?p.onAccent:p.muted,fontSize:12,fontWeight:'600'}}>{confirm===key?'确认收尾归档':'收尾归档'}</Text></Pressable>}
  </View>
   {error?.key===key&&<Text accessibilityRole="alert" style={{color:p.ink,fontSize:12,lineHeight:18}}>收尾归档没有发出：{error.text}</Text>}
  </View>;};
 return <View style={{gap:18}}>
  <View style={{gap:4}}>
   <Text accessibilityRole="header" style={{color:p.ink,fontSize:20,fontWeight:'700'}}>在等你的事{total?` · ${total}`:''}</Text>
   {(!!hosts.length||!!running)&&<Text style={{color:p.muted,fontSize:12,lineHeight:19}}>{[hosts.some(h=>h.status==='online')?`${hosts.filter(h=>h.status==='online').map(h=>h.label).join('、')} 已同步`:'',running?`另有 ${running} 个会话正在跑`:''].filter(Boolean).join(' · ')}</Text>}
   {!!offline.length&&<Text style={{color:p.ink,fontSize:12,lineHeight:19}}>{offline.map(h=>h.label).join('、')} 没有同步，它们的会话没有计入。</Text>}
   {!!noCard.length&&<Text style={{color:p.muted,fontSize:12,lineHeight:19}}>{noCard.map(h=>h.label).join('、')} 没装新版插件，只能按回复末尾的状态行判断。</Text>}
  </View>
  {!total&&<View style={{paddingVertical:36,alignItems:'center',gap:6,borderWidth:1,borderColor:p.line,borderStyle:'dashed',borderRadius:10}}>
   <Text style={{color:p.ink,fontSize:15,fontWeight:'600'}}>{offline.length?'已同步的设备上没有在等你的事':'没有在等你的事'}</Text>
   {!!offline.length&&<Text style={{color:p.muted,fontSize:12}}>未同步的设备恢复后再确认一次。</Text>}
  </View>}
  {groups.filter(g=>g.tasks.length).map(g=><View key={g.group} style={{gap:8}}>
   <View style={{flexDirection:'row',alignItems:'center',gap:10}}>
    <Text style={{color:p.ink,fontSize:14,fontWeight:'700',flex:1}}>{g.label} <Text style={{color:p.muted,fontWeight:'500'}}>{g.tasks.length}</Text></Text>
    {g.group==='release'&&g.tasks.length>1&&<Pressable accessibilityRole="button" disabled={!!busy} onPress={()=>void release(g.tasks,'all')}><Text style={{color:p.accent,fontSize:12,fontWeight:'600'}}>{confirm==='all'?`确认收尾归档全部 ${g.tasks.length} 个`:'全部收尾归档'}</Text></Pressable>}
   </View>
   {g.group==='release'&&error?.key==='all'&&<Text accessibilityRole="alert" style={{color:p.ink,fontSize:12,lineHeight:18}}>部分会话没有发出：{error.text}</Text>}
   {g.group==='release'&&<Text style={{color:p.muted,fontSize:11,lineHeight:17}}>收尾归档：先给会话发一条收尾消息，让它停掉自己启动的进程、清理临时文件等。收尾完成且没有要你处理的事，会话自动归档；它提出要你决定或操作的事时，会话留在队列里。</Text>}
   {g.tasks.map(t=>item(t,g.group==='release'))}
  </View>)}
 </View>;
}
