import {useEffect,useRef,useState,type ReactNode} from 'react';
import {Platform,Pressable,ScrollView,Text,TextInput,View} from 'react-native';
import type {HostView as Host} from '../shared/host';
import type {Palette} from './board';
import {StatusMotion} from './motion';

/** Status colors from the board palette: healthy, in progress, failed. */
export type Signals={ok:string;warn:string;bad:string};
export type Notice={text:string;tone:string};
const hostWords:Record<Host['status'],string>={online:'在线',offline:'离线',connecting:'连接中',loading:'读取中',cached:'缓存更新中',error:'读取失败'};
const hostColor=(status:Host['status'],s:Signals,p:Palette)=>status==='online'?s.ok:status==='error'?s.bad:status==='offline'?p.muted:s.warn;
const Dot=({color,size=7}:{color:string;size?:number})=><View style={{width:size,height:size,borderRadius:size/2,backgroundColor:color}}/>;

/** Primary navigation. The selected tab is the page's location, so overviews carry no separate visible title. */
export function ViewTabs<K extends string>({items,value,onChange,p}:{items:readonly (readonly [K,string])[];value:K;onChange:(key:K)=>void;p:Palette}){
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{flexGrow:0,flexShrink:1,minWidth:0}} contentContainerStyle={{flexDirection:'row',padding:3,gap:2,borderRadius:10,borderWidth:1,borderColor:p.line,backgroundColor:p.panel}}>
    {items.map(([key,text])=>{const on=key===value;return <Pressable key={key} accessibilityRole="tab" accessibilityLabel={`${text}视图`} accessibilityState={{selected:on}} onPress={()=>onChange(key)}
      style={({pressed,hovered}:{pressed:boolean;hovered?:boolean})=>({paddingHorizontal:14,paddingVertical:7,borderRadius:7,backgroundColor:on?p.tint:pressed||hovered?p.bg:'transparent'})}>
      <Text style={{color:on?p.accent:p.muted,fontSize:13,fontWeight:on?'700':'500'}}>{text}</Text>
    </Pressable>;})}
  </ScrollView>;
}

/**
 * Sync state and refresh as one control. Quiet when every device is live; names the gap when one is not, and opens a
 * per-device panel instead of a long sentence.
 */
export function SyncControl({hosts,sync,loading,preview,fetchedAt,notices,open,onToggle,onRefresh,p,s}:{hosts:Host[];sync:'live'|'connecting'|'fallback'|'paused'|'error';loading:boolean;preview?:boolean;fetchedAt?:string;notices:Notice[];open:boolean;onToggle:()=>void;onRefresh:()=>void;p:Palette;s:Signals}){
  const online=hosts.filter(h=>h.status==='online').length,partial=hosts.length>1&&online<hosts.length;
  // Color follows the connection only; informational notices (e.g. missing workspace metadata) show as a grey count.
  const failing=sync==='error'||hosts.some(h=>h.status==='error'),healthy=sync==='live'&&!partial&&!failing;
  const color=loading?s.warn:failing?s.bad:healthy?s.ok:s.warn;
  const time=fetchedAt?new Date(fetchedAt).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'}):'';
  const text=preview?'演示预览':partial?`${online}/${hosts.length} 台在线`:({live:'实时',connecting:'连接中',fallback:'定时刷新',paused:'已暂停',error:'同步失败'})[sync];
  return <View style={{flexDirection:'row',alignItems:'stretch',borderRadius:10,borderWidth:1,borderColor:open?p.accent:p.line,backgroundColor:p.panel,flexShrink:0,marginLeft:'auto'}}>
    <Pressable accessibilityRole="button" accessibilityLabel="同步状态与提示" accessibilityState={{expanded:open}} onPress={onToggle}
      style={({pressed}:{pressed:boolean})=>({flexDirection:'row',alignItems:'center',gap:7,paddingLeft:11,paddingRight:9,paddingVertical:7,opacity:pressed?.7:1})}>
      {loading?<StatusMotion bucket="running" color={color} size={12}/>:<Dot color={color}/>}
      <Text accessibilityLiveRegion="polite" style={{color:healthy?p.ink:color,fontSize:12,fontWeight:'600'}}>{text}</Text>
      {!!time&&<Text style={{color:p.muted,fontSize:12,fontVariant:['tabular-nums']}}>{time}</Text>}
      {!!notices.length&&<View style={{minWidth:18,height:18,borderRadius:9,paddingHorizontal:5,alignItems:'center',justifyContent:'center',backgroundColor:healthy?p.line:color}}><Text style={{color:healthy?p.muted:p.panel,fontSize:10,fontWeight:'800'}}>{notices.length}</Text></View>}
      <Text style={{color:p.muted,fontSize:10}}>{open?'▴':'▾'}</Text>
    </Pressable>
    <View style={{width:1,backgroundColor:p.line}}/>
    <Pressable accessibilityRole="button" accessibilityLabel={loading?'正在同步…':'刷新任务'} disabled={loading} onPress={onRefresh}
      style={({pressed,hovered}:{pressed:boolean;hovered?:boolean})=>({paddingHorizontal:11,justifyContent:'center',backgroundColor:pressed||hovered?p.bg:'transparent',borderTopRightRadius:9,borderBottomRightRadius:9,opacity:loading?.5:1})}>
      <Text style={{color:p.ink,fontSize:15}}>↻</Text>
    </Pressable>
  </View>;
}

