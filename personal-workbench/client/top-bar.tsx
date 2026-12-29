import type {RefObject} from 'react';
import {Pressable,Text,View,type TextInput} from 'react-native';
import type {HostView as Host} from '../shared/host';
import {Icon} from './icons';
import {StatusMotion} from './motion';
import {mono,tone,type,web,type Palette} from './theme';
import {Button,Chip,Dot,IconButton,SearchBox,type Press} from './ui';

export type Notice={text:string;tone:string};
export const hostWords:Record<Host['status'],string>={online:'在线',offline:'离线',connecting:'连接中',loading:'读取中',cached:'缓存更新中',error:'读取失败'};
export const hostColor=(status:Host['status'],p:Palette)=>status==='online'?tone('accepted',p).mark:status==='error'?tone('blocked',p).mark:status==='offline'?p.faint:tone('decision',p).mark;
export const HostDot=({host,p}:{host:Host;p:Palette})=><Dot color={hostColor(host.status,p)} hollow={host.status==='offline'}/>;
export type Sync='live'|'connecting'|'fallback'|'paused'|'error';

/**
 * Sync state and refresh as one control. Quiet when every device is live; names the gap when one is not, and opens a
 * per-device panel instead of a long sentence.
 */
export function SyncControl({hosts,sync,loading,preview,fetchedAt,notices,open,onToggle,onRefresh,p,compact}:{hosts:Host[];sync:Sync;loading:boolean;preview?:boolean;fetchedAt?:string;notices:Notice[];open:boolean;onToggle:()=>void;onRefresh:()=>void;p:Palette;compact:boolean}){
 const online=hosts.filter(h=>h.status==='online').length,partial=hosts.length>1&&online<hosts.length;
 // Color follows the connection only; informational notices (e.g. missing workspace metadata) show as a grey count.
 const failing=sync==='error'||hosts.some(h=>h.status==='error'),healthy=sync==='live'&&!partial&&!failing;
 const color=failing?tone('blocked',p).mark:healthy?tone('accepted',p).mark:tone('decision',p).mark;
 const time=fetchedAt?new Date(fetchedAt).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'}):'';
 const text=preview?'演示预览':partial?`${online}/${hosts.length} 台在线`:({live:'实时',connecting:'连接中',fallback:'定时刷新',paused:'已暂停',error:'同步失败'})[sync];
 return <View style={{flexDirection:'row',alignItems:'center',height:32,borderRadius:7,borderWidth:1,borderColor:open?p.ink:p.line,flexShrink:0,marginLeft:'auto'}}>
  <Pressable accessibilityRole="button" accessibilityLabel="同步状态与提示" aria-expanded={open} onPress={onToggle} style={({pressed,hovered}:Press)=>({flexDirection:'row',alignItems:'center',gap:7,height:30,paddingLeft:10,paddingRight:8,borderRadius:6,backgroundColor:pressed||hovered?p.raised:'transparent'})}>
   {loading?<StatusMotion bucket="running" color={tone('running',p).mark} p={p} size={12}/>:<Dot color={color}/>}
   <Text accessibilityLiveRegion="polite" style={{color:p.ink,fontSize:12.5,lineHeight:18,fontWeight:'500'}}>{text}</Text>
   {!!time&&!compact&&<Text style={{...type.code,color:p.muted}}>{time}</Text>}
   {!!notices.length&&<View style={{minWidth:17,height:17,borderRadius:4,paddingHorizontal:4,alignItems:'center',justifyContent:'center',backgroundColor:p.raised}}><Text style={{...mono,color:healthy?p.muted:p.ink,fontSize:11,lineHeight:15}}>{notices.length}</Text></View>}
   <Icon name={open?'up':'down'} color={p.muted} size={12}/>
  </Pressable>
  <View style={{width:1,height:16,backgroundColor:p.line}}/>
  <IconButton label={loading?'正在同步…':'刷新任务'} icon="refresh" onPress={onRefresh} p={p} disabled={loading} size={30}/>
 </View>;
}

