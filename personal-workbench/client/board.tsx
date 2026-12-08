import {ReplyComposer} from './reply-composer';
import type {ReplyApi} from './reply-api';
import {DecisionBrief} from './decision-context';
import {useWorkViews,Chip,FilterPanel,ViewNotices,viewModes,type PreferenceApi} from './work-views';
import {HandoffCardView} from './handoff-card';
import {Queue} from './queue';
import {scopeTasks,visibleTasks,groupOf,defaultFilter,type ViewFilter} from '../shared/views';
import {useEffect,useRef,useState} from 'react';
import {Pressable,ScrollView,Text,View,useWindowDimensions} from 'react-native';
import {FusionHome,type LiveTokenSource} from './overview';
import {HostFilter,SearchFilter,SyncControl,SyncPanel,ViewTabs} from './top-bar';
import {MotionProvider,StatusMotion,ActivityTrack,ChangeFlash,CountMotion} from './motion';
import {taskKey} from '../shared/fleet';
import {artifactLinks,buckets,labels,type Board,type Bucket,type Task} from '../shared/model';
export type Palette={bg:string;panel:string;ink:string;muted:string;line:string;accent:string;onAccent:string;tint:string};
export const light:Palette={bg:'#F6F7FB',panel:'#FFFFFF',ink:'#22253D',muted:'#73788D',line:'#E8EAF2',accent:'#6155D9',onAccent:'#FFFFFF',tint:'#F0EEFC'};
export const dark:Palette={bg:'#13151F',panel:'#1C1F2D',ink:'#ECECF5',muted:'#A1A5BD',line:'#303447',accent:'#B5AAFF',onAccent:'#211B37',tint:'#302B49'};
export type BoardProps={liveTokens?:LiveTokenSource;replyApi?:ReplyApi;preferences?:PreferenceApi;board:Board|null;loading:boolean;error:string;palette:Palette;refresh:()=>void;detail?:(id:string,hostId?:string)=>Promise<Task>;openAgent:(id:string,hostId?:string)=>void;openLink:(url:string)=>void;release?:(tasks:Task[])=>Promise<void>;missingCards?:string[];preview?:boolean;syncState?:'live'|'connecting'|'fallback'|'paused'|'error';
  /** First view on open; the plugin always starts on the home page (the preview harness may start elsewhere). */
  initialLayout?:Layout};
