import {memo} from 'react';
import {Icon as HostIcon} from '@getpaseo/plugin/client/ui';
import type {Bucket} from '../shared/model';
import {web} from './theme';

/** 16 网格的线性图标。网页端直接画 SVG；原生端用 Paseo 自带的 Lucide 图标（第一项是名称）。 */
const shapes={
 inbox:['Inbox','M2 9h3.2l1 2h3.6l1-2H14M3.4 3.5h9.2L14 9v3a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V9z'],
 pulse:['Activity','M1.5 8.2h3L6.6 3l2.9 10 2-4.8h3'],
 list:['List','M6 4h7.5M6 8h7.5M6 12h7.5M2.6 4h.01M2.6 8h.01M2.6 12h.01'],
 search:['Search','M7 11.8a4.8 4.8 0 1 0 0-9.6 4.8 4.8 0 0 0 0 9.6zM10.5 10.5 14 14'],
 filter:['ListFilter','M2.5 4.5h11M4.5 8h7M6.5 11.5h3'],
 refresh:['RotateCw','M13.6 2.8v3.4h-3.4M13.2 6.1A5.5 5.5 0 1 0 13.4 9.2'],
 down:['ChevronDown','M4 6.2 8 10.2l4-4'],up:['ChevronUp','M4 9.8l4-4 4 4'],
 right:['ChevronRight','M6.2 4 10.2 8l-4 4'],left:['ArrowLeft','M13 8H3.2M7 4 3 8l4 4'],
 close:['X','M4.2 4.2l7.6 7.6M11.8 4.2l-7.6 7.6'],
 open:['ArrowUpRight','M5 11 11.2 4.8M5.8 4.5h5.7v5.7'],
 check:['Check','M3 8.5 6.4 12 13 4.6'],
 clock:['Clock','M8 13.7A5.7 5.7 0 1 0 8 2.3a5.7 5.7 0 0 0 0 11.4zM8 5v3.2l2.1 1.3'],
 folder:['Folder','M2 4.6a1 1 0 0 1 1-1h2.9l1.5 1.7H13a1 1 0 0 1 1 1v5.5a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1z'],
 archive:['Archive','M2 3.3h12v3.2H2zM3 6.5v6.2h10V6.5M6.4 9.2h3.2'],
 reply:['CornerUpLeft','M6.2 3.6 2.8 7l3.4 3.4M2.8 7h6.4a4 4 0 0 1 4 4v1.6'],
 history:['History','M2.7 5.3A5.7 5.7 0 1 1 2.3 8.6M2.5 2.4v3.1h3.1M8 5v3.2l2.1 1.3'],
 pause:['Pause','M5.6 3.6v8.8M10.4 3.6v8.8'],play:['Play','M5 3.4v9.2l7.2-4.6z'],
 board:['Columns3','M2.4 3h11.2v10H2.4zM6.1 3v10M9.9 3v10'],
 star:['Star','M8 2.1l1.8 3.7 4.1.6-3 2.9.7 4L8 11.4l-3.6 1.9.7-4-3-2.9 4.1-.6z'],
 commit:['GitCommitHorizontal','M8 10.6a2.6 2.6 0 1 0 0-5.2 2.6 2.6 0 0 0 0 5.2zM1.5 8h3.9M10.6 8h3.9'],
 rocket:['Rocket','M6 10 4 8c1-3.2 3.4-5.6 9-5.8-.2 5.6-2.6 8-5.8 9zM4.2 8 2 7.8 4.6 5M8.2 12l.2 2.1 2.6-2.6M9.9 6.1h.01M2.4 13.6c0-1.4.5-2.2 1.6-2.4'],
 checks:['ListChecks','M2 4.4 3.2 5.6 5.4 3M2 10.9l1.2 1.2 2.2-2.6M8 4.5h6M8 11h6'],
 alert:['TriangleAlert','M8 2.4 14.2 13H1.8zM8 6.4v3M8 11.2h.01'],
 calendar:['CalendarCheck','M2.5 4.2h11v9.3h-11zM2.5 7h11M5.4 2.5v2.6M10.6 2.5v2.6M6 10.2l1.4 1.4 2.6-2.8'],
 host:['Server','M2.5 3h11v4h-11zM2.5 9h11v4h-11zM5 5h.01M5 11h.01'],
} as const;
export type IconName=keyof typeof shapes;
export const Icon=memo(function Icon({name,color,size=14}:{name:IconName;color:string;size?:number}){
 const [lucide,d]=shapes[name];
 return web?<svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke={color} strokeWidth={1.45} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{flex:'none',display:'block'}}><path d={d}/></svg>
  :<HostIcon name={lucide} size={size} color={color}/>;
});

