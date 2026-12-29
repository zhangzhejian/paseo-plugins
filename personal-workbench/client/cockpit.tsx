import {memo,useMemo,useRef,useState} from 'react';
import {Pressable,Text,View,type ViewStyle} from 'react-native';
import {taskKey} from '../shared/fleet';
import {kindLabels,kinds,stateLabel,type Kind} from '../shared/handoff-view';
import {age} from '../shared/time';
import {combineCost,combineLive,costNote,usd} from '../shared/tokens';
import {projectOf} from '../shared/views';
import {Glyph} from './icons';
import {WaitMatrix,type MatrixItem} from './matrix';
import {StatusMotion} from './motion';
import {fmt,type LiveTokenSource,type OverviewProps} from './overview';
import {HostDot,hostWords} from './page-status';
import {baseName,headline,plain,projectName} from './task-text';
import {kindBucket,tone,type,web,type Palette} from './theme';
import {Button,IconButton,Pane,Stack,useOwnWidth,type Press} from './ui';

/**
 * 指挥舱：点阵屏看全局，下面是项目构成和实时输出，一屏放完。数字、亮点和柱子都来自真实数据；
 * 只有点阵屏上移动的扫光是装饰。循环动效由 useMotionEnabled 控制，暂停或系统减少动态效果时全部停止。
 */
const none:LiveTokenSource=()=>[];
type Counts=Record<Kind,number>;
const empty=():Counts=>({needs:0,release:0,running:0,other:0});
const sum=(c:Counts)=>kinds.reduce((n,k)=>n+c[k],0);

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

const Telemetry=memo(function Telemetry({source,last,p}:{source:LiveTokenSource;last:boolean;p:Palette}){
 const devices=source(),ready=devices.filter(x=>x.status==='ready'&&x.live),live=combineLive(ready.map(x=>x.live!),30),cost=combineCost(ready.map(x=>({label:x.label,live:x.live!}))),any=ready.length>0;
 // 设备离线由下面的设备清单说明；这里只补充在线但没有数据的原因。
 const gaps=[...devices.filter(x=>x.status==='missing'||x.status==='error').map(x=>`${x.label} ${x.status==='missing'?'未接入':'读取失败'}`),costNote(cost,fmt)].filter(Boolean).join(' · ');
 return <Pane title="实时输出" note="近 60 秒平均" p={p} last={last}>
  <View style={{gap:12}}>
   <View style={{flexDirection:'row',flexWrap:'wrap',alignItems:'flex-end',justifyContent:'space-between',columnGap:20,rowGap:6}}>
    <Text style={{color:p.ink,fontSize:40,lineHeight:44,letterSpacing:-1.5,fontWeight:'500'}}>{any?fmt(live.rate):'—'}<Text style={{...type.code,fontSize:13,letterSpacing:0,color:p.muted}}> tok/s</Text></Text>
    <View style={{alignItems:'flex-end',gap:1}}><Text style={{color:p.ink,fontSize:20,lineHeight:26,fontWeight:'500'}}>{any&&cost.usd!==null?`≈ ${usd(cost.usd)}`:'—'}</Text><Text style={{...type.meta,color:p.muted}}>今日花费，按 API 标价估算</Text></View>
   </View>
   {any?<Throughput values={live.output} start={live.start} p={p}/>:<Text style={{...type.meta,color:p.muted}}>暂无实时数据；零输出与未接入不是同一种状态。</Text>}
   {!!gaps&&<Text style={{...type.meta,color:p.muted}}>{gaps}</Text>}
  </View>
 </Pane>;
});

