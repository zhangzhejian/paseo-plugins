import {useState} from 'react';
import {ScrollView,Text,View} from 'react-native';
import {stateLabel} from '../shared/handoff-view';
import {artifactLinks,type Task} from '../shared/model';
import {recheckTime} from '../shared/priority';
import {pickedDraft} from '../shared/reply-choice';
import {age} from '../shared/time';
import {DecisionBrief} from './decision-context';
import {HandoffCardView} from './handoff-card';
import {StatusMotion} from './motion';
import type {ReplyApi} from './reply-api';
import {ReplyBar} from './reply-composer';
import {headline,plain,projectName} from './task-text';
import {tone,type,type Palette} from './theme';
import {Button,Disclosure,IconButton,Notice,Section} from './ui';

const taskNameNote=(t:Task)=>t.taskTitleOrigin==='inherited'?'（承接前一个明确请求）':t.taskTitleOrigin==='session'||!t.taskTitle?'（暂用会话名称）':'（用户请求摘录）';

/** 没有交接卡时，回复末尾状态行下面的几条要点；推荐项加重。 */
function CardLines({lines,p}:{lines:string[];p:Palette}){
 return <View style={{gap:5}}>{lines.map((line,i)=>{const recommended=/推荐/.test(line),silent=/不回复|沉默/.test(line);return <View key={i} style={{flexDirection:'row',gap:9}}><Text style={{width:14,textAlign:'center',color:p.muted,...type.body}}>{silent?'↳':'–'}</Text><Text selectable style={{flex:1,minWidth:0,...type.body,color:recommended?p.ink:p.sub,fontWeight:recommended?'600':'400'}}>{plain(line)}</Text></View>;})}</View>;
}

type Props={task:Task;latest:Task|undefined;p:Palette;wide:boolean;
 /** 会话来自多台设备时写出设备名。 */
 host?:boolean;
 onClose:()=>void;openAgent:()=>void;openLink:(url:string)=>void;preview?:boolean;replyApi?:ReplyApi;onPrevious?:()=>void;onNext?:()=>void;position?:string;onRelease?:(task:Task)=>Promise<void>};
