import {useState} from 'react';
import {ScrollView,Text,View} from 'react-native';
import {artifactLinks,labels,type Bucket,type Task} from '../shared/model';
import {pickedDraft} from '../shared/reply-choice';
import {age} from '../shared/time';
import {DecisionBrief} from './decision-context';
import {HandoffCardView} from './handoff-card';
import {StatusMotion} from './motion';
import type {ReplyApi} from './reply-api';
import {ReplyBar} from './reply-composer';
import {plain,projectName} from './task-text';
import {tone,type,type Palette} from './theme';
import {Button,Disclosure,IconButton,Notice} from './ui';

const nextStep:Record<Bucket,string>={decision:'到会话中回复 Agent，确认下一步。',action:'查看 Agent 提出的操作，完成后回到会话告知。',blocked:'到会话中查看阻塞原因，确认如何继续。',review:'查看交付结果，确认是否符合你的要求。',running:'Agent 正在处理，暂时无需操作。',unknown:'到会话中查看最新进展。',accepted:'你已核查这一版结果，暂时无需操作。'};
const taskNameNote=(t:Task)=>t.taskTitleOrigin==='inherited'?'（承接前一个明确请求）':t.taskTitleOrigin==='session'||!t.taskTitle?'（暂用会话名称）':'（用户请求摘录）';

/** 没有交接卡时，回复末尾状态行下面的几条要点；推荐项加重。 */
function CardLines({lines,p}:{lines:string[];p:Palette}){
 return <View style={{gap:5}}>{lines.map((line,i)=>{const recommended=/推荐/.test(line),silent=/不回复|沉默/.test(line);return <View key={i} style={{flexDirection:'row',gap:9}}><Text style={{width:14,textAlign:'center',color:p.muted,...type.body}}>{silent?'↳':'–'}</Text><Text selectable style={{flex:1,minWidth:0,...type.body,color:recommended?p.ink:p.sub,fontWeight:recommended?'600':'400'}}>{plain(line)}</Text></View>;})}</View>;
}

