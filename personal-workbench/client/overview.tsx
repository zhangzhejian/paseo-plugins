import {useState} from 'react';
import type {HostView} from '../shared/host';
import type {Kind} from '../shared/handoff-view';
import type {Task} from '../shared/model';
import {Cockpit} from './cockpit';
import {MotionProvider,useMotionEnabled} from './motion';
import type {Palette} from './theme';
import type {DeviceTokens} from './use-tokens';

/** Supplied by the plugin screen; a hook, so polling lives exactly as long as the live panel is mounted. */
export type LiveTokenSource=()=>DeviceTokens[];
export const fmt=(n:number)=>n>=1e8?`${(n/1e8).toFixed(2)}亿`:n>=1e4?`${(n/1e4).toFixed(1)}万`:n.toLocaleString('zh-CN',{maximumFractionDigits:1});
export type OverviewProps={liveTokens?:LiveTokenSource;tasks:Task[];hosts:HostView[];p:Palette;now:number;
 kindOf:(t:Task)=>Kind;
 /** 「在等你」清单的第一条。 */
 next?:Task;
 onOpen:(t:Task)=>void;onShow:(scope:{kind?:Kind;host?:string;project?:string})=>void};

/** The command deck, with its own effects switch on top of the app-wide motion rules. */
export function FusionHome(props:OverviewProps){
  const inherited=useMotionEnabled(),[effects,setEffects]=useState(true);
  return <MotionProvider enabled={inherited&&effects}><Cockpit {...props} effects={effects} onToggleEffects={()=>setEffects(x=>!x)}/></MotionProvider>;
}
