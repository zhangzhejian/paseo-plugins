import {useEffect,useState} from 'react';
import {ScrollView,Text} from 'react-native';
import {useRpc,useSubscription,type PluginAgentPanelProps} from '@getpaseo/plugin/client';
import {changesRpc,handoffReadRpc} from '../shared/rpc';
import type {HandoffEntry} from '../shared/handoff';
import {HandoffCardView} from './handoff-card';
import {dark,light} from './board';

/** Next to a session: its latest handoff card, refreshed whenever the workbench sees a change. */
export function HandoffPanel(props:PluginAgentPanelProps){
 const read=useRpc(handoffReadRpc),agentId=props.params.agentId;
 const [entry,setEntry]=useState<HandoffEntry|null>(null),[state,setState]=useState<'loading'|'ready'|'error'>('loading'),[tick,setTick]=useState(0);
 useSubscription(changesRpc,{enabled:true,retry:0,host:props.host.id},()=>setTick(n=>n+1));
 useEffect(()=>{let active=true;void read({agentIds:[agentId]}).then(r=>{if(active){setEntry(r[agentId]?.[0]??null);setState('ready');}}).catch(()=>{if(active)setState('error');});return()=>{active=false;};},[read,agentId,tick]);
 const p=parseInt(props.theme.colors.surface0.replace('#','').slice(0,2),16)<128?dark:light;
 return <ScrollView style={{flex:1,backgroundColor:p.panel}} contentContainerStyle={{padding:16,gap:12}}>
  {entry?<HandoffCardView entry={entry} p={p}/>:<Text style={{color:p.muted,fontSize:13,lineHeight:20}}>{state==='loading'?'正在读取交接卡…':state==='error'?'交接卡读取失败，请稍后重开面板。':'这个会话还没有交接卡。交互会话每轮结束时会自动生成；定时任务和后台会话不生成。'}</Text>}
 </ScrollView>;
}
