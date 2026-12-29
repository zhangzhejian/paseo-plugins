import {memo,useEffect,useMemo,useRef,useState} from 'react';
import {Pressable,Text,View,type ViewStyle} from 'react-native';
import {taskKey} from '../shared/fleet';
import {labels,type Bucket,type Task} from '../shared/model';
import {age} from '../shared/time';
import {combineCost,combineLive,costNote,usd} from '../shared/tokens';
import {projectOf} from '../shared/views';
import {Glyph} from './icons';
import {WaitMatrix,type MatrixItem} from './matrix';
import {ChangeFlash,CountMotion,StatusMotion,useMotionEnabled} from './motion';
import {fmt,type LiveTokenSource,type OverviewProps} from './overview';
import {TaskRow} from './task-row';
import {baseName,headline,plain,projectName} from './task-text';
import {groupLabels,groupOf,groups,groupTone,tone,type,web,type Group,type Palette} from './theme';
import {HostDot,hostWords} from './top-bar';
import {Button,Counter,figure,Pane,Stack,useOwnWidth,type Press} from './ui';

/**
 * 指挥舱：一整块分格面板，像终端里的多窗格。数字、亮点、柱子和日志都来自真实数据；
 * 只有点阵屏上移动的扫光是装饰。循环动效由 useMotionEnabled 控制，暂停或系统减少动态效果时全部停止。
 */
const tokenState={ready:'已接入',missing:'未接入',offline:'离线',loading:'连接中',error:'读取失败'};
const none:LiveTokenSource=()=>[];
const groupBucket:Record<Group,Bucket>={needs:'decision',review:'review',running:'running',other:'unknown'};
type Counts=Record<Group,number>;
const empty=():Counts=>({needs:0,review:0,running:0,other:0});

const Clock=memo(function Clock({now,full,p}:{now:number;full:boolean;p:Palette}){
 const motion=useMotionEnabled(),[time,setTime]=useState(()=>Date.now());
 useEffect(()=>{if(!motion)return;setTime(Date.now());const id=setInterval(()=>setTime(Date.now()),1000);return()=>clearInterval(id);},[motion]);
 const date=new Date(motion?time:now);
 return <Text testID="cockpit-clock" style={{...type.code,fontSize:12,color:p.sub}}>{full?`${date.toLocaleDateString('zh-CN')} `:''}{date.toLocaleTimeString('zh-CN',motion?{hour12:false}:{hour12:false,hour:'2-digit',minute:'2-digit'})}</Text>;
});

/** 近 30 分钟输出速度：每根柱子是固定时长内的平均 tok/s，悬停看具体时刻。 */
function Throughput({values,start,p}:{values:number[];start:number;p:Palette}){
 const root=useRef<View>(null),[width,onWidth]=useOwnWidth(root),[hover,setHover]=useState(-1),span=width>=420?2:width>=250?3:4,color=tone('running',p).mark,height=72;
 const bars=Array.from({length:Math.floor(values.length/span)},(_,i)=>values.slice(i*span,i*span+span).reduce((a,b)=>a+b,0)/(span*10)),peak=Math.max(...bars,0);
 const at=(i:number)=>new Date(start+i*span*10_000).toLocaleTimeString('zh-CN',{hour12:false});
 const tip=hover>=0&&hover<bars.length?hover:-1;
 const plot=<View style={{height,flexDirection:'row',alignItems:'flex-end',gap:1}}>{bars.map((v,i)=><View key={i} style={{flex:1,height:v?Math.max(2,v/peak*height):1,borderTopLeftRadius:1.5,borderTopRightRadius:1.5,backgroundColor:v?color:p.line,opacity:tip<0||tip===i?1:.45}}/>)}</View>;
 return <View ref={root} accessibilityRole="image" accessibilityLabel={`近三十分钟输出速度，峰值 ${fmt(peak)} tok/s`} onLayout={onWidth} style={{gap:5}}>
  <Text style={{...type.code,fontSize:11,color:p.muted}}>{tip>=0?`${at(tip)}  ${fmt(bars[tip])} tok/s`:`峰值 ${fmt(peak)} tok/s`}</Text>
  {web?<div data-testid="throughput" onPointerMove={e=>{const box=e.currentTarget.getBoundingClientRect();setHover(Math.floor((e.clientX-box.left)/box.width*bars.length));}} onPointerLeave={()=>setHover(-1)}>{plot}</div>:plot}
  <View style={{height:1,backgroundColor:p.strong,marginTop:-5}}/>
  <View style={{flexDirection:'row',justifyContent:'space-between'}}>{['-30m','-15m','现在'].map(t=><Text key={t} style={{...type.code,fontSize:11,color:p.muted}}>{t}</Text>)}</View>
 </View>;
}

