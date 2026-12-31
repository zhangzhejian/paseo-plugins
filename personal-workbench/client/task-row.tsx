import {Pressable,Text,View} from 'react-native';
import {stateLabel} from '../shared/handoff-view';
import type {Task} from '../shared/model';
import {sameRequest} from '../shared/names';
import {shortAge} from '../shared/time';
import {Glyph,type Mark} from './icons';
import {ActivityTrack,ChangeFlash,StatusMotion} from './motion';
import {ask,headline,plain,projectName} from './task-text';
import {tone,type,web,type Palette} from './theme';
import {selectedState,type Press} from './ui';

type Props={task:Task;p:Palette;now:number;active:boolean;onOpen:(task:Task)=>void;mark?:Mark;
 /** 混在一起的清单才写状态词；会话在别的设备上才写设备名。 */
 state?:boolean;away?:boolean;
 /** 代替“要你做什么”的一句话。 */
 note?:string;old?:boolean};
/** 各分页共用的一行：状态标记和结论，下面一行是出处和要你做什么，右侧是距上次更新的时长。 */
export function TaskRow({task,p,now,active,onOpen,mark,state=false,away=false,note,old=false}:Props){
 const c=tone(mark==='overdue'?'blocked':task.bucket,p),title=plain(headline(task)),said=note??plain(ask(task)||task.auto||(sameRequest(task.title,headline(task))?'':task.title));
 const from=[state?stateLabel(task):'',projectName(task),away?task.hostLabel:''].filter(Boolean).join(' · ');
 return <View style={{backgroundColor:active?p.raised:'transparent',borderBottomWidth:1,borderBottomColor:p.line}}>
  <Pressable testID="task-row" accessibilityRole="button" accessibilityLabel={`查看：${title}`} {...selectedState(active)} onPress={()=>onOpen(task)}
   style={({pressed,hovered}:Press)=>({flexDirection:'row',gap:10,paddingLeft:16,paddingRight:14,paddingVertical:10,backgroundColor:!active&&(pressed||hovered)?p.panel:'transparent',opacity:old?.7:1})}>
   <ChangeFlash signal={`${task.bucket}:${task.revision}:${task.version}`} color={c.mark}/>
   {active&&<View style={{position:'absolute',left:0,top:0,bottom:0,width:2,backgroundColor:p.ink}}/>}
   <View style={{width:14,height:21,justifyContent:'center'}}>{mark?<Glyph mark={mark} color={c.mark} cut={p.bg}/>:<StatusMotion bucket={task.bucket} color={c.mark} p={p}/>}</View>
   <View style={{flex:1,minWidth:0,gap:2}}>
    <Text numberOfLines={2} style={{color:p.ink,...type.row}}>{title}</Text>
    <Text numberOfLines={1} style={{color:p.sub,...type.meta}}>{old&&<Text style={{color:tone('blocked',p).text}}>旧数据 · </Text>}<Text style={{...type.code,color:p.muted}}>{from}</Text>{said?`　${said}`:''}</Text>
   </View>
   <Text style={{color:p.muted,...type.code,lineHeight:21,minWidth:26,textAlign:'right'}}>{shortAge(task.updatedAt,now)}</Text>
  </Pressable>
  {task.bucket==='running'&&<View style={{position:'absolute',left:0,right:0,bottom:-1}}><ActivityTrack color={c.mark} background={p.line}/></View>}
 </View>;
}
/** 键盘换行时把当前行滚进视野。 */
export function revealActiveRow(root:unknown){
 if(web)requestAnimationFrame(()=>(root as HTMLElement|null)?.querySelector('[data-testid="task-row"][aria-pressed="true"]')?.scrollIntoView({block:'nearest'}));
}
