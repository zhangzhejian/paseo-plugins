import {memo,useEffect,useRef,useState,type ReactNode} from 'react';
import {Pressable,Text,View} from 'react-native';
import {combineCost,combineLive,costNote,streamName,total,usd,type TokenRange} from '../shared/tokens';
import {useRemembered} from './page-memory';
import {fmt,type TokenSource} from './overview';
import {dayOf,gapsOf,liveOf,usageOf,type Rank,type RankRow} from './token-view';
import {alpha,tone,type,web,type Palette} from './theme';
import {Button,Pane,Segmented,Stack,useInView,useOwnWidth,type Press} from './ui';

const ranges=[['7d','7 天'],['30d','30 天'],['90d','90 天']].map(([key,text])=>({key:key as TokenRange,text}));
const windows=[['30','30 分'],['60','60 分']].map(([key,text])=>({key,text}));
const dims:{key:Rank;text:string}[]=[{key:'models',text:'模型'},{key:'projects',text:'项目'},{key:'sessions',text:'会话'},{key:'sources',text:'来源'},{key:'devices',text:'设备'}];
type Choice={range:TokenRange;minutes:30|60;rank:Rank};
/** 离开指挥舱再回来时沿用上次的选择；重新加载插件后恢复默认。 */
let last:Choice={range:'30d',minutes:30,rank:'models'};

/** 一排柱子。平时读数写峰值，悬停时写指到的那一根；单位写在读数里，不另画纵轴。 */
function Bars({values,color,idle,read,ticks,label,testID,p}:{values:number[];color:string;idle:string;read:(index:number)=>string;ticks:string[];label:string;testID:string;p:Palette}){
 const [hover,setHover]=useState(-1),tip=hover<values.length?hover:-1,peak=Math.max(...values,0),height=72;
 const plot=<View style={{height,flexDirection:'row',alignItems:'flex-end',justifyContent:'space-between',gap:values.length>40?1:2}}>{values.map((v,i)=><View key={i} style={{flex:1,maxWidth:28,height:v?Math.max(2,v/peak*height):1,borderTopLeftRadius:1.5,borderTopRightRadius:1.5,backgroundColor:v?color:p.line,opacity:tip<0||tip===i?1:.45}}/>)}</View>;
 return <View accessibilityRole="image" accessibilityLabel={label} style={{gap:5}}>
  <Text numberOfLines={1} style={{...type.code,fontSize:11,color:tip<0?p.muted:p.sub}}>{tip<0?idle:read(tip)}</Text>
  {web?<div data-testid={testID} onPointerMove={e=>{const box=e.currentTarget.getBoundingClientRect();setHover(Math.min(values.length-1,Math.floor((e.clientX-box.left)/box.width*values.length)));}} onPointerLeave={()=>setHover(-1)}>{plot}</div>:plot}
  <View style={{height:1,backgroundColor:p.strong,marginTop:-5}}/>
  <View style={{flexDirection:'row',justifyContent:'space-between'}}>{ticks.map((t,i)=><Text key={i} style={{...type.code,fontSize:11,color:p.muted}}>{t}</Text>)}</View>
 </View>;
}

/** 近 30 或 60 分钟的输出速度：每根柱子是固定时长内的平均 tok/s。 */
function Throughput({values,start,minutes,p}:{values:number[];start:number;minutes:number;p:Palette}){
 const root=useRef<View>(null),[width,onWidth]=useOwnWidth(root),span=(width>=420?2:width>=250?3:4)*minutes/30;
 const bars=Array.from({length:Math.floor(values.length/span)},(_,i)=>values.slice(i*span,i*span+span).reduce((a,b)=>a+b,0)/(span*10)),peak=fmt(Math.max(...bars,0));
 return <View ref={root} onLayout={onWidth}><Bars testID="throughput" values={bars} color={tone('running',p).mark} idle={`峰值 ${peak} tok/s`} label={`近 ${minutes} 分钟输出速度，峰值 ${peak} tok/s`} ticks={[`-${minutes}m`,`-${minutes/2}m`,'现在']} p={p}
  read={i=>`${new Date(start+i*span*10_000).toLocaleTimeString('zh-CN',{hour12:false})}  ${fmt(bars[i])} tok/s`}/></View>;
}