/** 检查器：顶部一行是状态、出处和前后切换，中间先结论后依据，底部固定操作区。 */
export function Detail({task:current,latest,p,wide,host,onClose,openAgent,openLink,preview,replyApi,onPrevious,onNext,position,onRelease}:Props){
 const [original,setOriginal]=useState(false),[infoOpen,setInfoOpen]=useState(false),[previousOpen,setPreviousOpen]=useState(false),[releasing,setReleasing]=useState<''|'confirm'|'busy'>(''),[message,setMessage]=useState(''),[picks,setPicks]=useState<Record<number,string>>({});
 const bucket=latest?.bucket??current.bucket,entry=latest?.handoff??current.handoff,fresh=!!entry&&!!(latest?.handoffFresh??current.handoffFresh),stale=!!latest?.stale,busy=['running','initializing'].includes(current.status);
 const links=artifactLinks(current.reply),c=tone(bucket,p),pad=wide?28:16,answerable=fresh&&!!replyApi&&!stale&&!!entry.card.decisions.length&&bucket==='decision'&&!recheckTime(entry.card,entry.at,Date.now())&&!/^(Paseo|宿主)/.test(current.reason),title=plain(headline(current));
 async function release(){if(!onRelease)return;if(releasing!=='confirm'){setReleasing('confirm');return;}setReleasing('busy');setMessage('');try{await onRelease(current);setMessage('已发出收尾消息。你要的事都做完了，会话会自动归档；没做完的会回到「在等你」问你，你回了选项，它做完再归档。');}catch(e){setMessage(`收尾归档没有发出：${e instanceof Error?e.message:String(e)}`);}finally{setReleasing('');}}
 const quiet={color:p.muted,...type.body};
 return <View testID="task-detail" style={{flex:1,minWidth:0,backgroundColor:p.bg}}>
  <View style={{flexDirection:'row',alignItems:'center',gap:7,height:44,paddingLeft:wide?pad:8,paddingRight:10,borderBottomWidth:1,borderBottomColor:p.line}}>
   {!wide&&<IconButton label="关闭详情" icon="left" onPress={onClose} p={p} size={32}/>}
   <StatusMotion bucket={bucket} color={c.mark} p={p}/><Text style={{color:c.text,fontSize:12.5,lineHeight:18,fontWeight:'600'}}>{stateLabel(latest??current)}</Text>
   <Text numberOfLines={1} style={{...type.code,color:p.muted,flex:1,minWidth:0}}>{[projectName(current),host?current.hostLabel:'',age(current.updatedAt)].filter(Boolean).join(' · ')}</Text>
   {!!position&&<Text style={{...type.code,color:p.muted}}>{position}</Text>}
   {(!!onPrevious||!!onNext)&&<View style={{flexDirection:'row'}}><IconButton label="上一条" icon="up" onPress={()=>onPrevious?.()} disabled={!onPrevious} p={p}/><IconButton label="下一条" icon="down" onPress={()=>onNext?.()} disabled={!onNext} p={p}/></View>}
  </View>
  <ScrollView style={{flex:1}} contentContainerStyle={{paddingHorizontal:pad,paddingTop:wide?22:16,paddingBottom:28,gap:20,width:'100%',maxWidth:840}} keyboardShouldPersistTaps="handled">
   {stale&&<Notice kind="blocked" p={p} alert>来源数据尚未核实，下方内容可能不是最新。</Notice>}
   {!!current.warning&&!fresh&&<Notice kind="decision" p={p}>{current.warning}</Notice>}
   {!!message&&<Text accessibilityRole="alert" style={{color:p.ink,...type.body}}>{message}</Text>}
   {fresh&&entry?<HandoffCardView bare entry={entry} p={p} picks={picks} onPick={answerable?(decision,label)=>setPicks(v=>({...v,[decision]:label})):undefined}/>:<>
    <View style={{gap:8}}>
     <Text accessibilityRole="header" selectable style={{color:p.ink,...type.title}}>{title}</Text>
     {busy?<Text style={quiet}>正在处理，完成后会在这里显示结果。</Text>:current.summary&&title!==plain(current.summary)?<Text selectable style={quiet}>{plain(current.summary)}</Text>:null}
    </View>
    {['decision','action'].includes(bucket)?<DecisionBrief context={current.decisionContext} p={p} said={current.summary} stale={stale}/>:!busy&&!!current.card?.length&&<CardLines lines={current.card} p={p}/>}
   </>}
   {!!links.length&&<Section title="链接" p={p}><View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>{links.map(x=><Button key={x.url} label={x.label} trailing="open" onPress={()=>openLink(x.url)} p={p} small/>)}</View></Section>}
   {preview&&<Text style={{color:p.muted,...type.meta}}>这是演示内容，按钮只展示跳转提示，不会发送回复或安装插件。</Text>}
   <View>
    <Disclosure label={original?'收起完整回复':'查看完整回复'} text="完整回复" open={original} onPress={()=>setOriginal(v=>!v)} p={p}><Text selectable style={{color:p.ink,...type.body}}>{current.reply||'当前还没有可显示的回复。'}</Text></Disclosure>
    {!!entry&&!fresh&&<Disclosure label={previousOpen?'收起上一轮交接卡':'查看上一轮交接卡'} text="上一轮交接卡" open={previousOpen} onPress={()=>setPreviousOpen(v=>!v)} p={p}><HandoffCardView entry={entry} p={p} fresh={false}/></Disclosure>}
    <Disclosure label={infoOpen?'收起会话信息':'会话信息'} text="会话信息" open={infoOpen} onPress={()=>setInfoOpen(v=>!v)} p={p}>
     <Text selectable style={{color:p.sub,...type.meta}}>会话名称：{current.title}{'\n'}本轮请求：{current.taskTitle||current.title} {taskNameNote(current)}</Text>
     <Text selectable style={{...type.code,color:p.muted}}>{[current.workspace,[current.hostLabel,current.provider,current.id].filter(Boolean).join(' · '),current.source||'当前没有回复来源'].join('\n')}</Text>
     {!fresh&&!!current.decisionContext?.notes.length&&<Text style={{color:p.muted,...type.meta}}>{current.decisionContext.notes.join('\n')}</Text>}
    </Disclosure>
   </View>
  </ScrollView>
  <ReplyBar task={latest??current} api={replyApi} p={p} openAgent={openAgent} preview={preview} wide={wide}
   suggestion={answerable&&entry?pickedDraft(entry.card,picks):undefined} recommend={answerable&&entry?()=>setPicks(Object.fromEntries(entry.card.decisions.map((d,i)=>[i,d.recommend]))):undefined}>
   {!!onRelease&&!preview&&<><View style={{flex:1}}/><Button label={releasing==='confirm'?'确认收尾归档':'收尾归档'} icon="archive" onPress={()=>void release()} p={p} kind={releasing==='confirm'?'primary':'ghost'} disabled={releasing==='busy'||stale||busy}/></>}
  </ReplyBar>
 </View>;
}
