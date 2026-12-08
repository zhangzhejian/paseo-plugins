import {useState} from 'react';
import {Platform,Text,View} from 'react-native';
import type {Bucket,Task} from '../shared/model';
import type {HostView} from '../shared/host';
import type {Palette} from './board';
import {Cockpit} from './cockpit';
import {MotionProvider,useMotionEnabled} from './motion';
import type {DeviceTokens} from './use-tokens';

/** Supplied by the plugin screen; a hook, so polling lives exactly as long as the live panel is mounted. */
export type LiveTokenSource=()=>DeviceTokens[];
export const fmt=(n:number)=>n>=1e8?`${(n/1e8).toFixed(2)}亿`:n>=1e4?`${(n/1e4).toFixed(1)}万`:n.toLocaleString('zh-CN',{maximumFractionDigits:1});
/** The home page folds the seven states into four classes: needs you, delivered, running, unsorted. */
export type Group='needs'|'review'|'running'|'other';
export const groupOf=(b:Bucket):Group=>['decision','action','blocked'].includes(b)?'needs':b==='review'?'review':b==='running'?'running':'other';
export const stateColors=['#FFBA7A','#A99AFF','#62DCC4','#69758A'];
export type OverviewProps={liveTokens?:LiveTokenSource;tasks:Task[];hosts:HostView[];p:Palette;now:number;onOpen:(t:Task)=>void;onShow:(scope:{bucket?:Bucket;needs?:boolean;host?:string;project?:string})=>void};

/** The workbench home page: the fusion command deck, with its own effects switch on top of the app-wide motion rules. */
export function FusionHome(props:OverviewProps){
  const inherited=useMotionEnabled(),[effects,setEffects]=useState(true);
  return <MotionProvider enabled={inherited&&effects}>
    {Platform.OS==='web'&&<style>{`
 #gallery-fusion [role="button"] {transition:background .16s,border-color .16s,opacity .16s}
 #gallery-fusion [role="button"]:hover {filter:brightness(1.12)}
 #gallery-fusion [role="button"]:focus-visible {outline:2px solid #a996ee;outline-offset:3px}
 @media(prefers-reduced-motion:reduce){#gallery-fusion * {animation:none!important;transition:none!important}}
 `}</style>}
    <View nativeID="gallery-fusion" testID="design-fusion" style={{backgroundColor:'#060E1A',borderRadius:18,padding:20,gap:20,minWidth:0,overflow:'hidden'}}>
      <Cockpit {...props} effects={effects} onToggleEffects={()=>setEffects(x=>!x)}/>
      <Text style={{color:'#9CB6C8',fontSize:10,borderTopWidth:1,borderTopColor:'#24445B',paddingTop:14}}>点击任务查看证据与操作 · 最后更新时间 ≠ 等待起点</Text>
    </View>
  </MotionProvider>;
}