export function Cockpit({tasks,hosts,now,p,kindOf,next,onOpen,onShow,liveTokens,effects,onToggleEffects}:OverviewProps&{effects:boolean;onToggleEffects:()=>void}){
 const root=useRef<View>(null),[width,onWidth]=useOwnWidth(root),two=width>=900,wide=width>=620;
 const counts=empty(),projects=new Map<string,Counts>(),perHost=new Map<string,Counts>();
 for(const t of tasks){
  const kind=kindOf(t),project=projects.get(projectOf(t))??empty(),host=t.hostId??(hosts.length===1?hosts[0].id:''),device=perHost.get(host)??empty();
  counts[kind]++;project[kind]++;device[kind]++;projects.set(projectOf(t),project);perHost.set(host,device);
 }
 const total=tasks.length,color=(kind:Kind)=>tone(kindBucket[kind],p).mark;
 const ordered=kinds.flatMap(kind=>tasks.filter(t=>kindOf(t)===kind).sort((a,b)=>a.updatedAt.localeCompare(b.updatedAt)));
 const signature=JSON.stringify([ordered.map(t=>[taskKey(t),t.updatedAt,kindOf(t),stateLabel(t),headline(t)]),p.dark]);
 const dots=useMemo<MatrixItem[]>(()=>ordered.map(t=>({key:taskKey(t),updatedAt:t.updatedAt,color:color(kindOf(t)),live:kindOf(t)==='running',title:plain(headline(t)),note:`${stateLabel(t)} · ${projectName(t)} · ${age(t.updatedAt,now)}`})),[signature]);
 const table=[...projects].map(([key,c])=>({key,counts:c,total:sum(c)})).sort((a,b)=>b.counts.needs-a.counts.needs||b.total-a.total||a.key.localeCompare(b.key)),widest=Math.max(1,...table.map(x=>x.total));
 const hover=({pressed,hovered}:Press):ViewStyle=>({backgroundColor:pressed||hovered?p.panel:'transparent'}),head={...type.code,fontSize:11,color:p.muted};

 // 量到宽度前只占位：里面的点阵和柱状图自己也要量宽，先按错的布局画一遍会量错。
 if(!width)return <View ref={root} testID="cockpit" onLayout={onWidth}/>;
 const projectTable=<Pane title="项目" p={p} testID="cockpit-projects" last={two}>
  <View style={{marginHorizontal:-8}}>
   {!!table.length&&<View style={{flexDirection:'row',alignItems:'center',gap:12,paddingHorizontal:8,height:22}}><Text style={{...head,flex:1}}>名称</Text><Text style={{...head,flex:1.3}}>会话构成</Text><Text style={{...head,width:40,textAlign:'right'}}>在等你</Text><Text style={{...head,width:30,textAlign:'right'}}>合计</Text></View>}
   {table.slice(0,10).map(x=><Pressable key={x.key} testID="cockpit-project" accessibilityRole="button" accessibilityLabel={`项目：${baseName(x.key)}`} onPress={()=>onShow({project:x.key})} style={state=>({...hover(state),flexDirection:'row',alignItems:'center',gap:12,height:30,paddingHorizontal:8,borderRadius:5})}>
    <Text numberOfLines={1} style={{color:p.ink,fontSize:13,lineHeight:18,flex:1,minWidth:0}}>{baseName(x.key)}</Text>
    <View style={{flex:1.3}}><View style={{width:`${Math.max(8,x.total/widest*100)}%`}}><Stack parts={kinds.map(k=>({value:x.counts[k],color:color(k)}))} p={p}/></View></View>
    <Text style={{...type.code,color:x.counts.needs?tone('decision',p).text:p.faint,width:40,textAlign:'right'}}>{x.counts.needs}</Text><Text style={{...type.code,color:p.sub,width:30,textAlign:'right'}}>{x.total}</Text>
   </Pressable>)}
   {table.length>10&&<Text style={{...type.meta,color:p.muted,paddingHorizontal:8,paddingTop:6}}>另有 {table.length-10} 个项目，可在筛选里查看。</Text>}
   {!table.length&&<Text style={{...type.meta,color:p.muted,paddingHorizontal:8}}>当前范围没有会话。</Text>}
  </View>
 </Pane>;
 const devices=hosts.length>1&&<Pane title="设备" p={p} last={two}>
  <View style={{marginHorizontal:-8}}>{hosts.map(h=>{const c=perHost.get(h.id)??empty();return <Pressable key={h.id} accessibilityRole="button" accessibilityLabel={`设备：${h.label}`} onPress={()=>onShow({host:h.id})} style={state=>({...hover(state),flexDirection:'row',alignItems:'center',gap:9,height:30,paddingHorizontal:8,borderRadius:5})}>
   <HostDot host={h} p={p}/><Text numberOfLines={1} style={{color:p.ink,fontSize:13,lineHeight:18,flex:1,minWidth:0}}>{h.label}</Text><Text style={{...type.code,color:p.muted}}>{h.status==='online'?'':`${hostWords[h.status]} · `}{c.needs?<Text style={{color:tone('decision',p).text}}>{c.needs} 在等你 · </Text>:''}{sum(c)} 个</Text>
  </Pressable>;})}</View>
 </Pane>;
 const telemetry=<Telemetry source={liveTokens||none} last={!two||!devices} p={p}/>;

 return <View ref={root} testID="cockpit" onLayout={onWidth} style={{borderWidth:1,borderColor:p.line,borderRadius:10,overflow:'hidden',backgroundColor:p.bg}}>
  <View testID="cockpit-hero" style={{paddingHorizontal:wide?20:14,paddingTop:12,paddingBottom:14,gap:12,borderBottomWidth:1,borderBottomColor:p.line,zIndex:3}}>
   {/* 只说明颜色；数量就在上面的分页标签里，不再写一遍。 */}
   <View style={{flexDirection:'row',flexWrap:'wrap',alignItems:'center',columnGap:16,rowGap:4}}>
    {kinds.map(k=>{const bucket=kindBucket[k];return <View key={k} style={{flexDirection:'row',alignItems:'center',gap:6}}>
     {k==='running'&&counts[k]?<StatusMotion bucket="running" color={color(k)} p={p} size={12}/>:<Glyph mark={bucket==='running'?'unknown':bucket} color={color(k)} cut={p.bg} size={12}/>}
     <Text style={{color:p.sub,...type.meta}}>{kindLabels[k]}</Text>
    </View>;})}
    <View style={{flexDirection:'row',alignItems:'center',gap:8,marginLeft:'auto'}}>
     <IconButton label={effects?'暂停指挥舱动效':'开启指挥舱动效'} icon={effects?'pause':'play'} onPress={onToggleEffects} p={p}/>
     {!!next&&<Button label="处理下一件" trailing="right" onPress={()=>onOpen(next)} p={p} kind="primary" small/>}
    </View>
   </View>
   <WaitMatrix value={total} items={dots} p={p} now={now} onOpen={key=>{const task=tasks.find(t=>taskKey(t)===key);if(task)onOpen(task);}} label={`会话分布：${kinds.map(k=>`${kindLabels[k]} ${counts[k]}`).join('，')}，共 ${total} 个会话；越靠左越久没有更新`}/>
  </View>
  {two?<View style={{flexDirection:'row'}}><View style={{flex:3,minWidth:0,borderRightWidth:1,borderRightColor:p.line}}>{projectTable}</View><View style={{flex:2,minWidth:0}}>{telemetry}{devices}</View></View>
   :<>{projectTable}{devices}{telemetry}</>}
 </View>;
}