const Telemetry=memo(function Telemetry({source,narrow,p}:{source:LiveTokenSource;narrow:boolean;p:Palette}){
 const devices=source(),ready=devices.filter(x=>x.status==='ready'&&x.live),live=combineLive(ready.map(x=>x.live!),30),cost=combineCost(ready.map(x=>({label:x.label,live:x.live!}))),any=ready.length>0;
 const small={...type.code,color:p.muted},value={...type.code,color:p.sub};
 const stat=(label:string,text:string)=><Text key={label} style={small}>{label} <Text style={value}>{text}</Text></Text>;
 return <Pane title="实时输出" note="近 60 秒平均" p={p}>
  <View style={{gap:14}}>
   <View style={{flexDirection:'row',flexWrap:'wrap',alignItems:'flex-end',justifyContent:'space-between',columnGap:20,rowGap:6}}>
    <Text style={{color:p.ink,fontSize:44,lineHeight:48,letterSpacing:-1.5,fontWeight:'500'}}>{any?fmt(live.rate):'—'}<Text style={{...type.code,fontSize:13,letterSpacing:0,color:p.muted}}> tok/s</Text></Text>
    <View style={{alignItems:'flex-end',gap:1}}><Text style={{color:p.ink,fontSize:20,lineHeight:26,fontWeight:'500'}}>{any&&cost.usd!==null?`≈ ${usd(cost.usd)}`:'—'}</Text><Text style={{...type.meta,color:p.muted}}>今日花费 · {narrow?'估算':'按 API 标价估算'}</Text></View>
   </View>
   {any?<Throughput values={live.output} start={live.start} p={p}/>:<Text style={{...type.meta,color:p.muted}}>暂无实时数据；零输出与未接入不是同一种状态。</Text>}
   <View style={{gap:4}}>
    <View style={{flexDirection:'row',flexWrap:'wrap',columnGap:16,rowGap:2}}>{stat('读入',any?`${fmt(live.inputRate)} tok/s`:'—')}{stat('调用',any?`${fmt(live.calls)} 次/分`:'—')}{stat('接入',`${ready.length}/${devices.length} 台`)}{devices.filter(x=>x.status!=='ready').map(x=>stat(x.label,tokenState[x.status]))}</View>
    {!!costNote(cost,fmt)&&<Text style={{...type.meta,color:p.muted}}>花费估算：{costNote(cost,fmt)}</Text>}
   </View>
  </View>
 </Pane>;
});