/** Per-device sync detail: what is live, what failed and when it last succeeded; other notices below. */
export function SyncPanel({hosts,sync,notices,onRefresh,loading,p}:{hosts:Host[];sync:string;notices:Notice[];onRefresh:()=>void;loading:boolean;p:Palette}){
 const live={live:'实时更新已连接',connecting:'正在连接实时更新',fallback:'实时连接中断，每 5 秒自动刷新',paused:'应用在后台，同步已暂停',error:'同步失败，正在重试'}[sync]??sync;
 const other=notices.filter(n=>!hosts.some(h=>n.text.startsWith(`${h.label}：`)));
 return <View style={{gap:10,padding:14,borderRadius:8,backgroundColor:p.panel,borderWidth:1,borderColor:p.strong,...(web?{boxShadow:'0 12px 32px rgba(0,0,0,.24)'}:{})}}>
  <View style={{flexDirection:'row',alignItems:'center',gap:8}}><Text style={{color:p.ink,...type.body,fontWeight:'600',flex:1}}>同步状态</Text><Text style={{color:p.muted,...type.meta}}>{live}</Text></View>
  {hosts.map(h=><View key={h.id} style={{flexDirection:'row',alignItems:'flex-start',gap:9}}>
   <View style={{height:20,justifyContent:'center'}}><HostDot host={h} p={p}/></View>
   <View style={{flex:1,minWidth:0,gap:1}}>
    <View style={{flexDirection:'row',gap:8,alignItems:'baseline'}}><Text style={{color:p.ink,fontSize:13,lineHeight:20,fontWeight:'500',flex:1,minWidth:0}} numberOfLines={1}>{h.label}</Text><Text style={{color:p.muted,...type.meta}}>{hostWords[h.status]}</Text></View>
    {h.status!=='online'&&<Text style={{color:p.muted,...type.meta}}>{h.error||'正在读取此主机'}{h.updatedAt?` · 最后成功同步 ${new Date(h.updatedAt).toLocaleTimeString()}，列表中为旧数据`:''}</Text>}
   </View>
  </View>)}
  {other.map((n,i)=><Text key={i} style={{...type.meta,color:n.tone}}>{n.text}</Text>)}
  <Button label="立即重新同步" text={loading?'同步中…':'立即重新同步'} icon="refresh" disabled={loading} onPress={onRefresh} p={p} small/>
 </View>;
}

/** Device scope for narrow layouts: the accessible name keeps the full "name · state". */
export function HostChips({hosts,value,onChange,p}:{hosts:Host[];value:string;onChange:(id:string)=>void;p:Palette}){
 return <><Chip text={`全部主机 ${hosts.length}`} active={value==='all'} onPress={()=>onChange('all')} p={p}/>{hosts.map(h=><Chip key={h.id} label={`${h.label} · ${hostWords[h.status]}`} text={h.status==='online'?h.label:`${h.label} · ${hostWords[h.status]}`} active={value===h.id} onPress={()=>onChange(h.id)} p={p}/>)}</>;
}

/** Search box plus the filter button, which shows how many scope conditions apply. */
export function SearchFilter({input,query,onQuery,filtersOpen,onToggleFilters,active,onReset,canReset,p,compact}:{input:RefObject<TextInput|null>;query:string;onQuery:(q:string)=>void;filtersOpen:boolean;onToggleFilters:()=>void;active:number;onReset:()=>void;canReset:boolean;p:Palette;compact:boolean}){
 return <View style={{flexDirection:'row',alignItems:'center',gap:8,flexGrow:1,flexShrink:1,flexBasis:compact?'100%':260,maxWidth:compact?undefined:520,minWidth:0}}>
  <SearchBox input={input} label="搜索任务" placeholder="搜索任务或项目" value={query} onChange={onQuery} p={p}/>
  <Button label={filtersOpen?'收起组合筛选':'组合筛选'} text={active?`筛选 ${active}`:'筛选'} icon="filter" expanded={filtersOpen} selected={filtersOpen||!!active} onPress={onToggleFilters} p={p}/>
  {canReset&&<Button label="重置全部筛选" text="重置" onPress={onReset} p={p} kind="ghost"/>}
 </View>;
}
