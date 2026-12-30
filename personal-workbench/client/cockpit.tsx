import {useCallback,useMemo,useRef} from 'react';
import {Pressable,Text,View,type ViewStyle} from 'react-native';
import {taskKey} from '../shared/fleet';
import {kindLabels,kinds,stateLabel,type Kind} from '../shared/handoff-view';
import {age} from '../shared/time';
import {projectOf} from '../shared/views';
import {Glyph} from './icons';
import {WaitMatrix,type MatrixItem} from './matrix';
import {StatusMotion} from './motion';
import type {OverviewProps,TokenSource} from './overview';
import {HostDot,hostWords} from './page-status';
import {baseName,headline,plain,projectName} from './task-text';
import {kindBucket,tone,type} from './theme';
import {TokenPanes} from './token-panes';
import {Button,IconButton,Pane,Stack,useOwnWidth,type Press} from './ui';

/**
 * 指挥舱：点阵屏看全局，下面依次是 Token 的流速、用量和排行，项目构成，设备。数字、亮点和柱子都来自真实数据；
 * 只有点阵屏上移动的扫光是装饰。循环动效由 useMotionEnabled 控制，暂停或系统减少动态效果时全部停止。
 */
const none:TokenSource=()=>[];
type Counts=Record<Kind,number>;
const empty=():Counts=>({needs:0,release:0,running:0,other:0});
const sum=(c:Counts)=>kinds.reduce((n,k)=>n+c[k],0);

