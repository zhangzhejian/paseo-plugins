import type {ReactNode} from 'react';
import {Pressable,Text,View} from 'react-native';
import type {Task} from '../shared/model';
import {shortAge} from '../shared/time';
import {Glyph,type Mark} from './icons';
import {ActivityTrack,ChangeFlash,StatusMotion} from './motion';
import {ask,headline,plain} from './task-text';
import {tone,type,web,type Palette} from './theme';
import {selectedState,type Press} from './ui';

/** 队列和列表共用的一行：状态标记、结论、要你做什么、来源，右侧是距上次更新的时长。 */
export function TaskRow({task,p,now,active,label,meta,onOpen,mark,trailing}:{task:Task;p:Palette;now:number;active:boolean;label:string;meta:string;onOpen:(task:Task)=>void;mark?:Mark;trailing?:ReactNode}){
 const c=tone(mark==='overdue'?'blocked':task.bucket,p),line=ask(task),title=plain(headline(task));
 return <View style={{flexDirection:'row',alignItems:'center',backgroundColor:active?p.raised:'transparent',borderBottomWidth:1,borderBottomColor:p.line}}>
  <Pressable testID="task-row" accessibilityRole="button" accessibilityLabel={label} {...selectedState(active)} onPress={()=>onOpen(task)}
   style={({pressed,hovered}:Press)=>({flex:1,minWidth:0,flexDirection:'row',gap:10,paddingLeft:16,paddingRight:14,paddingVertical:11,backgroundColor:!active&&(pressed||hovered)?p.panel:'transparent',opacity:task.stale?.7:1})}>
   <ChangeFlash signal={`${task.bucket}:${task.revision}:${task.version}`} color={c.mark}/>
   {active&&<View style={{position:'absolute',left:0,top:0,bottom:0,width:2,backgroundColor:p.ink}}/>}
   <View style={{width:14,height:21,justifyContent:'center'}}>{mark?<Glyph mark={mark} color={c.mark} cut={p.bg}/>:<StatusMotion bucket={task.bucket} color={c.mark} p={p}/>}</View>
   <View style={{flex:1,minWidth:0,gap:2}}>
    <Text numberOfLines={2} style={{color:p.ink,...type.row}}>{title}</Text>
    {!!line&&<Text numberOfLines={1} style={{color:p.sub,...type.meta}}>{plain(line)}</Text>}
    <Text numberOfLines={1} style={{color:p.muted,...type.code}}>{task.stale&&<Text style={{color:tone('blocked',p).text}}>旧数据</Text>}{task.stale?' · ':''}{meta}</Text>
   </View>
   <Text style={{color:p.muted,...type.code,lineHeight:21,minWidth:26,textAlign:'right'}}>{shortAge(task.updatedAt,now)}</Text>
  </Pressable>
  {trailing}
  {task.bucket==='running'&&<View style={{position:'absolute',left:0,right:0,bottom:-1}}><ActivityTrack color={c.mark} background={p.line}/></View>}
 </View>;
}
/** 键盘换行时把当前行滚进视野。 */
export function revealActiveRow(root:unknown){
 if(web)requestAnimationFrame(()=>(root as HTMLElement|null)?.querySelector('[data-testid="task-row"][aria-pressed="true"]')?.scrollIntoView({block:'nearest'}));
}
