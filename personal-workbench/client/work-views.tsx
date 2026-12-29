import {useEffect,useState,useRef} from 'react';
import {View,Text,ScrollView} from 'react-native';
import {defaultFilter,emptyPreferences,preferencesSchema,type Preferences,type ViewFilter,projectOf} from '../shared/views';
import type {Board} from '../shared/model';
import {baseName} from './task-text';
import {type,type Palette} from './theme';
import {Button,Chip} from './ui';
export type PreferenceApi={read:()=>Promise<Preferences>;write:(p:Preferences)=>Promise<Preferences>};
export function useWorkViews(api?:PreferenceApi){
 const writing=useRef(false);
 const [prefs,setPrefs]=useState(emptyPreferences),[filter,setFilter]=useState(defaultFilter),[ready,setReady]=useState(!api),[busy,setBusy]=useState(false),[error,setError]=useState('');
 async function reload(){if(!api)return;setReady(false);setError('');try{const p=preferencesSchema.parse(await api.read());setPrefs(p);setFilter(p.current);setReady(true);}catch(e){setError(String(e));}}
 useEffect(()=>{let active=true;if(!api){setReady(true);return;}setReady(false);void api.read().then(value=>{if(active){const p=preferencesSchema.parse(value);setPrefs(p);setFilter(p.current);setReady(true);}}).catch(e=>{if(active)setError(String(e));});return()=>{active=false;};},[api]);
 async function commit(next:Preferences){if(!ready||writing.current)return;writing.current=true;setBusy(true);setError('');try{const saved=api?await api.write(next):{...next,version:next.version+1};setPrefs(saved);return true;}catch(e){setError(String(e));return false;}finally{writing.current=false;setBusy(false);}}
 return {prefs,filter,setFilter,ready,busy,error,reload,commit};
}
export type WorkViews=ReturnType<typeof useWorkViews>;
export const viewModes=[['inbox','收件箱'],['needs','现在需要我'],['focus','本次专注'],['later','稍后处理'],['everything','全部记录']] as const;
/** 窄屏没有侧栏，范围（收件箱 / 全部记录）也放在这里。 */
export function FilterPanel({work,board,p,modes}:{work:WorkViews;board:Board|null;p:Palette;modes?:React.ReactNode}){
 const {filter:f,setFilter}=work;
 const patch=(change:Partial<ViewFilter>)=>setFilter(v=>({...v,...change}));
 const projects=[...new Set((board?.tasks??[]).map(projectOf))].sort(),tags=[...new Set((board?.tasks??[]).flatMap(t=>t.workspaceLabels??[]))].sort();
 const row=(label:string,children:React.ReactNode)=><View style={{flexDirection:'row',alignItems:'center',gap:10}}><Text style={{color:p.muted,...type.meta,width:32}}>{label}</Text><ScrollView horizontal showsHorizontalScrollIndicator={false} style={{flex:1}} contentContainerStyle={{gap:6}}>{children}</ScrollView></View>;
 return <View style={{gap:9,paddingHorizontal:16,paddingVertical:12,backgroundColor:p.panel,borderBottomWidth:1,borderBottomColor:p.line}}>
  {!!modes&&row('范围',modes)}
  {row('项目',<><Chip text="全部项目" p={p} active={!f.project} onPress={()=>patch({project:''})}/>{[...new Set([...projects,...(f.project?[f.project]:[])])].map(project=><Chip key={project} label={`项目：${project}`} text={baseName(project)} p={p} active={f.project===project} onPress={()=>patch({project})}/>)}</>)}
  {row('标签',<><Chip text="全部标签" p={p} active={!f.label} onPress={()=>patch({label:''})}/>{[...new Set([...tags,...(f.label?[f.label]:[])])].map(label=><Chip key={label} label={`标签：${label}`} text={label} p={p} active={f.label===label} onPress={()=>patch({label})}/>)}</>)}
  {row('排序',([['priority','按处理优先级'],['recent','最近更新优先'],['oldest','最早更新优先']] as const).map(([sort,text])=><Chip key={sort} text={text} active={f.sort===sort} p={p} onPress={()=>patch({sort})}/>))}
  {row('分组',([['none','不分组'],['project','按项目分组'],['status','按状态分组']] as const).map(([group,text])=><Chip key={group} text={text} active={f.group===group} p={p} onPress={()=>patch({group})}/>))}
  <View style={{flexDirection:'row',flexWrap:'wrap',alignItems:'center',columnGap:12,rowGap:6,paddingTop:3}}><Button label="重置全部筛选" p={p} small onPress={()=>setFilter(defaultFilter())}/><Text style={{color:p.muted,...type.meta,flexShrink:1}}>范围同时影响列表、状态计数和优先事项，仅覆盖每台主机已加载的最近 60 个会话{board?.truncated?'（还有会话未加载）':''}。</Text></View>
 </View>;
}
/** Persistence state stays visible even when the filter panel is closed; data gaps live in the sync notices. */
export function ViewNotices({work,p}:{work:WorkViews;p:Palette}){
 const {ready,busy}=work;
 if(ready&&!busy&&!work.error)return null;
 return <View style={{gap:8,paddingHorizontal:16,paddingVertical:9,borderBottomWidth:1,borderBottomColor:p.line}}>
  {(!ready||busy)&&!work.error&&<Text style={{color:p.muted,...type.meta}}>{busy?'正在保存视图与安排…':'正在载入视图与安排…'}</Text>}
  {!!work.error&&<View style={{gap:8}}><Text accessibilityRole="alert" style={{color:p.ink,...type.body}}>{work.error}。本次更改未保存；请重新载入后重试。</Text><Chip text="重新载入视图与安排" p={p} disabled={busy} onPress={()=>void work.reload()}/></View>}
 </View>;
}