/** Per-device sync detail: what is live, what failed and when it last succeeded; other notices below. */
export function SyncPanel({hosts,sync,notices,onRefresh,loading,p,s}:{hosts:Host[];sync:string;notices:Notice[];onRefresh:()=>void;loading:boolean;p:Palette;s:Signals}){
  const live={live:'实时更新已连接',connecting:'正在连接实时更新',fallback:'实时连接中断，每 5 秒自动刷新',paused:'应用在后台，同步已暂停',error:'同步失败，正在重试'}[sync]??sync;
  const other=notices.filter(n=>!hosts.some(h=>n.text.startsWith(`${h.label}：`)));
  return <View style={{gap:10,padding:14,borderRadius:10,backgroundColor:p.panel,borderWidth:1,borderColor:p.line}}>
    <View style={{flexDirection:'row',alignItems:'center',gap:8}}><Text style={{color:p.ink,fontSize:13,fontWeight:'700',flex:1}}>同步状态</Text><Text style={{color:p.muted,fontSize:12}}>{live}</Text></View>
    {hosts.map(h=><View key={h.id} style={{flexDirection:'row',alignItems:'flex-start',gap:9}}>
      <View style={{paddingTop:6}}><Dot color={hostColor(h.status,s,p)}/></View>
      <View style={{flex:1,minWidth:0,gap:2}}>
        <View style={{flexDirection:'row',gap:8,alignItems:'baseline'}}><Text style={{color:p.ink,fontSize:13,fontWeight:'600',flexShrink:1}} numberOfLines={1}>{h.label}</Text><Text style={{color:hostColor(h.status,s,p),fontSize:12,fontWeight:'600'}}>{hostWords[h.status]}</Text></View>
        {h.status!=='online'&&<Text style={{color:p.muted,fontSize:12,lineHeight:18}}>{h.error||'正在读取此主机'}{h.updatedAt?` · 最后成功同步 ${new Date(h.updatedAt).toLocaleTimeString()}，列表中为旧数据`:''}</Text>}
      </View>
    </View>)}
    {other.map((n,i)=><Text key={i} style={{fontSize:12,lineHeight:19,color:n.tone}}>{n.text}</Text>)}
    <Pressable accessibilityRole="button" accessibilityLabel="立即重新同步" disabled={loading} onPress={onRefresh} style={({pressed}:{pressed:boolean})=>({alignSelf:'flex-start',paddingHorizontal:12,paddingVertical:6,borderRadius:8,borderWidth:1,borderColor:p.line,opacity:loading?.5:pressed?.7:1})}><Text style={{color:p.ink,fontSize:12,fontWeight:'600'}}>{loading?'同步中…':'↻ 立即重新同步'}</Text></Pressable>
  </View>;
}

/** Device scope: a dot carries each host's state; the accessible name keeps the full "name · state". */
export function HostFilter({hosts,value,onChange,p,s}:{hosts:Host[];value:string;onChange:(id:string)=>void;p:Palette;s:Signals}){
  const item=(id:string,label:string,name:ReactNode,on:boolean)=><Pressable key={id} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{selected:on}} onPress={()=>onChange(id)}
    style={({pressed,hovered}:{pressed:boolean;hovered?:boolean})=>({flexDirection:'row',alignItems:'center',gap:7,paddingHorizontal:11,paddingVertical:7,borderRadius:7,backgroundColor:on?p.tint:pressed||hovered?p.bg:'transparent'})}>{name}</Pressable>;
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{flexGrow:0,flexShrink:1,minWidth:0}} contentContainerStyle={{flexDirection:'row',padding:3,gap:2,borderRadius:10,borderWidth:1,borderColor:p.line,backgroundColor:p.panel}}>
    {item('all',`全部主机 ${hosts.length}`,<Text style={{color:value==='all'?p.accent:p.ink,fontSize:12,fontWeight:value==='all'?'700':'500'}}>全部 <Text style={{color:p.muted,fontWeight:'500'}}>{hosts.length}</Text></Text>,value==='all')}
    {hosts.map(h=>item(h.id,`${h.label} · ${hostWords[h.status]}`,<><Dot color={hostColor(h.status,s,p)}/><Text numberOfLines={1} style={{color:value===h.id?p.accent:h.status==='online'?p.ink:p.muted,fontSize:12,fontWeight:value===h.id?'700':'500'}}>{h.label}</Text></>,value===h.id))}
  </ScrollView>;
}

