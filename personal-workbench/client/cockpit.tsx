import {useCallback,useLayoutEffect,useMemo,useRef} from 'react';
import {Pressable,Text,View,type ViewStyle} from 'react-native';
import {taskKey} from '../shared/fleet';
import {kindLabels,kinds,stateLabel,type Kind} from '../shared/handoff-view';
import {latestRuns} from '../shared/return-brief';
import {ReturnBrief} from './return-brief';
import {priorityOf,recheckTime} from '../shared/priority';
import {projectSignal,projectSignalLabel} from '../shared/project-signal';
import {when,age} from '../shared/time';
import {projectOf} from '../shared/views';
import {Glyph} from './icons';
import {WaitMatrix,type MatrixItem} from './matrix';
import {StatusMotion} from './motion';
import type {OverviewProps,TokenSource} from './overview';
import {HostDot,hostWords} from './page-status';
import {HomeLinks} from "./home-links";
import {ask,baseName,headline,plain,projectName} from './task-text';
import {kindBucket,tone,type} from './theme';
import {TokenPanes} from './token-panes';
import {Button,IconButton,Pane,Stack,useOwnWidth,type Press} from './ui';

/**
 * 指挥中心：待处理队列、会话分布、项目与设备、用量。数字、亮点和柱子都来自真实数据；
 * 只有点阵屏上移动的扫光是装饰。循环动效由 useMotionEnabled 控制，暂停或系统减少动态效果时全部停止。
 */
const none:TokenSource=()=>[];
type Counts=Record<Kind,number>;
const empty=():Counts=>({needs:0,release:0,running:0,other:0,auto:0});
const sum=(c:Counts)=>kinds.reduce((n,k)=>n+c[k],0);