export function Cockpit({tasks,hosts,now,p,kindOf,loading=false,next,onOpen,onShow,liveTokens,host,localHost,narrowed=false,openAgent,effects,onToggleEffects}:OverviewProps&{effects:boolean;onToggleEffects:()=>void}){
 const root=useRef<View>(null),[width,onWidth]=useOwnWidth(root),two=width>=900,wide=width>=620;
 const counts=empty(),projects=new Map<string,Counts>(),perHost=new Map<string,Counts>();
 for(const t of tasks){
  const kind=kindOf(t),project=projects.get(projectOf(t))??empty(),host=t.hostId??(hosts.length===1?hosts[0].id:''),device=perHost.get(host)??empty();
  counts[kind]++;project[kind]++;device[kind]++;projects.set(projectOf(t),project);perHost.set(host,device);
 }
 const total=tasks.length,needs=loading&&!counts.needs?null:counts.needs,color=(kind:Kind)=>tone(kindBucket[kind],p).mark;
 const ordered=kinds.flatMap(kind=>tasks.filter(t=>kindOf(t)===kind).sort((a,b)=>a.updatedAt.localeCompare(b.updatedAt)));
 const signature=JSON.stringify([ordered.map(t=>[taskKey(t),t.updatedAt,kindOf(t),stateLabel(t),headline(t)]),p.dark]);
 const dots=useMemo<MatrixItem[]>(()=>ordered.map(t=>({key:taskKey(t),updatedAt:t.updatedAt,color:color(kindOf(t)),live:kindOf(t)==='running',title:plain(headline(t)),note:`${stateLabel(t)} · ${projectName(t)} · ${age(t.updatedAt,now)}`})),[signature]);
 const table=[...projects].map(([key,c])=>({key,counts:c,total:sum(c)})).sort((a,b)=>b.counts.needs-a.counts.needs||b.total-a.total||a.key.localeCompare(b.key)),widest=Math.max(1,...table.map(x=>x.total));
 // 清单刷新时会换新的回调；Token 区只认数据，不跟着重画。
 const opener=useRef(openAgent);opener.current=openAgent;const openSession=useCallback((id:string,hostId:string)=>opener.current(id,hostId),[]);
 const hover=({pressed,hovered}:Press):ViewStyle=>({backgroundColor:pressed||hovered?p.panel:'transparent'}),head={...type.code,fontSize:11,color:p.muted};

 // 量到宽度前只占位：里面的点阵和柱状图自己也要量宽，先按错的布局画一遍会量错。
 if(!width)return <View ref={root} testID="cockpit" onLayout={onWidth}/>;
 const projectTable=<Pane title="项目" p={p} testID="cockpit-projects" last={two||hosts.length<=1}>
  <View style={{marginHorizontal:-8}}>
   {!!table.length&&<View style={{flexDirection:'row',alignItems:'center',gap:12,paddingHorizontal:8,height:22}}><Text style={{...head,flex:1}}>名称</Text><Text style={{...head,flex:1.3}}>会话构成</Text><Text style={{...head,width:40,textAlign:'right'}}>在等你</Text><Text style={{...head,width:30,textAlign:'right'}}>合计</Text></View>}
   {table.slice(0,10).map(x=><Pressable key={x.key} testID="cockpit-project" accessibilityRole="button" accessibilityLabel={`项目：${baseName(x.key)}`} onPress={()=>onShow({project:x.key})} style={state=>({...hover(state),flexDirection:'row',alignItems:'center',gap:12,height:30,paddingHorizontal:8,borderRadius:5})}>
    <Text numberOfLines={1} style={{color:p.ink,fontSize:13,lineHeight:18,flex:1,minWidth:0}}>{baseName(x.key)}</Text>
    <View style={{flex:1.3}}><View style={{width:`${Math.max(8,x.total/widest*100)}%`}}><Stack parts={kinds.map(k=>({value:x.counts[k],color:color(k)}))} p={p}/></View></View>
    <Text style={{...type.code,color:x.counts.needs?tone('decision',p).text:p.faint,width:40,textAlign:'right'}}>{x.counts.needs}</Text><Text style={{...type.code,color:p.sub,width:30,textAlign:'right'}}>{x.total}</Text>
   </Pressable>)}
   {table.length>10&&<Text style={{...type.meta,color:p.muted,paddingHorizontal:8,paddingTop:6}}>另有 {table.length-10} 个项目，可在筛选里查看。</Text>}
   {!table.length&&<Text style={{...type.meta,color:p.muted,paddingHorizontal:8}}>{loading?'正在核对会话…':'当前范围没有会话。'}</Text>}
  </View>
 </Pane>;
 const devices=hosts.length>1&&<Pane title="设备" p={p} last>
  <View style={{marginHorizontal:-8}}>{hosts.map(h=>{const c=perHost.get(h.id)??empty();return <Pressable key={h.id} accessibilityRole="button" accessibilityLabel={`设备：${h.label}`} onPress={()=>onShow({host:h.id})} style={state=>({...hover(state),flexDirection:'row',alignItems:'center',gap:9,height:30,paddingHorizontal:8,borderRadius:5})}>
   <HostDot host={h} p={p}/><Text numberOfLines={1} style={{color:p.ink,fontSize:13,lineHeight:18,flex:1,minWidth:0}}>{h.label}</Text><Text style={{...type.code,color:p.muted}}>{/* 刚回来核对缓存时只变圆点，不插进文字。 */h.status==='online'||h.status==='cached'?'':`${hostWords[h.status]} · `}{c.needs?<Text style={{color:tone('decision',p).text}}>{c.needs} 在等你 · </Text>:''}{sum(c)} 个</Text>
  </Pressable>;})}</View>
 </Pane>;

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
   <WaitMatrix value={needs} items={dots} p={p} now={now} onOpen={key=>{const task=tasks.find(t=>taskKey(t)===key);if(task)onOpen(task);}} label={needs===null?'正在核对会话':`会话分布：${kinds.map(k=>`${kindLabels[k]} ${counts[k]}`).join('，')}，共 ${total} 个会话；越靠左越久没有更新`}/>
  </View>
  <TokenPanes source={liveTokens??none} host={host} localHost={localHost} narrowed={narrowed} width={width} openAgent={openSession} p={p}/>
  {two&&devices?<View style={{flexDirection:'row'}}><View style={{flex:3,minWidth:0,borderRightWidth:1,borderRightColor:p.line}}>{projectTable}</View><View style={{flex:2,minWidth:0}}>{devices}</View></View>:<>{projectTable}{devices}</>}
 </View>;
}