export function Cockpit({tasks,hosts,now,p,onOpen,onShow,liveTokens,effects,onToggleEffects}:OverviewProps&{effects:boolean;onToggleEffects:()=>void}){
 const root=useRef<View>(null),[width,onWidth]=useOwnWidth(root),two=width>=900,four=width>=620;
 const counts=empty(),lists:Record<Group,Task[]>={needs:[],review:[],running:[],other:[]},projects=new Map<string,Counts>(),perHost=new Map<string,{total:number;needs:number}>();
 for(const t of tasks){
  if(t.bucket==='accepted')continue;
  const group=groupOf(t.bucket),project=projects.get(projectOf(t))??empty(),host=t.hostId??(hosts.length===1?hosts[0].id:''),device=perHost.get(host)??{total:0,needs:0};
  counts[group]++;lists[group].push(t);
  project[group]++;projects.set(projectOf(t),project);
  device.total++;if(group==='needs')device.needs++;perHost.set(host,device);
 }
 for(const group of groups)lists[group].sort((a,b)=>a.updatedAt.localeCompare(b.updatedAt));
 const sum=(c:Counts)=>groups.reduce((n,g)=>n+c[g],0),total=sum(counts),open=groups.flatMap(g=>lists[g]);
 const signature=JSON.stringify([open.map(t=>[taskKey(t),t.updatedAt,t.bucket,headline(t)]),p.dark]);
 const dots=useMemo<MatrixItem[]>(()=>open.map(t=>({key:taskKey(t),updatedAt:t.updatedAt,color:groupTone(groupOf(t.bucket),p).mark,live:t.bucket==='running',title:plain(headline(t)),note:`${labels[t.bucket]} · ${projectName(t)} · ${age(t.updatedAt,now)}`})),[signature]);
 const table=[...projects].map(([key,c])=>({key,counts:c,total:sum(c)})).sort((a,b)=>b.counts.needs-a.counts.needs||b.total-a.total||a.key.localeCompare(b.key)),widest=Math.max(1,...table.map(x=>x.total));
 const log=[...tasks].sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)).slice(0,8);
 const scopes:Record<Group,Parameters<typeof onShow>[0]>={needs:{needs:true},review:{bucket:'review'},running:{bucket:'running'},other:{bucket:'unknown'}};
 const row=(t:Task)=><TaskRow key={taskKey(t)} task={t} p={p} now={now} active={false} label={`打开任务：${t.title}`} onOpen={onOpen} meta={[labels[t.bucket],headline(t)!==t.title?t.title:'',projectName(t),t.hostLabel].filter(Boolean).join(' · ')}/>;
 const nothing=(text:string)=><Text style={{...type.meta,color:p.muted,paddingHorizontal:16,paddingVertical:18}}>{text}</Text>;
 const all=(text:string,onPress:()=>void)=><View style={{paddingHorizontal:8,paddingVertical:6}}><Button label={text} trailing="right" onPress={onPress} p={p} kind="ghost" small/></View>;
 const stamp=(iso:string)=>{const d=new Date(iso);return now-d.getTime()<86_400_000?d.toLocaleTimeString('zh-CN',{hour12:false}):d.toLocaleDateString('zh-CN',{month:'2-digit',day:'2-digit'});};
 const hover=({pressed,hovered}:Press):ViewStyle=>({backgroundColor:pressed||hovered?p.panel:'transparent'}),stacked=groups.map(g=>({group:g,color:groupTone(g,p).mark}));

 // 量到宽度前只占位：里面的点阵和柱状图自己也要量宽，先按错的布局画一遍会量错。
 if(!width)return <View ref={root} testID="cockpit" onLayout={onWidth}/>;
 const priority=<Pane title="优先处理" note={counts.needs?`${counts.needs} 项，等得最久的在前`:undefined} right={<Button label="开始处理优先任务" text={counts.needs?'从第一条开始':'查看待验收成果'} trailing="right" onPress={()=>lists.needs[0]?onOpen(lists.needs[0]):onShow({bucket:'review'})} p={p} kind="primary" small/>} p={p} flush>
  {lists.needs.length?lists.needs.slice(0,5).map(row):nothing('目前没有任务需要你介入。')}{lists.needs.length>5&&all(`查看全部 ${lists.needs.length} 项`,()=>onShow({needs:true}))}
 </Pane>;
 const review=<Pane title="待验收成果" note="Agent 说做完了，仍需要你核对证据" p={p} flush last={two}>
  {lists.review.length?lists.review.slice(0,3).map(row):nothing('没有等待验收的成果。')}{lists.review.length>3&&all(`查看全部 ${lists.review.length} 项成果`,()=>onShow({bucket:'review'}))}
 </Pane>;
 const activity=<Pane title="最近动态" note="按会话最后更新时间，最新的在上" p={p} last flush testID="cockpit-log">
  <View style={{paddingVertical:8}}>{log.map(t=>{const c=tone(t.bucket,p);return <Pressable key={taskKey(t)} accessibilityRole="button" accessibilityLabel={`动态：${t.title}`} onPress={()=>onOpen(t)} style={state=>({...hover(state),flexDirection:'row',alignItems:'center',gap:10,height:27,paddingHorizontal:16})}>
   <ChangeFlash signal={`${t.bucket}:${t.revision}:${t.version}`} color={c.mark}/>
   <Text style={{...type.code,color:p.muted,width:62}}>{stamp(t.updatedAt)}</Text><StatusMotion bucket={t.bucket} color={c.mark} p={p} size={12}/>
   <Text numberOfLines={1} style={{...type.meta,color:p.sub,flex:1,minWidth:0}}>{plain(headline(t))}</Text>
   {two&&<Text numberOfLines={1} style={{...type.meta,color:p.muted,width:96}}>{labels[t.bucket]}</Text>}{four&&<Text numberOfLines={1} style={{...type.code,color:p.muted,width:two?170:130}}>{projectName(t)}</Text>}{two&&!!t.hostLabel&&<Text numberOfLines={1} style={{...type.code,color:p.muted,width:170}}>{t.hostLabel}</Text>}
  </Pressable>;})}{!log.length&&nothing('当前范围没有会话。')}</View>
 </Pane>;
 const projectTable=<Pane title="项目" note={`${table.length} 个，需要你的在前`} p={p} testID="cockpit-projects">
  <View style={{gap:0,marginHorizontal:-8}}>
   {!!table.length&&<View style={{flexDirection:'row',alignItems:'center',gap:12,paddingHorizontal:8,height:22}}><Text style={{...type.code,fontSize:11,color:p.muted,flex:1}}>名称</Text><Text style={{...type.code,fontSize:11,color:p.muted,flex:1.3}}>会话构成</Text><Text style={{...type.code,fontSize:11,color:p.muted,width:40,textAlign:'right'}}>需要你</Text><Text style={{...type.code,fontSize:11,color:p.muted,width:30,textAlign:'right'}}>合计</Text></View>}
   {table.slice(0,10).map(x=><Pressable key={x.key} testID="cockpit-project" accessibilityRole="button" accessibilityLabel={`项目：${baseName(x.key)}`} onPress={()=>onShow({project:x.key})} style={state=>({...hover(state),flexDirection:'row',alignItems:'center',gap:12,height:30,paddingHorizontal:8,borderRadius:5})}>
    <Text numberOfLines={1} style={{color:p.ink,fontSize:13,lineHeight:18,flex:1,minWidth:0}}>{baseName(x.key)}</Text>
    <View style={{flex:1.3}}><View style={{width:`${Math.max(8,x.total/widest*100)}%`}}><Stack parts={stacked.map(s=>({value:x.counts[s.group],color:s.color}))} p={p}/></View></View>
    <Text style={{...type.code,color:x.counts.needs?tone('decision',p).text:p.faint,width:40,textAlign:'right'}}>{x.counts.needs}</Text><Text style={{...type.code,color:p.sub,width:30,textAlign:'right'}}>{x.total}</Text>
   </Pressable>)}
   {table.length>10&&<Text style={{...type.meta,color:p.muted,paddingHorizontal:8,paddingTop:6}}>另有 {table.length-10} 个项目，可在筛选里查看。</Text>}
   {!table.length&&<Text style={{...type.meta,color:p.muted,paddingHorizontal:8}}>暂无项目</Text>}
  </View>
 </Pane>;
 const devices=<Pane title="设备" note={hosts.length?`${hosts.filter(h=>h.status==='online').length}/${hosts.length} 在线`:undefined} p={p} last={two}>
  <View style={{marginHorizontal:-8}}>{hosts.map(h=>{const n=perHost.get(h.id)??{total:0,needs:0};return <Pressable key={h.id} accessibilityRole="button" accessibilityLabel={`设备：${h.label}`} onPress={()=>onShow({host:h.id})} style={state=>({...hover(state),paddingHorizontal:8,paddingVertical:6,borderRadius:5,gap:1})}>
   <View style={{flexDirection:'row',alignItems:'center',gap:9}}><HostDot host={h} p={p}/><Text numberOfLines={1} style={{color:p.ink,fontSize:13,lineHeight:18,flex:1,minWidth:0}}>{h.label}</Text><Text style={{...type.code,color:p.muted}}>{h.status==='online'?'':`${hostWords[h.status]} · `}{n.total} 项{n.needs?<Text style={{color:tone('decision',p).text}}> · {n.needs} 需要你</Text>:''}</Text></View>
   {!!h.error&&<Text style={{...type.meta,color:p.muted,paddingLeft:16}}>{h.error}</Text>}
  </Pressable>;})}{!hosts.length&&<Text style={{...type.meta,color:p.muted,paddingHorizontal:8}}>没有设备状态数据</Text>}</View>
 </Pane>;
 const telemetry=<Telemetry source={liveTokens||none} narrow={!four} p={p}/>,legend='每个色块是一个会话，越靠左越久没有更新';

 return <View ref={root} testID="cockpit" onLayout={onWidth} style={{borderWidth:1,borderColor:p.line,borderRadius:10,overflow:'hidden',backgroundColor:p.bg}}>
  <View testID="cockpit-hero" style={{paddingHorizontal:four?20:14,paddingTop:12,paddingBottom:14,gap:12,borderBottomWidth:1,borderBottomColor:p.line,zIndex:3}}>
   <View style={{flexDirection:'row',alignItems:'center',gap:12}}>
    <Text numberOfLines={four?1:2} style={{color:p.ink,...type.body,flexShrink:1}}>{total} 个{four?'会话还没':'未'}验收，{counts.needs?`${counts.needs} 个在等你`:'没有在等你的'}</Text>
    {four?<Text numberOfLines={1} style={{color:p.muted,...type.body,flex:1,minWidth:0}}>{legend}</Text>:<View style={{flex:1}}/>}
    {four&&<Clock now={now} full={two} p={p}/>}
    <Button label={effects?'暂停指挥舱动效':'开启指挥舱动效'} text={four?effects?'暂停动效':'开启动效':effects?'暂停':'开启'} icon={effects?'pause':'play'} onPress={onToggleEffects} p={p} kind="ghost" small/>
   </View>
   {!four&&<Text style={{color:p.muted,...type.meta}}>{legend}</Text>}
   <WaitMatrix hero value={total} items={dots} p={p} now={now} onOpen={key=>{const task=tasks.find(t=>taskKey(t)===key);if(task)onOpen(task);}} label={`任务状态分布：需要你 ${counts.needs}，等你验收 ${counts.review}，正在推进 ${counts.running}，待梳理 ${counts.other}，共 ${total} 个会话未验收`}/>
  </View>
  <View style={{flexDirection:'row',flexWrap:'wrap',borderBottomWidth:1,borderBottomColor:p.line}}>
   {groups.map((g,i)=>{const bucket=groupBucket[g],color=groupTone(g,p),first=lists[g][0];return <Counter key={g} testID="cockpit-count" label={`${groupLabels[g]} ${counts[g]}`} text={groupLabels[g]} note={first?`最久${two?'的':''} ${age(first.updatedAt,now)}${two?'更新':''}`:undefined} index={i} columns={four?4:2} onPress={()=>onShow(scopes[g])} p={p}
    mark={g==='running'&&counts.running?<StatusMotion bucket="running" color={color.mark} p={p}/>:<Glyph mark={bucket==='running'?'unknown':bucket} color={counts[g]?color.mark:p.faint} cut={p.bg}/>}>
    <CountMotion value={counts[g]}><Text style={{...figure,color:counts[g]?p.ink:p.muted}}>{counts[g]}</Text></CountMotion>
   </Counter>;})}
  </View>
  {two?<View style={{flexDirection:'row',borderBottomWidth:1,borderBottomColor:p.line}}><View style={{flex:3,minWidth:0,borderRightWidth:1,borderRightColor:p.line}}>{priority}{review}</View><View style={{flex:2,minWidth:0}}>{telemetry}{projectTable}{devices}</View></View>
   :<>{priority}{telemetry}{review}{projectTable}{devices}</>}
  {activity}
 </View>;
}