export function Cockpit({tasks,hosts,now,p,kindOf,loading=false,incomplete=false,queue,onReady,onPane,usage,onOpen,onShow,liveTokens,host,localHost,narrowed=false,openAgent,effects,onToggleEffects}:OverviewProps&{effects:boolean;onToggleEffects:()=>void}){
 const root=useRef<View>(null),[width,onWidth]=useOwnWidth(root),two=width>=900,wide=width>=620;
 // 首次量宽后才挂载内容，首帧绘制前恢复滚动位置。
 useLayoutEffect(()=>{if(width)onReady?.();},[width]);
 const isCurrent=latestRuns(tasks);
 const signals=new Map<string,number>();
 const counts=empty(),projects=new Map<string,Counts>(),perHost=new Map<string,Counts>();
 for(const t of tasks){
  const kind=kindOf(t),project=projects.get(projectOf(t))??empty(),host=t.hostId??(hosts.length===1?hosts[0].id:''),device=perHost.get(host)??empty();
  if(isCurrent(t)||kind==='needs'||t.stale)signals.set(projectOf(t),Math.min(signals.get(projectOf(t))??Infinity,projectSignal(t,kind,now)));
  counts[kind]++;project[kind]++;device[kind]++;projects.set(projectOf(t),project);perHost.set(host,device);
 }
 const total=tasks.length,needs=loading&&!counts.needs?null:counts.needs,color=(kind:Kind)=>tone(kindBucket[kind],p).mark;
 const ordered=kinds.flatMap(kind=>tasks.filter(t=>kindOf(t)===kind).sort((a,b)=>a.updatedAt.localeCompare(b.updatedAt)));
 const signature=JSON.stringify([ordered.map(t=>[taskKey(t),t.updatedAt,kindOf(t),stateLabel(t),headline(t)]),p.dark]);
 const dots=useMemo<MatrixItem[]>(()=>ordered.map(t=>({key:taskKey(t),updatedAt:t.updatedAt,color:color(kindOf(t)),live:kindOf(t)==='running',title:plain(headline(t)),note:`${stateLabel(t)} · ${projectName(t)} · ${age(t.updatedAt,now)}`})),[signature]);
 const table=[...projects].map(([key,c])=>({key,counts:c,total:sum(c),signal:signals.get(key)??9})).sort((a,b)=>a.signal-b.signal||b.counts.needs-a.counts.needs||b.total-a.total||a.key.localeCompare(b.key)),widest=Math.max(1,...table.map(x=>x.total));
 // 清单刷新时会换新的回调；Token 区只认数据，不跟着重画。
 const opener=useRef(openAgent);opener.current=openAgent;const openSession=useCallback((id:string,hostId:string)=>opener.current(id,hostId),[]);
 const hover=({pressed,hovered}:Press):ViewStyle=>({backgroundColor:pressed||hovered?p.panel:'transparent'}),head={...type.code,fontSize:11,color:p.muted};

 // 量到宽度前只占位：里面的点阵和柱状图自己也要量宽，先按错的布局画一遍会量错。
 if(!width)return <View ref={root} testID="cockpit" onLayout={onWidth}/>;
 const projectTable=<Pane title="项目进展" note="按最需关注的会话排序" p={p} testID="cockpit-projects" last>
  <View style={{marginHorizontal:-8}}>
   {!!table.length&&<View style={{flexDirection:'row',alignItems:'center',gap:12,paddingHorizontal:8,height:22}}><Text style={{...head,flex:1}}>名称</Text><Text style={{...head,width:72}}>当前状态</Text>{wide&&<Text style={{...head,flex:1.3}}>会话构成</Text>}<Text style={{...head,width:40,textAlign:'right'}}>在等你</Text><Text style={{...head,width:30,textAlign:'right'}}>合计</Text></View>}
   {table.slice(0,10).map(x=><Pressable key={x.key} testID="cockpit-project" accessibilityRole="button" accessibilityLabel={`项目：${baseName(x.key)}`} onPress={()=>onShow({project:x.key})} style={state=>({...hover(state),flexDirection:'row',alignItems:'center',gap:12,minHeight:wide?36:44,paddingHorizontal:8,borderRadius:5})}>
    <Text numberOfLines={1} style={{color:p.ink,fontSize:13,lineHeight:18,flex:1,minWidth:0}}>{baseName(x.key)}</Text>
    <Text style={{...type.meta,width:72,color:tone(projectSignalLabel(x.signal)[1],p).text}}>{projectSignalLabel(x.signal)[0]}</Text>
    {wide&&<View style={{flex:1.3}}><View style={{width:`${Math.max(8,x.total/widest*100)}%`}}><Stack parts={kinds.map(k=>({value:x.counts[k],color:color(k)}))} p={p}/></View></View>}
    <Text style={{...type.code,color:x.counts.needs?tone('decision',p).text:p.faint,width:40,textAlign:'right'}}>{x.counts.needs}</Text><Text style={{...type.code,color:p.sub,width:30,textAlign:'right'}}>{x.total}</Text>
   </Pressable>)}
   {table.length>10&&<Text style={{...type.meta,color:p.muted,paddingHorizontal:8,paddingTop:6}}>另有 {table.length-10} 个项目，可在筛选里查看。</Text>}
   {!table.length&&<Text style={{...type.meta,color:p.muted,paddingHorizontal:8}}>{loading?'正在核对会话…':'当前范围没有会话。'}</Text>}
  </View>
 </Pane>;
 const devices=!!hosts.length&&<Pane title="设备同步" p={p} last>
  <View style={{marginHorizontal:-8}}>{hosts.map(h=>{const c=perHost.get(h.id)??empty();return <Pressable key={h.id} accessibilityRole="button" accessibilityLabel={`设备：${h.label}`} onPress={()=>onShow({host:h.id})} style={state=>({...hover(state),flexDirection:'row',alignItems:'center',gap:9,minHeight:wide?36:44,paddingHorizontal:8,borderRadius:5})}>
   <HostDot host={h} p={p}/><Text numberOfLines={1} style={{color:p.ink,fontSize:13,lineHeight:18,flex:1,minWidth:0}}>{h.label}</Text><Text style={{...type.code,color:['offline','error','connecting'].includes(h.status)?tone('decision',p).text:p.muted}}>{/* 刚回来核对缓存时只变圆点，不插进文字。 */h.status==='online'||h.status==='cached'?'':`${hostWords[h.status]} · `}{c.needs?<Text style={{color:tone('decision',p).text}}>{c.needs} 在等你 · </Text>:''}{sum(c)} 个</Text>
  </Pressable>;})}</View>
 </Pane>;

 const ready=!loading&&!incomplete&&hosts.every(h=>h.status==='online');
 const sources=onPane&&<HomeLinks p={p} open={onPane} now={now}/>;
 const next=queue[0],line={borderBottomWidth:1,borderBottomColor:p.line};
 const left=two?{flex:1.3,minWidth:0,borderRightWidth:1,borderRightColor:p.line}:line;
 const right=two?{flex:1,minWidth:0}:{};
 const row=two?{flexDirection:'row' as const,...line}:line;
 return <View ref={root} testID="cockpit" onLayout={onWidth} style={{borderWidth:1,borderColor:p.line,borderRadius:10,overflow:'hidden',backgroundColor:p.bg}}>
  <View style={{...row,zIndex:3}}>
   <View style={{...left,paddingTop:wide?4:8}}>
    <Pane title="等你处理" p={p} last right={next?<Button label="处理下一件" trailing="right" onPress={()=>onOpen(next)} p={p} kind="primary" large={!wide}/>:undefined}>
     {queue.map((task,i)=>{
      const level=priorityOf(task,now),high=level==='critical'||level==='urgent';
      const card=task.handoffFresh&&!/^(Paseo|宿主)/.test(task.reason)?task.handoff?.card:undefined;
      const due=card?.attention?.dueBy,overdue=card?.status==='progress'&&level==='urgent';
      const accent=tone(high?'blocked':task.bucket,p);
      const label=overdue?'超时未汇报':level==='critical'?'优先处理':level==='urgent'?'临近或到期':level==='routine'?'日常测试':stateLabel(task);
      const expired=card&&task.handoff&&recheckTime(card,task.handoff.at,now);
      const context=card?.attention?.reason||((high||i===0)&&card?.decisions[0]?.context);
      const question=expired?card.decisions[0].question:overdue?headline(task):ask(task)||headline(task);
      return <Pressable key={taskKey(task)} testID="home-task" accessibilityRole="button" onPress={()=>onOpen(task)}
       style={state=>({...hover(state),marginHorizontal:-8,paddingHorizontal:8,paddingVertical:10,gap:4,borderTopWidth:i?1:0,borderTopColor:p.line})}>
       <View style={{flexDirection:'row',alignItems:'center',gap:10}}>
        <Text style={{...type.meta,fontWeight:'600',color:accent.text,backgroundColor:accent.wash,paddingHorizontal:6,borderRadius:4}}>{label}</Text>
        <Text numberOfLines={1} style={{...type.meta,color:p.muted,flex:1}}>{projectName(task)}</Text>
        <Text style={{...type.meta,color:due&&high?accent.text:p.muted}}>{due?when(due)+(Date.parse(due)<=now?' 已到期':' 前'):age(task.updatedAt,now)+'更新'}</Text>
       </View>
       <Text numberOfLines={2} style={{...type.heading,color:p.ink}}>{plain(question)}</Text>
       {!!context&&context!==question&&<Text style={{...type.body,color:p.sub}} numberOfLines={high?2:1}>{plain(context)}</Text>}
       {expired&&<Text style={{...type.meta,color:tone('decision',p).text}}>方案时间需要重新核对</Text>}
       {overdue&&<Text style={{...type.meta,color:accent.text}}>{ask(task)}</Text>}
     </Pressable>})}
     {!next&&<Text style={{...type.body,paddingVertical:20,color:p.muted}}>{loading?'正在同步待处理事项…':!ready?'部分来源尚未核对，已读会话暂无请求':'已读会话暂无决定或操作请求'}</Text>}
     {!!next&&!ready&&<Text style={{...type.meta,color:tone('decision',p).text}}>{loading?'正在核对更多会话…':incomplete?'部分交接卡或会话未读到，清单可能不全':'部分设备尚未同步，清单可能不全'}</Text>}
     <Button large={!wide} label={next?`查看全部 ${counts.needs} 件`:'打开工作收件箱'} kind="ghost" small p={p} onPress={()=>onShow({kind:'needs'})}/>
    </Pane>
   </View>
   {!two&&sources}
   <View testID="cockpit-hero" style={{...right,paddingHorizontal:wide?18:12,paddingVertical:14,gap:14,justifyContent:'center'}}>
    <View style={{flexDirection:'row',alignItems:'center',gap:10}}>
     <Text style={{fontSize:13,fontWeight:'600',color:p.ink}}>会话活动</Text>
     <View style={{flex:1,alignItems:'flex-start'}}><Button label={`全部 ${loading&&!total?'—':total}`} kind="ghost" small p={p} onPress={()=>onShow({})}/></View>
     <IconButton label={effects?'暂停指挥舱动效':'开启指挥舱动效'} icon={effects?'pause':'play'} onPress={onToggleEffects} p={p}/>
    </View>
   <WaitMatrix onNeeds={()=>onShow({kind:"needs"})} value={needs} items={dots} p={p} now={now} onOpen={key=>{const task=tasks.find(t=>taskKey(t)===key);if(task)onOpen(task);}} label={needs===null?'正在核对会话':`会话分布：${kinds.map(k=>`${kindLabels[k]} ${counts[k]}`).join('，')}，共 ${total} 个会话；越靠左越久没有更新`}/>

    <View style={{flexDirection:'row',flexWrap:'wrap',alignItems:'center',justifyContent:'space-between',columnGap:8,rowGap:0}}>
     {kinds.map(k=>{const bucket=kindBucket[k];return <Pressable key={k} accessibilityRole="button" accessibilityLabel={kindLabels[k]+' '+(loading&&!counts[k]?'—':counts[k])} onPress={()=>onShow({kind:k})} style={state=>({...hover(state),flexDirection:'row',alignItems:'center',gap:5,paddingVertical:6})}>
      {k==='running'&&counts[k]?<StatusMotion bucket="running" color={color(k)} p={p} size={12}/>:<Glyph mark={bucket==='running'?'unknown':bucket} color={color(k)} cut={p.bg} size={12}/>}
      <Text style={{color:p.sub,...type.meta}}>{kindLabels[k]} {loading&&!counts[k]?'—':counts[k]}</Text>
     </Pressable>;})}
    </View>
   </View>
  </View>
  {two&&sources}
  <ReturnBrief scope={localHost??'preview'} tasks={tasks} now={now} p={p} ready={ready} onOpen={onOpen}/>
  <View style={row}>
   <View style={left}>{projectTable}</View>
   <View style={right}>{devices}</View>
  </View>
  <TokenPanes usageRequest={usage} source={liveTokens??none} host={host} localHost={localHost} narrowed={narrowed} width={width} openAgent={openSession} p={p}/>
 </View>;
}