type Props={task:Task;latest:Task|undefined;p:Palette;wide:boolean;onClose:()=>void;openAgent:()=>void;openLink:(url:string)=>void;preview?:boolean;replyApi?:ReplyApi;onPrevious?:()=>void;onNext?:()=>void;position?:string;onRelease?:(task:Task)=>Promise<void>};
/** 检查器：顶部是位置和前后切换，中间滚动看内容，底部固定操作区。 */
export function Detail({task:current,latest,p,wide,onClose,openAgent,openLink,preview,replyApi,onPrevious,onNext,position,onRelease}:Props){
 const [original,setOriginal]=useState(false),[infoOpen,setInfoOpen]=useState(false),[previousOpen,setPreviousOpen]=useState(false),[releasing,setReleasing]=useState<''|'confirm'|'busy'>(''),[message,setMessage]=useState(''),[picks,setPicks]=useState<Record<number,string>>({});
 const bucket=latest?.bucket??current.bucket,entry=latest?.handoff??current.handoff,fresh=!!entry&&!!(latest?.handoffFresh??current.handoffFresh),stale=!!latest?.stale;
 const links=artifactLinks(current.reply),c=tone(bucket,p),pad=wide?28:16,answerable=fresh&&!!replyApi&&!stale&&!!entry.card.decisions.length&&bucket==='decision';
 async function release(){if(!onRelease)return;if(releasing!=='confirm'){setReleasing('confirm');return;}setReleasing('busy');setMessage('');try{await onRelease(current);setMessage('已发出收尾消息。Agent 收尾完成且没有要你处理的事，会话会自动归档；否则留在队列里。');}catch(e){setMessage(`收尾归档没有发出：${e instanceof Error?e.message:String(e)}`);}finally{setReleasing('');}}
 return <View testID="task-detail" style={{flex:1,minWidth:0,backgroundColor:p.bg}}>
  <View style={{flexDirection:'row',alignItems:'center',gap:4,height:44,paddingLeft:wide?pad:8,paddingRight:10,borderBottomWidth:1,borderBottomColor:p.line}}>
   {!wide&&<IconButton label="关闭详情" icon="left" onPress={onClose} p={p} size={32}/>}
   <Text numberOfLines={1} style={{...type.code,color:p.muted,flex:1,minWidth:0}}>{projectName(current)}<Text style={{color:p.faint}}> / </Text>{current.provider}</Text>
   {!!position&&<Text style={{...type.code,color:p.muted,marginRight:4}}>{position}</Text>}
   {(!!onPrevious||!!onNext)&&<><IconButton label="上一条" icon="up" onPress={()=>onPrevious?.()} disabled={!onPrevious} p={p}/><IconButton label="下一条" icon="down" onPress={()=>onNext?.()} disabled={!onNext} p={p}/></>}
  </View>
  <ScrollView style={{flex:1}} contentContainerStyle={{paddingHorizontal:pad,paddingTop:wide?22:16,paddingBottom:28,gap:20,width:'100%',maxWidth:840}} keyboardShouldPersistTaps="handled">
   <View style={{gap:8}}>
    <View style={{flexDirection:'row',alignItems:'center',flexWrap:'wrap',columnGap:7,rowGap:2}}><StatusMotion bucket={bucket} color={c.mark} p={p}/><Text style={{color:c.text,fontSize:12.5,lineHeight:18,fontWeight:'600'}}>{labels[bucket]}</Text><Text style={{...type.meta,color:p.muted,flexShrink:1}}>{[preview?'演示会话 · 非真实待办':'',current.hostLabel,age(current.updatedAt)].filter(Boolean).join(' · ')}</Text></View>
    {/* 有交接卡时结论是主标题，会话名退成一行说明。 */}
    <Text accessibilityRole="header" selectable style={fresh?{color:p.sub,...type.body}:{color:p.ink,...type.title}}>{current.title}</Text>
   </View>
   {stale&&<Notice kind="blocked" p={p} alert>来源数据尚未核实，下方内容可能不是最新。</Notice>}
   {!!current.warning&&!fresh&&<Notice kind="decision" p={p}>{current.warning}</Notice>}
   {!!message&&<Text accessibilityRole="alert" style={{color:p.ink,...type.body}}>{message}</Text>}
   {fresh&&entry?<HandoffCardView entry={entry} p={p} picks={picks} onPick={answerable?(decision,label)=>setPicks(v=>({...v,[decision]:label})):undefined}/>
    :['decision','action'].includes(bucket)?<DecisionBrief context={current.decisionContext} p={p} stale={stale}/>
    :<>
     <View style={{gap:4}}><Text style={{color:p.sub,fontSize:12.5,lineHeight:18,fontWeight:'600'}}>{['running','accepted'].includes(bucket)?'现在的进展':'需要你做什么'}</Text><Text style={{color:p.ink,...type.body}}>{nextStep[bucket]}</Text></View>
     <View style={{borderWidth:1,borderColor:p.line,borderRadius:8,overflow:'hidden'}}><Text style={{color:p.sub,fontSize:12.5,lineHeight:18,fontWeight:'600',paddingHorizontal:14,paddingVertical:9,backgroundColor:p.panel,borderBottomWidth:1,borderBottomColor:p.line}}>Agent 的最新回复</Text><View style={{padding:14,gap:10}}><Text selectable style={{color:p.ink,fontSize:14,lineHeight:23}}>{['running','initializing'].includes(current.status)?'正在处理，完成后会在这里显示回复。':plain(current.summary)}</Text>{!!current.card?.length&&<CardLines lines={current.card} p={p}/>}</View></View>
    </>}
   {preview&&<Text style={{color:p.muted,...type.meta}}>这是演示内容，按钮只展示跳转提示，不会发送回复或安装插件。</Text>}
   <View>
    <Disclosure label={original?'收起完整回复':'查看完整回复'} text="完整回复" open={original} onPress={()=>setOriginal(v=>!v)} p={p}><Text selectable style={{color:p.ink,...type.body}}>{current.reply||'当前还没有可显示的回复。'}</Text></Disclosure>
    {!!entry&&!fresh&&<Disclosure label={previousOpen?'收起上一轮交接卡':'查看上一轮交接卡'} text="上一轮交接卡" open={previousOpen} onPress={()=>setPreviousOpen(v=>!v)} p={p}><HandoffCardView entry={entry} p={p} fresh={false}/></Disclosure>}
    <Disclosure label={infoOpen?'收起会话信息':'会话信息'} text="会话信息" open={infoOpen} onPress={()=>setInfoOpen(v=>!v)} p={p}><Text selectable style={{color:p.sub,...type.meta}}>本轮请求：{current.taskTitle||current.title} {taskNameNote(current)}</Text><Text selectable style={{...type.code,color:p.muted}}>{current.workspace}{'\n'}{current.provider} · {current.id}</Text><Text selectable style={{...type.code,color:p.muted}}>{current.source||'当前没有回复来源'}</Text></Disclosure>
   </View>
  </ScrollView>
  <ReplyBar task={latest??current} api={replyApi} p={p} openAgent={openAgent} openLabel={['decision','action'].includes(bucket)?'去会话回复':'去会话查看'} preview={preview}
   suggestion={answerable&&entry?pickedDraft(entry.card,picks):undefined} recommend={answerable&&entry?()=>setPicks(Object.fromEntries(entry.card.decisions.map((d,i)=>[i,d.recommend]))):undefined}>
   {!!onRelease&&!preview&&<Button label={releasing==='confirm'?'确认收尾归档':'收尾归档'} icon="archive" onPress={()=>void release()} p={p} kind={releasing==='confirm'?'primary':'outline'} disabled={releasing==='busy'||stale||['running','initializing'].includes(current.status)}/>}
   {links.map(x=><Button key={x.url} label={x.label} trailing="open" onPress={()=>openLink(x.url)} p={p} kind="ghost"/>)}
  </ReplyBar>
 </View>;
}