/** Search with "/" to focus and Esc to clear (web); the filter button shows how many scope conditions apply. */
export function SearchFilter({query,onQuery,filtersOpen,onToggleFilters,active,onReset,canReset,p}:{query:string;onQuery:(q:string)=>void;filtersOpen:boolean;onToggleFilters:()=>void;active:number;onReset:()=>void;canReset:boolean;p:Palette}){
  const input=useRef<TextInput>(null),[focused,setFocused]=useState(false),web=Platform.OS==='web';
  useEffect(()=>{if(!web)return;const onKey=(e:KeyboardEvent)=>{const t=e.target as HTMLElement|null;if(e.key!=='/'||e.metaKey||e.ctrlKey||e.altKey||t&&(t.isContentEditable||/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)))return;e.preventDefault();input.current?.focus();};document.addEventListener('keydown',onKey);return()=>document.removeEventListener('keydown',onKey);},[web]);
  return <View style={{flexDirection:'row',alignItems:'center',gap:8,flexGrow:1,flexBasis:260,minWidth:0}}>
    <View style={{flex:1,minWidth:0,flexDirection:'row',alignItems:'center',backgroundColor:p.panel,borderColor:focused?p.accent:p.line,borderWidth:1,borderRadius:10,paddingLeft:12,paddingRight:6}}>
      <Text style={{color:p.muted,fontSize:15}}>⌕</Text>
      <TextInput ref={input} accessibilityLabel="搜索任务" value={query} onChangeText={onQuery} placeholder="搜索任务或项目" placeholderTextColor={p.muted} onFocus={()=>setFocused(true)} onBlur={()=>setFocused(false)}
        onKeyPress={e=>{if(e.nativeEvent.key==='Escape'){onQuery('');input.current?.blur();}}} style={{flex:1,minWidth:0,color:p.ink,paddingVertical:9,paddingHorizontal:9,fontSize:13}}/>
      {query?<Pressable accessibilityRole="button" accessibilityLabel="清空搜索" onPress={()=>onQuery('')} style={{paddingHorizontal:7,paddingVertical:4}}><Text style={{color:p.muted,fontSize:14}}>×</Text></Pressable>
        :web&&!focused&&<View style={{borderWidth:1,borderColor:p.line,borderRadius:5,paddingHorizontal:6,paddingVertical:1}}><Text style={{color:p.muted,fontSize:11}}>/</Text></View>}
    </View>
    <Pressable accessibilityRole="button" accessibilityLabel={filtersOpen?'收起组合筛选':'组合筛选与保存视图'} accessibilityState={{expanded:filtersOpen}} onPress={onToggleFilters}
      style={({pressed}:{pressed:boolean})=>({flexDirection:'row',alignItems:'center',gap:6,paddingHorizontal:12,paddingVertical:9,borderRadius:10,borderWidth:1,borderColor:filtersOpen||active?p.accent:p.line,backgroundColor:filtersOpen||active?p.tint:p.panel,opacity:pressed?.7:1})}>
      <Text style={{color:filtersOpen||active?p.accent:p.ink,fontSize:12,fontWeight:'600'}}>☰ 筛选</Text>
      {!!active&&<View style={{minWidth:17,height:17,borderRadius:9,paddingHorizontal:4,alignItems:'center',justifyContent:'center',backgroundColor:p.accent}}><Text style={{color:p.onAccent,fontSize:10,fontWeight:'800'}}>{active}</Text></View>}
    </Pressable>
    {canReset&&<Pressable accessibilityRole="button" accessibilityLabel="重置全部筛选" onPress={onReset} style={({pressed}:{pressed:boolean})=>({paddingHorizontal:6,paddingVertical:9,opacity:pressed?.6:1})}><Text style={{color:p.accent,fontSize:12,fontWeight:'600'}}>重置</Text></Pressable>}
  </View>;
}
