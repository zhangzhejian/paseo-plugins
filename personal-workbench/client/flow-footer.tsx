import {Text,View} from 'react-native';
import type {PluginPopoverProps,PluginSidebarItemProps} from '@getpaseo/plugin/client';
import {SidebarRow} from '@getpaseo/plugin/client/ui';
import {combineCost,combineLive,costNote,streamName,usd} from '../shared/tokens';
import {useTokens,type DeviceTokens} from './use-tokens';
import {openWorkbench} from './last-workbench';
import {fmt} from './overview';
import {tone,type,usePalette,type Palette} from './theme';
import {Button,Dot,figure} from './ui';

const state:Record<DeviceTokens['status'],string>={ready:'实时',loading:'连接中',offline:'离线',missing:'未接入',error:'读取失败'};

/** Live lane only: no 7-day snapshot reads from a sidebar row. Stops when the app is in the background. */
function useFlow(host:{id:string;label:string}){
  const devices=useTokens(host,'7d',30,true,{snapshots:false}).devices;
  const fresh=devices.filter(d=>d.status==='ready'&&d.live);
  return {devices,fresh,live:combineLive(fresh.map(d=>d.live!),30),today:fresh.reduce((n,d)=>n+d.live!.today.total,0),cost:combineCost(fresh.map(d=>({label:d.label,live:d.live!})))};
}

/** Last five minutes (30 × 10 s), scaled to its own peak. */
function Spark({values,p}:{values:number[];p:Palette}){
  const recent=values.slice(-30),peak=Math.max(1,...recent),color=tone('running',p).mark;
  return <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{flexDirection:'row',alignItems:'flex-end',gap:1,height:14,width:89}}>
    {recent.map((v,i)=><View key={i} style={{width:2,height:v?Math.max(2,v/peak*14):1,borderRadius:1,backgroundColor:v?color:p.strong}}/>)}
  </View>;
}

export function FlowFooter({host,theme,openPopover}:PluginSidebarItemProps){
  const {devices,fresh,live}=useFlow(host),p=usePalette(theme);
  const loading=!fresh.length&&devices.some(d=>d.status==='loading');
  const label=fresh.length?`实时 ${fmt(live.rate)} tok/s`:loading?'实时流速 · 连接中':'实时流速 · 无数据';
  return <SidebarRow icon="Activity" label={label} onPress={()=>openPopover(FlowPopover)} trailing={fresh.length?<Spark values={live.output} p={p}/>:undefined}/>;
}

function FlowPopover({host,theme,close,openScreen}:PluginPopoverProps){
  const {devices,fresh,live,today,cost}=useFlow(host),p=usePalette(theme),any=fresh.length>0;
  const agents=fresh.flatMap(d=>d.live!.agents.map(a=>({...a,host:d.label}))).filter(a=>a.outputPerSec>0).sort((a,b)=>b.outputPerSec-a.outputPerSec).slice(0,3);
  const muted={...type.meta,color:p.muted},number={...type.code,color:p.sub},block={gap:4,borderTopWidth:1,borderTopColor:p.line,paddingHorizontal:14,paddingVertical:11};
  const line=(key:string,mark:string|undefined,name:string,value:string,label?:string)=><View key={key} accessibilityLabel={label} style={{flexDirection:'row',alignItems:'center',gap:8}}>{!!mark&&<Dot color={mark}/>}<Text numberOfLines={1} style={{flex:1,minWidth:0,color:p.ink,...type.meta}}>{name}</Text><Text style={number}>{value}</Text></View>;
  return <View style={{minWidth:240,maxWidth:340}}>
    <View style={{paddingHorizontal:14,paddingTop:12,paddingBottom:11,gap:2}}>
      <Text style={muted}>输出速度 · 近 60 秒平均</Text>
      <Text accessibilityLabel={`输出 ${any?fmt(live.rate):'无数据'} token 每秒`} style={{color:p.ink,...figure}}>{any?fmt(live.rate):'—'}<Text style={{...type.code,fontSize:12,letterSpacing:0,color:p.muted}}> tok/s</Text></Text>
      <Text style={{...type.code,color:p.muted}}>读入 {any?fmt(live.inputRate):'—'} tok/s · 调用 {any?fmt(live.calls):'—'} 次/分</Text>
    </View>
    {any&&<View style={block}>
      <View accessibilityLabel={`今日花费约 ${cost.usd===null?'暂无价格':usd(cost.usd)}`} style={{flexDirection:'row',alignItems:'baseline',gap:8}}><Text style={{color:p.ink,...type.body,flex:1}}>今日花费</Text><Text style={{color:p.ink,fontSize:18,lineHeight:24,fontWeight:'500'}}>{cost.usd===null?'—':`≈ ${usd(cost.usd)}`}</Text></View>
      <Text style={muted}>{fmt(today)} tokens · 按 LiteLLM 公开价估算{costNote(cost,fmt)?`；${costNote(cost,fmt)}`:''}</Text>
    </View>}
    <View style={block}>{devices.map(d=>{const ready=d.status==='ready'&&!!d.live,value=ready?`${fmt(d.live!.now.outputPerSec)} tok/s`:state[d.status];return line(d.id,ready?tone('accepted',p).mark:d.status==='loading'?tone('decision',p).mark:p.faint,d.label,value,`${d.label}：${state[d.status]}${ready?`，${value}`:''}`);})}</View>
    {!!agents.length&&<View style={block}><Text style={muted}>输出最快的会话 · 近 2 分钟平均</Text>{agents.map(a=>line(`${a.host}:${a.sessionId}`,undefined,streamName(a),`${fmt(a.outputPerSec)} tok/s`))}</View>}
    <View style={block}><Button label="查看用量" trailing="right" onPress={()=>{close();openWorkbench(openScreen,{view:'tokens',at:String(Date.now())});}} p={p} kind="primary"/></View>
  </View>;
}
