import {useContext,useEffect,useMemo,useRef,useState} from 'react';
import {AppState,Pressable,Text,View} from 'react-native';
import type {Task} from '../shared/model';
import {briefVisit,collectBrief,type BriefRow} from '../shared/return-brief';
import {age,when} from '../shared/time';
import {HomeActive} from './home-links';
import {Icon} from './icons';
import {plain,projectName} from './task-text';
import {tone,type,web,type Palette} from './theme';
import {Button,Pane,useInView,useOwnWidth,type Press} from './ui';

function localTimes(){
 try{return web?globalThis.localStorage:undefined;}catch{return undefined;}
}

/** 页面在前台、简报可见且设备已核对才记时。切换分页、读取缓存和后台轮询不会清空简报。 */
function useBriefStart(visible:boolean,now:number,scope:string){
 const [active,setActive]=useState(AppState.currentState!=='background'&&AppState.currentState!=='inactive');
 // 看板时间每 30 秒才更新一次。直接取本地时钟，避免快速返回时误判刚记录的时间来自未来。
 const [since,setSince]=useState(()=>briefVisit(localTimes(),Date.now(),false,scope).since);
 useEffect(()=>{
  const sub=AppState.addEventListener('change',s=>setActive(s==='active'));
  return ()=>sub.remove();
 },[]);
 useEffect(()=>{
  if(!active||!visible)return;
  const timer=setTimeout(()=>setSince(briefVisit(localTimes(),Date.now(),true,scope).since),1200);
  return ()=>clearTimeout(timer);
 },[visible,active,now,scope]);
 return since;
}

const LIMIT=2;
const groups=[
 ['results','新交付','review'],
 ['risks','卡住或超时','blocked'],
 ['follow','待跟进','running'],
] as const;

type Props={tasks:Task[];p:Palette;now:number;onOpen:(task:Task)=>void;ready:boolean;scope:string};
export function ReturnBrief({tasks,p,now,onOpen,ready,scope}:Props){
 const root=useRef<View>(null),[width,onWidth]=useOwnWidth(root),visible=useInView(root);
 const active=useContext(HomeActive);
 const since=useBriefStart(ready&&visible&&active,now,scope);
 const sections=useMemo(()=>collectBrief(tasks,now,since),[tasks,now,since]);
 const [more,setMore]=useState(false);
 const populated=groups.filter(([k])=>sections[k].length);
 const extra=populated.reduce((sum,[k])=>sum+Math.max(0,sections[k].length-LIMIT),0);
 const wide=width>=populated.length*270;
 const title=since===null?'最近 24 小时':'自上次查看后';
 const note=[since===null?'':when(new Date(since).toISOString())+' 起',ready?'':'仅显示已同步的会话'].filter(Boolean).join(' · ');
 function item(row:BriefRow,showAge:boolean){
  const task=row.task;
  const meta=[row.label,showAge?age(task.updatedAt,now):'',projectName(task)].filter(Boolean).join(' · ');
  return <Pressable key={row.key} testID="brief-row" accessibilityRole="button" onPress={()=>onOpen(task)}
   accessibilityLabel={`${row.goal}，${meta}，${row.detail}`}
   style={({pressed,hovered}:Press)=>({paddingHorizontal:6,marginHorizontal:-6,paddingVertical:6,borderRadius:6,backgroundColor:pressed||hovered?p.panel:'transparent',gap:1})}>
   <View style={{flexDirection:'row',alignItems:'center',gap:6}}>
    <Text numberOfLines={1} style={{...type.meta,color:p.muted,flex:1}}>{meta}</Text>
    <Icon name="right" size={12} color={p.muted}/>
   </View>
   <Text numberOfLines={1} style={{...type.row,color:p.ink}}>{plain(row.goal)}</Text>
   {row.detail!==row.goal&&<Text numberOfLines={more?undefined:2} style={{...type.body,color:p.sub,lineHeight:19}}>{plain(row.detail)}</Text>}
  </Pressable>;
 }
 return <View ref={root} onLayout={onWidth} testID="return-brief">
  <Pane title={title} note={note} p={p} right={extra?<Button label={more?'收起':`另有 ${extra} 条`} trailing={more?'up':'down'} expanded={more} small kind="ghost" p={p} onPress={()=>setMore(x=>!x)}/>:undefined}>
   {!populated.length?<Text style={{...type.body,color:p.muted}}>{ready?'没有新交付、卡住或待跟进的事项。':'已同步的会话中暂无变化。'}</Text>:
    <View style={{flexDirection:wide?'row':'column',gap:12}}>
     {populated.map(([key,label,bucket],i)=>{
      const rows=sections[key];
      return <View key={key} style={{minWidth:0,...(wide?{flex:1}:{}),...(i?wide?{borderLeftWidth:1,borderLeftColor:p.line,paddingLeft:12}:{borderTopWidth:1,borderTopColor:p.line,paddingTop:10}:{})}}>
       <Text style={{...type.meta,fontWeight:'600',color:tone(bucket,p).text}}>{label} {rows.length}</Text>
       {(more?rows:rows.slice(0,LIMIT)).map(x=>item(x,key!=='follow'))}
      </View>;
     })}
    </View>}
  </Pane>
 </View>;
}
