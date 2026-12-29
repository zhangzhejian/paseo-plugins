import {useEffect,useRef,useState} from 'react';
import {Pressable,Text,View} from 'react-native';
import type {HostView} from '../shared/host';
import {Icon} from './icons';
import {StatusMotion} from './motion';
import {tone,type,web,type Palette} from './theme';
import {Button,Dot,IconButton,Kbd,VERSION,type Press} from './ui';

/** 一个数据来源（设备、GitHub、飞书、某项检查）的状态。正常时只有一个绿点。 */
export type Level='ok'|'busy'|'off'|'error';
export type Source={key:string;label:string;level:Level;word:string;note?:string};
const levelColor=(level:Level,p:Palette)=>level==='ok'?tone('accepted',p).mark:level==='error'?tone('blocked',p).mark:level==='off'?p.faint:tone('decision',p).mark;

export const hostWords:Record<HostView['status'],string>={online:'在线',offline:'离线',connecting:'连接中',loading:'读取中',cached:'缓存更新中',error:'读取失败'};
export const hostLevel=(host:HostView):Level=>host.status==='online'?'ok':host.status==='offline'?'off':host.status==='error'?'error':'busy';
export const HostDot=({host,p}:{host:HostView;p:Palette})=><Dot color={levelColor(hostLevel(host),p)} hollow={host.status==='offline'}/>;

type Props={p:Palette;narrow:boolean;busy:boolean;sources:Source[];
 /** 只在不正常时给一句话，例如“1/2 台在线”。 */
 word?:string;at?:string|number;notes?:(string|false|undefined)[];keys?:readonly (readonly [readonly string[],string])[];onRefresh:()=>void;disabled?:boolean;
 /** 放进页面标签那一行的右端；预览和手机原生端没有这一行的空位，排在工具栏里。 */
 docked?:boolean};
/** 每个页面共用的同步状态：平时只有圆点和时间，点开才有来源明细、说明和快捷键。 */
export function PageStatus({p,narrow,busy,sources,word,at,notes=[],keys=[],onRefresh,disabled=false,docked=web}:Props){
 const [open,setOpen]=useState(false),box=useRef<View>(null);
 useEffect(()=>{
  if(!web||!open)return;
  const outside=(event:PointerEvent)=>{if(!(box.current as unknown as HTMLElement|null)?.contains(event.target as Node))setOpen(false);};
  // 先于页面自己的快捷键收到 Esc，只收起浮层，不影响下面的筛选和详情。
  const escape=(event:KeyboardEvent)=>{if(event.key==='Escape'){event.preventDefault();setOpen(false);}};
  document.addEventListener('pointerdown',outside,true);document.addEventListener('keydown',escape,true);
  return()=>{document.removeEventListener('pointerdown',outside,true);document.removeEventListener('keydown',escape,true);};
 },[open]);
 const level=(['error','busy','off'] as const).find(l=>sources.some(s=>s.level===l))??'ok',time=at?new Date(at):null;
 const small={...type.meta,color:p.muted},said=notes.filter(Boolean) as string[];
 const line=<View style={{height:1,backgroundColor:p.line}}/>;
 return <View ref={box} style={{zIndex:30,flexShrink:0,flexDirection:'row',alignItems:'center',...(docked?{position:'absolute',top:-38,right:0,height:37,paddingRight:narrow?0:8}:{})}}>
  <Pressable accessibilityRole="button" accessibilityLabel="同步状态与提示" aria-expanded={open} onPress={()=>setOpen(v=>!v)} style={({pressed,hovered}:Press)=>({flexDirection:'row',alignItems:'center',gap:7,height:28,paddingHorizontal:9,borderRadius:6,backgroundColor:open||pressed||hovered?p.raised:'transparent'})}>
   {busy?<StatusMotion bucket="running" color={tone('running',p).mark} p={p} size={12}/>:<Dot color={levelColor(level==='off'?'busy':level,p)}/>}
   {!!word&&!narrow&&<Text accessibilityLiveRegion="polite" style={{color:p.ink,fontSize:12.5,lineHeight:18,fontWeight:'500'}}>{word}</Text>}
   {!!time&&!narrow&&<Text style={{...type.code,color:p.muted}}>{time.toLocaleTimeString('zh-CN',{hour12:false,hour:'2-digit',minute:'2-digit'})}</Text>}
  </Pressable>
  {!narrow&&<IconButton label="刷新" icon="refresh" onPress={onRefresh} p={p} disabled={disabled}/>}
  {open&&<View testID="status-panel" style={{position:'absolute',top:docked?38:34,right:docked?8:0,width:narrow?300:340,gap:10,padding:14,borderRadius:8,backgroundColor:p.panel,borderWidth:1,borderColor:p.strong,...(web?{boxShadow:'0 12px 32px rgba(0,0,0,.24)'}:{})}}>
   <View style={{flexDirection:'row',alignItems:'center',gap:8}}><Text style={{color:p.ink,...type.body,fontWeight:'600',flex:1}}>{word||'同步正常'}</Text>{!!time&&<Text style={{...type.code,color:p.muted}}>{time.toLocaleTimeString('zh-CN',{hour12:false})}</Text>}{narrow&&<Button label="刷新" icon="refresh" onPress={onRefresh} disabled={disabled} p={p} small/>}</View>
   {sources.map(s=><View key={s.key} style={{gap:1}}>
    <View style={{flexDirection:'row',alignItems:'center',gap:9}}><Dot color={levelColor(s.level,p)} hollow={s.level==='off'}/><Text numberOfLines={1} style={{color:p.ink,fontSize:13,lineHeight:20,flex:1,minWidth:0}}>{s.label}</Text><Text style={small}>{s.word}</Text></View>
    {!!s.note&&<Text style={{...small,paddingLeft:16}}>{s.note}</Text>}
   </View>)}
   {!!said.length&&<>{line}{said.map(n=><Text key={n} style={small}>{n}</Text>)}</>}
   {line}
   {web&&!narrow&&keys.map(([caps,text])=><View key={text} style={{flexDirection:'row',alignItems:'center',gap:4}}><Text style={{...small,flex:1}}>{text}</Text>{caps.map(k=><Kbd key={k} p={p}>{k}</Kbd>)}</View>)}
   <View style={{flexDirection:'row',alignItems:'center',gap:6}}><Icon name="commit" color={p.muted} size={12}/><Text style={{...type.code,fontSize:11,color:p.muted}}>个人工作台 {VERSION}</Text></View>
  </View>}
 </View>;
}
