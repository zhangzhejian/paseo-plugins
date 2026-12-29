import {useMemo} from 'react';
import {Platform,type TextStyle} from 'react-native';
import type {Bucket} from '../shared/model';

/**
 * 界面只用中性色，颜色只表示任务状态，像编辑器里的语法高亮。
 * 中性色取自 Paseo 当前主题，工作台因此跟随宿主的任意主题；状态色固定，深浅两组都核对过对比度。
 */
export type Palette={
 dark:boolean;
 /** 页面、侧栏和状态栏、选中和悬停。 */
 bg:string;panel:string;raised:string;
 /** 分隔线、控件边框。 */
 line:string;strong:string;
 /** 正文、次要文字、辅助文字、非文字的弱标记。 */
 ink:string;sub:string;muted:string;faint:string;
 /** 主按钮用正文色反白，不另设品牌色。 */
 accent:string;onAccent:string;tint:string;
};
export type ThemeColors={surface0:string;surface1?:string;surface2?:string;border?:string;foreground?:string;foregroundMuted?:string};

type Rgb=[number,number,number];
function parse(value:string|undefined):Rgb|null{
 const text=value?.trim()??'';
 const hex=/^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(text)?.[1];
 if(hex){
  const full=hex.length===3?[...hex].map(c=>c+c).join(''):hex;
  return [0,2,4].map(i=>parseInt(full.slice(i,i+2),16)) as Rgb;
 }
 const parts=/^rgb\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)\s*\)$/i.exec(text);
 return parts?[+parts[1],+parts[2],+parts[3]]:null;
}
const toHex=(rgb:number[])=>'#'+rgb.map(c=>Math.round(c).toString(16).padStart(2,'0')).join('').toUpperCase();
const mix=(a:Rgb,b:Rgb,t:number)=>toHex(a.map((c,i)=>c+(b[i]-c)*t));
export const alpha=(hex:string,a:number)=>hex+Math.round(a*255).toString(16).padStart(2,'0').toUpperCase();

const presets={
 dark:{surface0:'#181B1A',surface1:'#1E2120',surface2:'#272A29',foreground:'#FAFAFA',foregroundMuted:'#A1A5A4'},
 light:{surface0:'#FFFFFF',surface1:'#FAFAFA',surface2:'#F4F4F5',foreground:'#1A1A1E',foregroundMuted:'#71717A'},
};
export function paletteOf(colors:ThemeColors):Palette{
 const base=parse(colors.surface0)??parse(presets.dark.surface0)!;
 const dark=.299*base[0]+.587*base[1]+.114*base[2]<128,preset=presets[dark?'dark':'light'];
 const pick=(key:'surface1'|'surface2'|'foreground'|'foregroundMuted')=>parse(colors[key])??parse(preset[key])!;
 const ink=pick('foreground'),muted=pick('foregroundMuted');
 return {
  dark,bg:toHex(base),panel:toHex(pick('surface1')),raised:toHex(pick('surface2')),
  line:colors.border||mix(base,ink,dark?.1:.09),strong:mix(base,ink,dark?.22:.2),
  ink:toHex(ink),sub:mix(muted,ink,.55),muted:mix(muted,ink,dark?.06:.14),faint:mix(base,muted,.6),
  accent:toHex(ink),onAccent:toHex(base),tint:toHex(pick('surface2')),
 };
}
export const dark=paletteOf(presets.dark),light=paletteOf(presets.light);
export function usePalette(theme:{colors:ThemeColors}){
 const {surface0,surface1,surface2,border,foreground,foregroundMuted}=theme.colors;
 return useMemo(()=>paletteOf({surface0,surface1,surface2,border,foreground,foregroundMuted}),[surface0,surface1,surface2,border,foreground,foregroundMuted]);
}

/** [深色, 浅色]。mark 用于图形标记，text 用于状态文字。 */
const states:Record<Bucket,{mark:[string,string];text:[string,string]}>={
 decision:{mark:['#E2832D','#CC6F14'],text:['#FCB177','#844500']},
 action:{mark:['#A682E1','#8864C0'],text:['#CEB5FE','#644395']},
 blocked:{mark:['#E56163','#C9484C'],text:['#FEABA7','#933235']},
 review:{mark:['#37AF90','#088F73'],text:['#6BDCBC','#016852']},
 running:{mark:['#4A9CF1','#287CCF'],text:['#99C8FE','#0E599D']},
 unknown:{mark:['#9399A2','#7B8189'],text:['#BEC4CE','#535861']},
 accepted:{mark:['#53AF65','#319047'],text:['#8FD99A','#076B29']},
};
export type Tone={mark:string;text:string;wash:string;edge:string};
export function tone(bucket:Bucket,p:Palette):Tone{
 const {mark,text}=states[bucket],i=p.dark?0:1;
 return {mark:mark[i],text:text[i],wash:alpha(mark[i],p.dark?.14:.09),edge:alpha(mark[i],.42)};
}

/** 七种状态归成四类：需要你、等你验收、正在推进、待梳理。橙、青、蓝三色已用色盲模拟校验，灰色只表示“其他”。 */
export type Group='needs'|'review'|'running'|'other';
export const groups:readonly Group[]=['needs','review','running','other'];
export const groupLabels:Record<Group,string>={needs:'需要你',review:'等你验收',running:'正在推进',other:'待梳理'};
export const groupOf=(bucket:Bucket):Group=>['decision','action','blocked'].includes(bucket)?'needs':bucket==='review'?'review':bucket==='running'?'running':'other';
const groupBucket:Record<Group,Bucket>={needs:'decision',review:'review',running:'running',other:'unknown'};
export const groupTone=(group:Group,p:Palette)=>tone(groupBucket[group],p);

/** 编号、路径、时间和数字用等宽字体；本机装了 JetBrains Mono 就用它，和终端一致。 */
export const mono:TextStyle={
 fontFamily:Platform.select({web:'"JetBrains Mono","JetBrainsMonoNL NF","JetBrainsMono Nerd Font",ui-monospace,SFMono-Regular,Menlo,Consolas,monospace',ios:'Menlo',default:'monospace'}),
 fontVariant:['tabular-nums'],
};
export const web=Platform.OS==='web';
/** 标题换行时避免最后一行只剩一两个字。 */
const even=(web?{textWrap:'balance'}:{}) as TextStyle,tidy=(web?{textWrap:'pretty'}:{}) as TextStyle;

/** 常用字号。正文不小于 12，辅助信息不小于 11；大号数字在使用处单独写。 */
export const type={
 title:{...even,fontSize:20,lineHeight:28,fontWeight:'600',letterSpacing:-.2},
 heading:{fontSize:15,lineHeight:22,fontWeight:'600'},
 row:{...tidy,fontSize:14,lineHeight:21,fontWeight:'500'},
 body:{fontSize:13,lineHeight:21},
 meta:{fontSize:12,lineHeight:18},
 code:{...mono,fontSize:11.5,lineHeight:18},
} satisfies Record<string,TextStyle>;
