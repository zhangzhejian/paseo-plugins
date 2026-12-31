import {useState} from 'react';
import type {HostView} from '../shared/host';
import type {Kind} from '../shared/handoff-view';
import type {Task} from '../shared/model';
import type {TokenRange} from '../shared/tokens';
import {Cockpit} from './cockpit';
import {MotionProvider,useMotionEnabled} from './motion';
import type {Palette} from './theme';
import type {DeviceTokens} from './use-tokens';

/** Supplied by the plugin screen; a hook, so polling lives exactly as long as the token panes are mounted and visible. */
export type TokenSource=(range:TokenRange,minutes:30|60,visible:boolean)=>DeviceTokens[];
export const fmt=(n:number)=>n>=1e8?`${(n/1e8).toFixed(2)}亿`:n>=1e4?`${(n/1e4).toFixed(1)}万`:n.toLocaleString('zh-CN',{maximumFractionDigits:1});
export type OverviewProps={liveTokens?:TokenSource;tasks:Task[];hosts:HostView[];p:Palette;now:number;
 kindOf:(t:Task)=>Kind;
 /** 还有设备没读完：这时的 0 可能只是没读到，不能当成真的没有。 */
 loading?:boolean;incomplete?:boolean;
 /** 「在等你」清单的第一条。 */
 queue:Task[];onReady?:()=>void;onPane?:(index:number)=>void;usage?:number;
 /** 只看一台设备时的设备 id；narrowed 表示还按项目、标签或搜索筛选过。 */
 host?:string;narrowed?:boolean;
 /** 打开工作台的这台设备。 */
 localHost?:string;
 /** 打开原会话。 */
 openAgent:(id:string,hostId?:string)=>void;
 onOpen:(t:Task)=>void;onShow:(scope:{kind?:Kind;host?:string;project?:string})=>void};

/** The command deck, with its own effects switch on top of the app-wide motion rules. */
export function FusionHome(props:OverviewProps){
  const inherited=useMotionEnabled(),[effects,setEffects]=useState(true);
  return <MotionProvider enabled={inherited&&effects}><Cockpit {...props} effects={effects} onToggleEffects={()=>setEffects(x=>!x)}/></MotionProvider>;
}