const tones:Record<Bucket,{color:string;light:string;dark:string;bright:string;icon:string}>={
 decision:{color:'#A65300',light:'#FFF0D6',dark:'#493318',bright:'#FFC76A',icon:'!'},
 action:{color:'#7637BF',light:'#F1E6FF',dark:'#39274D',bright:'#D4ADFF',icon:'↗'},
 blocked:{color:'#BB2839',light:'#FFE7EB',dark:'#4B242E',bright:'#FF9CAA',icon:'×'},
 review:{color:'#076E63',light:'#DDF5EF',dark:'#193F38',bright:'#80DECA',icon:'◈'},
 running:{color:'#185BC6',light:'#E5EEFF',dark:'#233958',bright:'#9EC6FF',icon:'▶'},
 unknown:{color:'#575D70',light:'#ECEEF3',dark:'#343847',bright:'#CACFE0',icon:'?'},
 accepted:{color:'#22733A',light:'#E2F4E5',dark:'#233D2B',bright:'#A4DDAF',icon:'✓'},
};
const tone=(bucket:Bucket,p:Palette)=>({color:p===dark?tones[bucket].bright:tones[bucket].color,bg:p===dark?tones[bucket].dark:tones[bucket].light});
function StatusBadge({bucket,p}:{bucket:Bucket;p:Palette}){const c=tone(bucket,p);return <View accessibilityLabel={labels[bucket]} style={{flexDirection:'row',alignItems:'center',gap:6,alignSelf:'flex-start',backgroundColor:c.bg,borderRadius:7,paddingHorizontal:10,paddingVertical:6}}><StatusMotion bucket={bucket} color={c.color}/><Text style={{color:c.color,fontWeight:'700',fontSize:12}}>{labels[bucket]}</Text></View>;}
function Button({label,text,onPress,p,primary=false,disabled=false,small=false,selected}:{label:string;text?:string;onPress:()=>void;p:Palette;primary?:boolean;disabled?:boolean;small?:boolean;selected?:boolean}){return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={selected===undefined?undefined:{selected}} disabled={disabled} onPress={onPress} style={({pressed})=>({alignSelf:'flex-start',paddingHorizontal:small?11:14,paddingVertical:small?7:10,borderRadius:8,borderWidth:1,borderColor:primary?p.accent:p.line,backgroundColor:primary?p.accent:p.panel,opacity:disabled?.45:pressed?.7:1})}><Text style={{color:primary?p.onAccent:p.ink,fontSize:small?12:13,fontWeight:'600'}}>{text??label}</Text></Pressable>;}
/** Markdown links read as their label in summaries; the full reply keeps the original text. */
const plain=(text:string)=>text.replace(/\[([^\]\n]{1,160})\]\((https?:\/\/[^\s)]+)\)/g,'$1');
function Notice({kind,p,alert=false,children}:{kind:Bucket;p:Palette;alert?:boolean;children:React.ReactNode}){const c=tone(kind,p);return <View style={{backgroundColor:c.bg,borderRadius:8,paddingHorizontal:12,paddingVertical:9}}><Text accessibilityRole={alert?'alert':undefined} style={{color:c.color,fontSize:13,lineHeight:20}}>{children}</Text></View>;}
function Panel({title,p,children}:{title:string;p:Palette;children:React.ReactNode}){return <View style={{backgroundColor:p.bg,borderRadius:10,padding:14,gap:8}}><Text style={{color:p.muted,fontSize:11,fontWeight:'700'}}>{title}</Text>{children}</View>;}
/** Waiting time since the session last changed, e.g. "等了 2 小时". */
export function age(iso:string,now=Date.now()){const m=Math.max(0,Math.floor((now-Date.parse(iso))/60000));if(!Number.isFinite(m))return '';if(m<1)return '刚刚';if(m<60)return `${m} 分钟前`;if(m<1440)return `${Math.floor(m/60)} 小时前`;return `${Math.floor(m/1440)} 天前`;}
/** Keep the latest conclusion prominent; session identity and current request stay distinct. */
const taskNameNote=(t:Task)=>t.taskTitleOrigin==='inherited'?'（承接前一个明确请求）':t.taskTitleOrigin==='session'||!t.taskTitle?'（暂用会话名称）':'（用户请求摘录）';
const headline=(t:Task)=>t.summary&&t.summary!==t.reason?t.summary:(t.taskTitle||t.title);
function CardLines({lines,p,compact=false}:{lines:string[];p:Palette;compact?:boolean}){
  return <View style={{gap:compact?4:7}}>{lines.map((line,i)=>{const recommended=/推荐/.test(line),silent=/不回复|沉默/.test(line);
    return <View key={i} style={{flexDirection:'row',gap:8,alignItems:'flex-start'}}><Text style={{width:14,color:recommended?p.accent:p.muted,fontSize:compact?12:13,lineHeight:compact?19:22,fontWeight:'700'}}>{recommended?'★':silent?'↳':'·'}</Text><Text selectable={!compact} style={{flex:1,color:recommended?p.ink:p.muted,fontWeight:recommended?'600':'400',fontStyle:silent?'italic':'normal',fontSize:compact?12:13,lineHeight:compact?19:22}}>{plain(line)}</Text></View>;})}</View>;
}
function Detail({task,latest,p,onClose,openAgent,openLink,preview,replyApi,onNext,position,onRelease}:{task:Task;latest:Task|undefined;p:Palette;onClose?:()=>void;openAgent:BoardProps['openAgent'];openLink:BoardProps['openLink'];preview?:boolean;replyApi?:ReplyApi;onNext?:()=>void;position?:string;onRelease?:(task:Task)=>Promise<void>}){
  const current=task;
  const [original,setOriginal]=useState(false),[infoOpen,setInfoOpen]=useState(false),[previousOpen,setPreviousOpen]=useState(false),[releasing,setReleasing]=useState<''|'confirm'|'busy'>(''),[message,setMessage]=useState('');
  const links=artifactLinks(current.reply);
  const bucket=latest?.bucket??current.bucket;
  const entry=latest?.handoff??current.handoff,fresh=!!entry&&!!(latest?.handoffFresh??current.handoffFresh);
  const nextStep:Record<Bucket,string>={decision:'到会话中回复 Agent，确认下一步。',action:'查看 Agent 提出的操作，完成后回到会话告知。',blocked:'到会话中查看阻塞原因，确认如何继续。',review:'查看交付结果，确认是否符合你的要求。',running:'Agent 正在处理，暂时无需操作。',unknown:'到会话中查看最新进展。',accepted:'你已核查这一版结果，暂时无需操作。'};
  const actionLabel=['decision','action'].includes(bucket)?'去会话回复':'去会话查看';
  const section=(label:string,open:boolean,toggle:()=>void,closed=label)=><Chip text={open?`收起${label}`:closed} active={open} p={p} onPress={toggle}/>;
  async function release(){if(!onRelease)return;if(releasing!=='confirm'){setReleasing('confirm');return;}setReleasing('busy');setMessage('');try{await onRelease(current);setMessage('已发出收尾消息。Agent 收尾完成且没有要你处理的事，会话会自动归档；否则留在队列里。');}catch(e){setMessage(`收尾归档没有发出：${e instanceof Error?e.message:String(e)}`);}finally{setReleasing('');}}
  return <View style={{backgroundColor:p.panel,borderWidth:1,borderColor:p.line,borderRadius:14,padding:20,gap:16}}>
    <View style={{flexDirection:'row',alignItems:'center',gap:10}}><StatusBadge bucket={bucket} p={p}/><Text numberOfLines={1} style={{color:p.muted,fontSize:12,flex:1,minWidth:0}}>{[preview?'演示会话 · 非真实待办':'',current.hostLabel,age(current.updatedAt)].filter(Boolean).join(' · ')}</Text>{!!position&&<Text style={{color:p.muted,fontSize:12,fontVariant:['tabular-nums']}}>{position}</Text>}{!!onNext&&<Button label="下一条" text="下一条 ›" onPress={onNext} p={p} small/>}{!!onClose&&<Button label="关闭详情" onPress={onClose} p={p} small/>}</View>
    <Text accessibilityRole="header" style={{fontSize:20,fontWeight:'700',color:p.ink,lineHeight:28}}>{current.title}</Text>
    {!!latest?.stale&&<Notice kind="blocked" p={p} alert>来源数据尚未核实，下方内容可能不是最新。</Notice>}
    {!!current.warning&&!fresh&&<Notice kind="decision" p={p}>{current.warning}</Notice>}
    <View style={{flexDirection:'row',flexWrap:'wrap',alignItems:'flex-start',gap:8}}>{!!replyApi&&<ReplyComposer task={latest??current} api={replyApi} p={p} openLink={openLink} openAgent={()=>openAgent(current.id,current.hostId)} preview={preview}/>}<Button label={actionLabel} onPress={()=>openAgent(current.id,current.hostId)} p={p} primary={!replyApi||!['decision','action'].includes(bucket)} disabled={!!latest?.stale}/>{!!onRelease&&!preview&&<Button label={releasing==='confirm'?'确认收尾归档':'收尾归档'} onPress={()=>void release()} p={p} selected={releasing==='confirm'} disabled={releasing==='busy'||!!latest?.stale||['running','initializing'].includes(current.status)}/>}{links.map(x=><Button key={x.url} label={x.label} text={`↗ ${x.label}`} onPress={()=>openLink(x.url)} p={p}/>)}</View>
    {!!message&&<Text accessibilityRole="alert" style={{color:p.accent,lineHeight:22}}>{message}</Text>}
    {fresh&&entry?<HandoffCardView entry={entry} p={p}/>:['decision','action'].includes(bucket)?<DecisionBrief context={current.decisionContext} p={p} stale={!!latest?.stale}/>:<>
    <View style={{gap:6}}><Text style={{color:p.muted,fontSize:12,fontWeight:'600'}}>{['running','accepted'].includes(bucket)?'现在的进展':'需要你做什么'}</Text><Text style={{color:p.ink,fontSize:14,lineHeight:23}}>{nextStep[bucket]}</Text></View>
    <View style={{backgroundColor:p.tint,padding:16,borderRadius:10,gap:10}}><Text style={{color:p.accent,fontSize:12,fontWeight:'700'}}>Agent 的最新回复</Text><Text selectable style={{color:p.ink,fontSize:14,lineHeight:23}}>{['running','initializing'].includes(current.status)?'正在处理，完成后会在这里显示回复。':plain(current.summary)}</Text>{!!current.card?.length&&<CardLines lines={current.card} p={p}/>}</View>
    </>}
    {preview&&<Text style={{color:p.muted,fontSize:11}}>这是演示内容，按钮只展示跳转提示，不会发送回复或安装插件。</Text>}
    <View style={{borderTopWidth:1,borderTopColor:p.line,paddingTop:14,flexDirection:'row',flexWrap:'wrap',gap:7}}>
     {section('完整回复',original,()=>setOriginal(v=>!v),'查看完整回复')}
     {!!entry&&!fresh&&section('上一轮交接卡',previousOpen,()=>setPreviousOpen(v=>!v),'查看上一轮交接卡')}
     {section('会话信息',infoOpen,()=>setInfoOpen(v=>!v))}
    </View>
    {original&&<Panel title="完整回复" p={p}><Text selectable style={{color:p.ink,fontSize:13,lineHeight:22}}>{current.reply||'当前还没有可显示的回复。'}</Text></Panel>}
    {previousOpen&&!!entry&&!fresh&&<Panel title="上一轮交接卡" p={p}><HandoffCardView entry={entry} p={p} fresh={false}/></Panel>}
    {infoOpen&&<Panel title="会话信息" p={p}><Text selectable style={{color:p.muted,fontSize:12,lineHeight:20}}>本轮请求：{current.taskTitle||current.title} {taskNameNote(current)}</Text><Text selectable style={{color:p.muted,fontSize:12,lineHeight:20}}>{current.workspace}{'\n'}{current.provider} · {current.id}</Text><Text selectable style={{color:p.muted,fontSize:11}}>{current.source||'当前没有回复来源'}</Text></Panel>}
  </View>;
}
export type Layout='queue'|'home'|'list';
export function BoardView(props:BoardProps){return <MotionProvider enabled={props.syncState!=='paused'}><BoardContent {...props}/></MotionProvider>;}
function BoardContent(props:BoardProps){
  const {board,loading,error,palette:p,refresh,openAgent,openLink}=props;
  const detailRequest=useRef(0),currentDetail=useRef<Task|null>(null);
  const [detailError,setDetailError]=useState(''),[opening,setOpening]=useState(false);
  const work=useWorkViews(props.preferences);
  const [now,setNow]=useState(Date.now);useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),30000);return()=>clearInterval(timer);},[]);
  const {host:hostFilter,bucket:filter,query}=work.filter;
  const updateFilter=(change:Partial<ViewFilter>)=>work.setFilter(f=>({...f,...change}));
  const setHostFilter=(host:string)=>updateFilter({host}),setFilter=(bucket:Bucket|'all')=>updateFilter({bucket}),setQuery=(query:string)=>updateFilter({query});
  const [selected,setSelected]=useState<Task|null>(null),[filtersOpen,setFiltersOpen]=useState(false);
  // The queue of things waiting for the user is the home page; the command deck and the full list are a tab away.
  const [layout,setLayout]=useState<Layout>(props.initialLayout??'queue');
  const {width}=useWindowDimensions(),wide=width>=1100;
  const openRequest=useRef(0),wideRef=useRef(wide);wideRef.current=wide;
  const hostOptions=board?.hosts??[];
  const viewTitle=({inbox:'收件箱',needs:'现在需要我',focus:'本次专注',later:'稍后处理',everything:'全部记录'})[work.filter.mode];
  const mode=work.filter.mode==='focus'||work.filter.mode==='later'?'inbox':work.filter.mode;
  const all=scopeTasks(board?.tasks??[],{...work.filter,mode},{},now),tasks=visibleTasks(all,work.filter);
  // The latest open request wins; an automatic pick is dropped if the window has narrowed meanwhile.
  async function select(t:Task,auto=false){if(t.stale){setDetailError('数据尚未核实（缓存更新、离线或读取失败），同步成功后再打开详情');return;}const request=++openRequest.current;autoSelected.current=auto;setOpening(true);setDetailError('');try{const next=props.detail?await props.detail(t.id,t.hostId):t;if(request!==openRequest.current||auto&&!wideRef.current)return;currentDetail.current=next;setSelected(next);}catch(e){if(request===openRequest.current)setDetailError(String(e));}finally{if(request===openRequest.current)setOpening(false);}}
  const latestSelected=board?.tasks.find(t=>taskKey(t)=== (selected?taskKey(selected):null))??(selected?.hostId&&!hostOptions.some(h=>h.id===selected.hostId)?{...selected,stale:true}:undefined);
  useEffect(()=>{
    if(!selected||!latestSelected||latestSelected.stale||!props.detail)return;
    const observed=currentDetail.current??selected;
    if(observed.revision===latestSelected.revision&&observed.version===latestSelected.version&&observed.bucket===latestSelected.bucket&&observed.summary===latestSelected.summary&&observed.title===latestSelected.title&&observed.taskTitle===latestSelected.taskTitle)return;
    let active=true;const request=++detailRequest.current;
    void props.detail(selected.id,selected.hostId).then(next=>{if(active&&request===detailRequest.current){currentDetail.current=next;setSelected(next);}}).catch(e=>{if(active)setDetailError(String(e));});
    return()=>{active=false;};
  },[latestSelected?.revision,latestSelected?.version,latestSelected?.bucket,latestSelected?.summary,latestSelected?.title,latestSelected?.taskTitle,latestSelected?.stale,selected?.id,selected?.hostId,selected?.revision,selected?.version]);
  const index=selected?tasks.findIndex(t=>taskKey(t)===taskKey(selected)):-1;
  const nextTask=tasks.slice(index+1).find(t=>!t.stale);
  // Wide screens always show a detail: open the first readable task once per list head, never retry a failed key.
  const tried=useRef(''),autoSelected=useRef(false);
  const [statusOpen,setStatusOpen]=useState(false);
  const head=tasks.find(t=>!t.stale);
  useEffect(()=>{if(!wide||layout!=='list'||selected||opening||!head||tried.current===taskKey(head))return;tried.current=taskKey(head);void select(head,true);},[wide,layout,selected,opening,head&&taskKey(head)]);
  // An automatic pick must not turn into a full-screen detail when the window narrows.
  useEffect(()=>{if(!wide&&autoSelected.current){autoSelected.current=false;tried.current='';setSelected(null);}},[wide]);
  const detailPane=selected?<Detail preview={props.preview} replyApi={props.replyApi} onNext={nextTask?()=>void select(nextTask):undefined} position={index>=0?`${index+1} / ${tasks.length}`:''} key={`${taskKey(selected)}:${selected.revision}:${selected.version}:${selected.bucket}${wide?'':`:${selected.title}:${selected.taskTitle}`}`} task={selected} latest={latestSelected} p={p} onRelease={props.release?task=>props.release!([task]):undefined} onClose={wide?undefined:()=>setSelected(null)} openAgent={openAgent} openLink={openLink}/>:null;
  if(selected&&!wide)return <ScrollView style={{flex:1,backgroundColor:p.bg}} contentContainerStyle={{padding:12}} keyboardShouldPersistTaps="handled">{detailPane}</ScrollView>;
  const count=(bucket:Bucket)=>all.filter(t=>t.bucket===bucket).length;
  const nav=(bucket:Bucket|'all')=>{
    const c=bucket==='all'?{color:p.accent,bg:p.tint}:tone(bucket,p);
    const active=filter===bucket,number=bucket==='all'?visibleTasks(all,{...work.filter,bucket:'all'}).length:count(bucket),label=bucket==='all'?'全部状态':labels[bucket];
    return <Pressable key={bucket} accessibilityRole="button" accessibilityLabel={`${label} ${number}`} accessibilityState={{selected:active}} onPress={()=>{setFilter(bucket);setLayout('list');}} style={({pressed})=>({flexDirection:'row',alignItems:'center',gap:8,paddingHorizontal:10,paddingVertical:wide?8:7,borderRadius:8,backgroundColor:active?c.bg:pressed?p.bg:wide?'transparent':p.panel,borderWidth:wide?0:1,borderColor:active?c.color:p.line,opacity:number||active?1:.6})}>
      {bucket==='all'?<Text style={{color:c.color,fontSize:13,width:16,textAlign:'center'}}>▤</Text>:number>0?<StatusMotion bucket={bucket} color={c.color}/>:<Text style={{color:c.color,fontSize:13,width:16,textAlign:'center'}}>{tones[bucket].icon}</Text>}<Text style={{color:active?c.color:p.ink,fontSize:13,fontWeight:active?'700':'500',flexGrow:wide?1:0}}>{label}</Text><CountMotion value={number}><Text style={{color:number?c.color:p.muted,fontSize:12,fontWeight:'700',fontVariant:['tabular-nums']}}>{number}</Text></CountMotion>
    </Pressable>;
  };
  const modeItem=([mode,text]:readonly [ViewFilter['mode'],string])=>{const active=work.filter.mode===mode||mode==='inbox'&&(work.filter.mode==='focus'||work.filter.mode==='later'),onPress=()=>{updateFilter({mode,bucket:'all'});setLayout('list');};
    return wide?<Pressable key={mode} accessibilityRole="button" accessibilityLabel={text} accessibilityState={{selected:active}} onPress={onPress} style={({pressed})=>({paddingHorizontal:10,paddingVertical:8,borderRadius:8,backgroundColor:active?p.tint:pressed?p.bg:'transparent'})}><Text style={{color:active?p.accent:p.ink,fontSize:13,fontWeight:active?'700':'500'}}>{text}</Text></Pressable>:<Chip key={mode} text={text} p={p} active={active} onPress={onPress}/>;};
  const dashboard=layout==='home';
  const modes=viewModes.filter(([key])=>key!=='focus'&&key!=='later'&&(key!=='needs'||mode==='needs'));
  const sectionLabel=(text:string)=><Text style={{fontSize:11,color:p.muted,fontWeight:'600',paddingHorizontal:10,paddingTop:14,paddingBottom:4}}>{text}</Text>;
  const sync=props.syncState??(props.preview?'live':'connecting');
  const signals={ok:tone('accepted',p).color,warn:tone('decision',p).color,bad:tone('blocked',p).color};
  const layouts=[['queue','队列'],['home','指挥舱'],['list','列表']] as const;
  const projectName=(path:string)=>path.split('/').filter(Boolean).at(-1)||path;
  const notices=[...(board?.warning?[{text:board.warning,tone:tone('decision',p).color}]:[]),...hostOptions.filter(h=>h.status!=='online').map(host=>({text:`${host.label}：${host.error||'正在读取此主机'}${host.updatedAt?` · 最后成功同步 ${new Date(host.updatedAt).toLocaleTimeString()}，列表中为旧数据`:''}`,tone:tone(['loading','cached'].includes(host.status)?'unknown':'blocked',p).color})),...(board?.tasks.some(t=>t.workspaceMetadataMissing)?[{text:'部分工作区信息未读取成功，项目与标签筛选可能不完整；恢复读取后自动补齐。',tone:p.muted}]:[])];
  const custom=JSON.stringify({...work.filter,query:''})!==JSON.stringify(defaultFilter());
  const scopeParts=[work.filter.project&&`项目：${projectName(work.filter.project)}`,work.filter.label&&`标签：${work.filter.label}`,work.filter.sort!=='priority'&&(work.filter.sort==='recent'?'最近更新优先':'最早更新优先'),work.filter.group!=='none'&&(work.filter.group==='project'?'按项目分组':'按状态分组')].filter(Boolean),scopeNote=scopeParts.join(' · '),activeConditions=scopeParts.length;
  const card=(t:Task,index:number)=>{const c=tone(t.bucket,p),active=!!selected&&taskKey(selected)===taskKey(t),pick=['decision','action','blocked'].includes(t.bucket)?t.card?.find(line=>/推荐/.test(line)):undefined;
    return <View key={taskKey(t)} style={{gap:8}}>{work.filter.group!=='none'&&(index===0||groupOf(t,work.filter)!==groupOf(tasks[index-1],work.filter))&&<Text style={{color:p.muted,fontSize:12,fontWeight:'700',paddingTop:index?10:0,paddingHorizontal:2}}>{work.filter.group==='status'?labels[t.bucket]:projectName(groupOf(t,work.filter))}</Text>}
     <Pressable accessibilityRole="button" accessibilityLabel={`查看任务：${t.title}`} accessibilityState={{selected:active}} onPress={()=>void select(t)} style={({pressed})=>({backgroundColor:active?p.tint:pressed?p.bg:p.panel,borderWidth:1,borderColor:active?p.accent:p.line,borderLeftWidth:3,borderLeftColor:c.color,borderRadius:10,overflow:'hidden',paddingVertical:10,paddingHorizontal:13,gap:5,opacity:t.stale?.75:1})}>
      <ChangeFlash signal={`${t.bucket}:${t.revision}:${t.version}`} color={c.color}/>
      <View style={{flexDirection:'row',alignItems:'center',gap:8}}><StatusMotion bucket={t.bucket} color={c.color}/><Text style={{color:c.color,fontWeight:'700',fontSize:12}}>{labels[t.bucket]}</Text>{t.stale&&<Text style={{fontSize:11,color:tone('blocked',p).color,fontWeight:'700'}}>旧数据</Text>}<Text style={{color:p.muted,fontSize:11,marginLeft:'auto'}}>{age(t.updatedAt,now)}</Text></View>
      <Text numberOfLines={2} style={{color:p.ink,fontSize:14,fontWeight:'600',lineHeight:21}}>{plain(headline(t))}</Text>
      {!!pick&&<Text numberOfLines={1} style={{color:p.ink,fontSize:12,lineHeight:18}}><Text style={{color:p.accent,fontWeight:'700'}}>★ </Text>{plain(pick)}</Text>}
      <Text numberOfLines={1} style={{color:p.muted,fontSize:11,lineHeight:17}}>{[headline(t)!==t.title?t.title:'',t.hostLabel,projectName(t.project||t.workspace)].filter(Boolean).join(' · ')}</Text>
      {t.bucket==='running'&&<ActivityTrack color={c.color} background={c.bg}/>}
     </Pressable></View>;};
  return <View style={{flex:1,backgroundColor:p.bg,flexDirection:'row'}}>
    {wide&&<ScrollView style={{width:208,flexGrow:0,backgroundColor:p.panel,borderRightWidth:1,borderRightColor:p.line}} contentContainerStyle={{padding:12,gap:2}}>
      {sectionLabel('视图')}{modes.map(modeItem)}
      {sectionLabel('状态')}{nav('all')}{buckets.map(nav)}
    </ScrollView>}
    <ScrollView style={{flex:1,minWidth:0}} contentContainerStyle={{padding:wide?24:14,gap:14,width:'100%',maxWidth:wide?(dashboard?1280:760):undefined,alignSelf:'center'}} keyboardShouldPersistTaps="handled">
      {/* Row 1: where you are (view tabs) and whether the data is current (sync + refresh). */}
      <View style={{flexDirection:'row',alignItems:'center',gap:12}}>
        <ViewTabs items={layouts} value={layout} onChange={setLayout} p={p}/>
        <SyncControl hosts={hostOptions} sync={sync} loading={loading} preview={props.preview} fetchedAt={board?.fetchedAt} notices={notices} open={statusOpen} onToggle={()=>setStatusOpen(v=>!v)} onRefresh={refresh} p={p} s={signals}/>
      </View>
      {dashboard&&<Text accessibilityRole="header" style={{position:'absolute',width:1,height:1,overflow:'hidden',opacity:0}}>指挥舱</Text>}
      {props.preview&&<Text style={{color:p.muted,fontSize:11}}>交互预览 · 演示数据，与真实会话及验收记录隔离</Text>}
      {!!error&&<Notice kind="blocked" p={p} alert>同步失败：{error}。{board?'下方保留上次数据，请刷新后再操作。':'请重试。'}</Notice>}
      {!!detailError&&<Notice kind="blocked" p={p} alert>详情读取失败：{detailError}</Notice>}
      {statusOpen&&<SyncPanel hosts={hostOptions} sync={sync} notices={notices} onRefresh={refresh} loading={loading} p={p} s={signals}/>}
      {/* Row 2: the scope every view shares — devices, search and combined filters. */}
      <View style={{flexDirection:'row',alignItems:'center',gap:10,flexWrap:'wrap'}}>
        {(hostOptions.length>1||hostOptions.some(h=>h.status!=='online'))&&<HostFilter hosts={hostOptions} value={hostFilter} onChange={setHostFilter} p={p} s={signals}/>}
        <SearchFilter query={query} onQuery={setQuery} filtersOpen={filtersOpen} onToggleFilters={()=>setFiltersOpen(v=>!v)} active={activeConditions} canReset={!filtersOpen&&(custom||!!query)} onReset={()=>work.setFilter(defaultFilter())} p={p}/>
      </View>
      {!wide&&<ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:7}}>{modes.map(modeItem)}</ScrollView>}
      {!wide&&<ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:7}}>{nav('all')}{buckets.map(nav)}</ScrollView>}
      {!filtersOpen&&!!scopeNote&&<Text style={{color:p.muted,fontSize:12}}>当前范围：{scopeNote}</Text>}
      {filtersOpen&&<FilterPanel work={work} board={board} p={p}/>}
      <ViewNotices work={work} p={p}/>
      {opening&&<Text style={{color:p.muted,fontSize:12}}>正在读取任务详情…</Text>}
      {dashboard?<FusionHome liveTokens={props.liveTokens} tasks={all} hosts={hostOptions} p={p} now={now} onOpen={t=>{setLayout('list');void select(t);}} onShow={scope=>{work.setFilter(f=>({...f,bucket:scope.bucket??'all',...(scope.needs?{mode:'needs' as const}:{}),...(scope.host?{host:scope.host}:{}),...(scope.project?{project:scope.project}:{})}));setLayout('list');}}/>:layout==='queue'?<Queue tasks={all} hosts={hostOptions} missing={props.missingCards??[]} p={p} now={now} selected={selected?taskKey(selected):null} onOpen={t=>void select(t)} onRelease={async list=>{await props.release?.(list);if(selected&&list.some(t=>taskKey(t)===taskKey(selected)))setSelected(null);}}/>:<View style={{gap:8}}>
        <View style={{flexDirection:'row',alignItems:'baseline',gap:8}}><Text accessibilityRole="header" style={{color:p.ink,fontSize:20,fontWeight:'700'}}>{viewTitle}{filter==='all'?'':` · ${labels[filter]}`}</Text><Text style={{color:p.muted,fontSize:13,fontVariant:['tabular-nums']}}>{tasks.length}</Text></View>
        {!tasks.length&&<View style={{paddingVertical:40,paddingHorizontal:20,gap:8,alignItems:'center',borderWidth:1,borderColor:p.line,borderStyle:'dashed',borderRadius:10}}><Text style={{color:p.ink,fontSize:15,fontWeight:'600'}}>{loading?'正在读取会话…':query?'没有匹配的任务':'这里暂时没有任务'}</Text><Text style={{color:p.muted,fontSize:12}}>{query||custom?'调整搜索或重置筛选，查看其他工作。':'有新的会话进展时会自动出现在这里。'}</Text></View>}
        {tasks.map(card)}
      </View>}
      <Text style={{color:p.muted,fontSize:11,lineHeight:18}}>交接卡由 Agent 自己写：✓ 表示附了证据，○ 表示只是自述，需要你核查。{'\n'}个人工作台 0.8.0 · 每主机最近 60 个未归档会话{board?.truncated?'（还有会话未加载）':''} · 状态变化自动更新</Text>
    </ScrollView>
    {wide&&!dashboard&&<ScrollView style={{flex:1.25,minWidth:0,borderLeftWidth:1,borderLeftColor:p.line}} contentContainerStyle={{padding:24,gap:14,width:'100%',maxWidth:860,alignSelf:'center'}} keyboardShouldPersistTaps="handled">
      {detailPane??<Text style={{color:p.muted,fontSize:13,lineHeight:20,paddingTop:40,textAlign:'center'}}>{opening?'正在读取任务详情…':tasks.length?'从左侧选择一项查看上下文。':'当前范围没有任务。'}</Text>}
    </ScrollView>}
  </View>;
}