/**
 * 七种状态共用一套圆形标记，形状和颜色同时区分：
 * 实心 = 要你处理，空心带勾 = Agent 说做完了但你没核查，实心带勾 = 你已验收，虚线 = 状态不明。
 */
const marks:Record<Exclude<Bucket,'running'>|'overdue'|'attention',{lucide:string;fill?:true;dash?:string;d?:string}>={
 decision:{lucide:'CircleHelp',fill:true,d:'M6.2 6.3a1.85 1.85 0 1 1 2.75 1.6c-.65.36-.95.72-.95 1.35M8 11.35h.01'},
 action:{lucide:'CircleArrowRight',fill:true,d:'M5 8h5.6M8.3 5.6 10.8 8l-2.5 2.4'},
 blocked:{lucide:'CircleX',fill:true,d:'M6 6l4 4M10 6l-4 4'},
 review:{lucide:'CircleCheck',d:'M5.5 8.2 7.3 10l3.3-3.9'},
 accepted:{lucide:'BadgeCheck',fill:true,d:'M5.5 8.2 7.3 10l3.3-3.9'},
 unknown:{lucide:'CircleDashed',dash:'2.2 2.35'},
 overdue:{lucide:'Clock',d:'M8 5.1v3.1l2 1.2'},
 attention:{lucide:'CircleAlert',fill:true,d:'M8 4.7v4M8 11.2h.01'},
};
export type Mark=keyof typeof marks;
export const Glyph=memo(function Glyph({mark,color,cut,size=14}:{mark:Mark;color:string;cut:string;size?:number}){
 const m=marks[mark];
 return web?<svg width={size} height={size} viewBox="0 0 16 16" fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{flex:'none',display:'block'}}>
  <circle cx="8" cy="8" r={m.fill?7.2:6.4} fill={m.fill?color:'none'} stroke={m.fill?'none':color} strokeWidth={1.6} strokeDasharray={m.dash}/>
  {!!m.d&&<path d={m.d} stroke={m.fill?cut:color} strokeWidth={1.65}/>}
 </svg>:<HostIcon name={m.lucide} size={size} color={color}/>;
});

/** 命令行里的盲文转圈（⠋⠙⠹…）画成十帧横条，动画只做 transform 分步位移。 */
const frames=[[0,1,3],[0,3,4],[0,3,4,5],[3,4,5],[2,3,4,5],[2,4,5],[1,2,5],[0,1,2,5],[0,1,2],[0,1,2,3]];
export const SPINNER_FRAMES=frames.length;
export const SpinnerStrip=memo(function SpinnerStrip({color,size}:{color:string;size:number}){
 return <svg width={size*frames.length} height={size} viewBox={`0 0 ${frames.length*16} 16`} aria-hidden="true" style={{display:'block'}}>
  {frames.map((lit,f)=>Array.from({length:6},(_,i)=><circle key={`${f}-${i}`} cx={f*16+(i<3?5.4:10.6)} cy={3+i%3*5} r={1.75} fill={color} opacity={lit.includes(i)?1:.2}/>))}
 </svg>;
});