/** 指挥舱里的 Token：左边是现在的流速，右边是一段时间的用量和排行。只在看得见时读取。 */
export const TokenPanes=memo(function TokenPanes({usageRequest,source,host,localHost,narrowed,width,openAgent,p}:{usageRequest?:number;source:TokenSource;
 /** 只看一台设备时的设备 id。 */
 host?:string;
 /** 打开工作台的这台设备；和会话清单一样，只有别的设备上的会话才写设备名。 */
 localHost?:string;
 /** 指挥舱正按项目、标签或搜索筛选；Token 只能按设备筛选。 */
 narrowed:boolean;width:number;openAgent:(id:string,hostId:string)=>void;p:Palette}){
 const root=useRef<View>(null),seen=useInView(root),[choice,setChoice]=useState(last),[open,setOpen]=useState(false),pick=(change:Partial<Choice>)=>setChoice(last={...last,...change});
 const [expanded,expand]=useRemembered('home.usage',!!usageRequest);
 useEffect(()=>{
  if(!usageRequest)return;
  expand(true);
  if(!web)return;
  const frame=requestAnimationFrame(()=>(root.current as unknown as HTMLElement|null)?.scrollIntoView({block:'start'}));
  return ()=>cancelAnimationFrame(frame);
 },[usageRequest]);
 const [selectedHost,selectHost]=useState('');
 const all=source(choice.range,choice.minutes,seen);
 const active=host||(expanded&&all.some(d=>d.id===selectedHost)?selectedHost:'');
 const devices=active?all.filter(d=>d.id===active):all;
 const ready=devices.flatMap(d=>{const live=liveOf(d);return live?[{id:d.id,label:d.label,at:d.updatedAt,live}]:[];}),any=ready.length>0,none='—';
 // 换时长后各设备的新数据先后到达，到齐之前按较短的那一段画。
 const minutes=any?Math.min(...ready.map(d=>d.live.output.length))/6:choice.minutes,live=combineLive(ready.map(d=>d.live),minutes as 30|60);
 const late=ready.some(d=>Date.now()-Date.parse(d.at??'')>15_000),cost=combineCost(ready),unpriced=costNote(cost,fmt),arrived=live.arrivalOutput.reduce((a,b)=>a+b,0);
 const usage=usageOf(devices,choice.range),{totals,daily,days}=usage,sum=total(totals),read=totals.input+totals.cacheRead+totals.cacheWrite,has=usage.loaded>0,today=dayOf(Date.now());
 const lines=width>=660?4:3,streams=ready.flatMap(d=>d.live.agents.filter(a=>a.outputPerSec>0).map(a=>({key:JSON.stringify([d.id,a.source,a.sessionId]),label:streamName(a),value:a.outputPerSec,device:{id:d.id,label:d.label},open:a.agentId?{agentId:a.agentId,hostId:d.id}:undefined}))).sort((a,b)=>b.value-a.value).slice(0,lines);
 const small={...type.code,color:p.muted},meta={...type.meta,color:p.muted},scope=narrowed?'全部项目':'',day=(text:string)=>text===today?'今天':text.slice(5);
 const row=({key,label,open,device}:Omit<RankRow,'value'>,children:ReactNode,roomy=true)=>{
  const away=device&&devices.length>1&&device.id!==localHost?device.label:'';
  const body=<><View style={{flex:1,minWidth:0,flexDirection:'row',alignItems:'center',gap:8}}><Text numberOfLines={1} style={{flexShrink:1,minWidth:0,color:p.ink,fontSize:13,lineHeight:18}}>{label}</Text>{!!away&&roomy&&<Text numberOfLines={1} style={{...meta,flexShrink:0,maxWidth:'40%'}}>{away}</Text>}</View>{children}</>,style={flexDirection:'row',alignItems:'center',gap:12,height:28,paddingHorizontal:8,marginHorizontal:-8,borderRadius:5} as const;
  return open?<Pressable key={key} accessibilityRole="button" accessibilityLabel={`打开会话：${label}${away&&`，在 ${away} 上`}`} onPress={()=>openAgent(open.agentId,open.hostId)} style={({pressed,hovered}:Press)=>({...style,backgroundColor:pressed||hovered?p.panel:'transparent'})}>{body}</Pressable>:<View key={key} style={style}>{body}</View>;
 };

 const flow=<Pane title="Token 流速" note={[late?'更新中…':'近 60 秒平均',scope].filter(Boolean).join(' · ')} right={<Segmented role="radio" label="流速时长" items={windows} value={String(choice.minutes)} onChange={key=>pick({minutes:Number(key) as 30|60})} p={p}/>} last p={p} testID="token-flow">
  <View style={{gap:14}}>
   <View style={{flexDirection:'row',flexWrap:'wrap',alignItems:'center',alignContent:'center',justifyContent:'space-between',columnGap:16,rowGap:4,minHeight:66}}>
    <Text accessibilityLabel={`输出 ${any?fmt(live.rate):'无数据'} token 每秒`} style={{color:p.ink,fontSize:40,lineHeight:44,letterSpacing:-1.5,fontWeight:'500'}}>{any?fmt(live.rate):none}<Text style={{...type.code,fontSize:13,letterSpacing:0,color:p.muted}}> tok/s</Text></Text>
    <View>{[['读入',any?fmt(live.inputRate):none,'tok/s'],['调用',any?fmt(live.calls):none,'次/分']].map(([name,value,unit])=><Text key={name} style={{...small,textAlign:'right'}}>{name} <Text style={{color:p.sub}}>{value}</Text> {unit}</Text>)}</View>
   </View>
   {any?<Throughput values={live.output} start={live.start} minutes={minutes} p={p}/>:<View style={{height:117,justifyContent:'center'}}><Text style={meta}>{devices.some(d=>d.status==='loading')?'正在读取实时流速…':'暂无实时数据；没有数据不等于零输出。'}</Text></View>}
   {/* 正在输出的会话时多时少，高度固定，下面的内容不跟着跳。会话的平均时长和上面的总数不同，要写明。 */}
   <View style={{height:18+lines*28}}>
    <Text style={meta}>{any?'输出最快的会话 · 近 2 分钟平均':''}</Text>
    {streams.map(s=>row(s,<Text style={{...type.code,color:p.sub}}>{fmt(s.value)} tok/s</Text>))}
    {any&&!streams.length&&<Text style={{...meta,lineHeight:28}}>没有会话在输出。</Text>}
   </View>
  </View>
 </Pane>;

 const tile=(label:string,value:string,note:string)=><View key={label} accessible accessibilityLabel={`${label} ${value}，${note}`} style={{flex:1,minWidth:0}}>
  <Text style={meta}>{label}</Text><Text numberOfLines={1} style={{color:p.ink,fontSize:22,lineHeight:30,letterSpacing:-.6,fontWeight:'500'}}>{value}</Text><Text numberOfLines={1} style={small}>{note}</Text>
 </View>;
 const soft=alpha(p.muted,.72),parts=[['缓存读取',totals.cacheRead,soft],['缓存写入',totals.cacheWrite,p.muted],['新输入',totals.input,p.ink],['输出',totals.output,tone('running',p).mark]] as const;
 const peak=daily.reduce((best,d)=>!best||total(d)>total(best)?d:best,daily[0]);
 const amount=<Pane title="Token 用量" note={scope} right={<Segmented role="radio" label="用量范围" items={ranges} value={choice.range} onChange={range=>pick({range})} p={p}/>} last p={p} testID="token-usage">
  <View style={{gap:14}}>
   <View style={{flexDirection:'row',gap:12}}>
    {tile('今日',usage.today===null?none:fmt(usage.today),any?cost.usd===null?'花费未知':`≈ ${usd(cost.usd)}`:none)}
    {tile(`近 ${days} 天`,has?fmt(sum):none,`日均 ${has?fmt(Math.round(sum/days)):none}`)}
    {tile('缓存命中',read?`${(totals.cacheRead/read*100).toFixed(1)}%`:none,`${has?fmt(totals.calls):none} 次调用`)}
   </View>
   {has?<Bars testID="usage-trend" values={daily.map(total)} color={soft} idle={`最高一天 ${day(peak.day)}  ${fmt(total(peak))}`} label={`近 ${days} 天每日用量，最高一天 ${day(peak.day)}，${fmt(total(peak))}`} ticks={[daily[0],daily[Math.floor((daily.length-1)/2)],daily.at(-1)!].map(d=>day(d.day))} p={p}
     read={i=>`${day(daily[i].day)} ${new Date(`${daily[i].day}T00:00`).toLocaleDateString('zh-CN',{weekday:'short'})}  ${fmt(total(daily[i]))} · 输出 ${fmt(daily[i].output)} · ${fmt(daily[i].calls)} 次`}/>
    :<View style={{height:117,justifyContent:'center'}}><Text style={meta}>{devices.some(d=>d.status==='loading'||d.status==='ready'&&!d.snapshotError)?'正在读取用量…':'暂无用量数据；没有数据不等于零用量。'}</Text></View>}
   <View style={{gap:8}}>
    <Stack parts={parts.map(([,value,color])=>({value,color}))} p={p}/>
    <View style={{flexDirection:'row',flexWrap:'wrap',rowGap:2}}>{parts.map(([name,value,color])=><View key={name} style={{width:'50%',flexDirection:'row',alignItems:'center',gap:7}}><View style={{width:8,height:8,borderRadius:2,backgroundColor:color}}/><Text style={{...type.meta,color:p.sub}}>{name}</Text><Text style={small}>{has?fmt(value):none}</Text></View>)}</View>
   </View>
  </View>
 </Pane>;

 // 中等宽度时排行独占一行，条可以画长一些；三格并排和手机上把宽度留给名称，最窄时设备名也让位。
 const wide=width>=1040,stacked=!wide&&width>=660,rank=choice.rank==='devices'&&devices.length<2?'models':choice.rank,list=usage.ranks[rank],shown=open?list:list.slice(0,8),rest=list.slice(shown.length).reduce((n,r)=>n+r.value,0),share=(value:number)=>{const percent=value/sum*100;return percent>=.1?`${percent.toFixed(1)}%`:'<0.1%';};
 // 手机上标题和五个选项放不进一行，选项另起一行。
 const options=<Segmented role="radio" label="排行方式" items={dims.filter(d=>d.key!=='devices'||devices.length>1)} value={rank} onChange={rank=>pick({rank})} p={p}/>;
 const ranking=<Pane title="用量排行" note={`近 ${days} 天`} right={width>=660&&options} last p={p} testID="token-ranking">
  {width<660&&<View style={{flexDirection:'row',paddingBottom:8}}>{options}</View>}
  {shown.map(r=>row(r,<>
   {(stacked||rank!=='sessions'&&width>=340)&&<View style={{width:stacked?'30%':64}}><View style={{width:`${Math.max(3,r.value/shown[0].value*100)}%`,height:6,borderRadius:2,backgroundColor:p.muted}}/></View>}
   <Text style={{...small,width:44,textAlign:'right'}}>{share(r.value)}</Text><Text style={{...type.code,color:p.sub,width:58,textAlign:'right'}}>{fmt(r.value)}</Text>
  </>,width>=340))}
  {(list.length>8||rank==='sessions'&&has)&&<View style={{flexDirection:'row',alignItems:'center',gap:12,minHeight:26,marginTop:4}}>
   <Text style={{...meta,flex:1,minWidth:0}}>{rank==='sessions'?shown.some(r=>!r.open)&&'没有连到 Paseo 的会话不能点开。':rest>0&&`其余合计 ${share(rest)}，${fmt(rest)}`}</Text>
   {list.length>8&&<View style={{marginRight:-9}}><Button label={open?'收起':rank==='sessions'?`展开前 ${list.length} 个`:`展开全部 ${list.length} 项`} expanded={open} small kind="ghost" onPress={()=>setOpen(!open)} p={p}/></View>}
  </View>}
  {!shown.length&&<Text style={meta}>{has?'这段时间没有用量。':'—'}</Text>}
 </Pane>;

 const gaps=gapsOf(devices,usage.range);
 const trend=Array.from({length:32},(_,i)=>{
  const from=Math.floor(i*live.output.length/32),to=Math.floor((i+1)*live.output.length/32);
  return live.output.slice(from,to).reduce((a,b)=>a+b,0);
 });
 const peakRate=Math.max(1,...trend);
 const column=(flex:number,child:ReactNode,line=true)=><View style={{flex,minWidth:0,borderRightWidth:line?1:0,borderRightColor:p.line}}>{child}</View>,under=(child:ReactNode)=><View style={{borderBottomWidth:1,borderBottomColor:p.line}}>{child}</View>;
 return <View ref={root} testID="token-panes" style={{borderBottomWidth:1,borderBottomColor:p.line}}>
  <Pane title="运行与用量" p={p} last={!expanded} right={<Button p={p} small kind="ghost" label={expanded?'收起用量':'用量详情'} expanded={expanded} onPress={()=>expand(!expanded)}/>}>
   {!expanded&&<View style={{flexDirection:'row',flexWrap:'wrap',gap:12}}>
    {[
     ['输出流速',any?fmt(live.rate)+' tok/s':none],
     ['今日 Token',usage.today===null?none:fmt(usage.today)],
     ['今日估算费用',any&&cost.usd!==null?usd(cost.usd):none],
     [`近 ${days} 天缓存命中`,read?`${(totals.cacheRead/read*100).toFixed(1)}%`:none]
    ].map(([label,value])=><View key={label} style={{flexGrow:1,flexBasis:width<680?'44%':'20%',gap:4}}>
     <Text style={meta}>{label}</Text><Text style={{...type.code,color:p.ink,fontSize:width<680?16:21,lineHeight:28}}>{value}</Text>
    </View>)}
   </View>}
   {!expanded&&any&&<View accessibilityRole="image" accessibilityLabel={`近 ${minutes} 分钟输出趋势`} style={{marginTop:10,height:24,flexDirection:'row',gap:3,alignItems:'flex-end'}}>
    {trend.map((n,i)=><View key={i} style={{flex:1,borderRadius:2,height:Math.max(2,n/peakRate*24),backgroundColor:n?tone('running',p).mark:p.line}}/>)}
   </View>}
   {expanded&&!host&&all.length>1&&<View style={{flexDirection:'row',flexWrap:'wrap',gap:6}}>
    {[{id:'',label:'全部设备'},...all].map(d=><Button key={d.id} label={d.label} p={p} small kind={active===d.id?'primary':'ghost'} onPress={()=>selectHost(d.id)}/>)}
   </View>}
   {!expanded&&!!gaps.length&&<Text style={{...meta,marginTop:8,color:tone('decision',p).text}}>{gaps.join(' · ')}</Text>}
  </Pane>
  {expanded&&<>{wide?<View style={{flexDirection:'row'}}>{column(1,flow)}{column(1.1,amount)}{column(1.1,ranking,false)}</View>
   :stacked?<>{under(<View style={{flexDirection:'row'}}>{column(1,flow)}{column(1.1,amount,false)}</View>)}{ranking}</>
   :<>{under(flow)}{under(amount)}{ranking}</>}
  <Text testID="token-notes" style={{...meta,paddingHorizontal:16,paddingVertical:8,borderTopWidth:1,borderTopColor:p.line}}>{[...gaps,arrived>0&&`流速图不含 ${fmt(arrived)} tokens：来源没有记录用时`,`花费按 API 标价估算，不是订阅账单${unpriced?`（${unpriced}）`:''}`].filter(Boolean).join(' · ')}</Text></>}
 </View>;
});
