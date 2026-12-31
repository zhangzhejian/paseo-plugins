import {useState} from 'react';
import {Text,View} from 'react-native';
import {taskKey} from '../shared/fleet';
import type {QueueGroup} from '../shared/handoff-view';
import type {Bucket,Task} from '../shared/model';
import {Glyph,type Mark} from './icons';
import {TaskRow} from './task-row';
import {tone,type,type Palette} from './theme';
import {Button,GroupBar} from './ui';

export type SessionGroup={key:string;title?:string;mark?:Mark;bucket?:Bucket;tasks:Task[]};
/** 「在等你」每组用哪种标记和颜色；超时未汇报按“未完成”提醒。 */
export const faces:Record<Exclude<QueueGroup,'release'>,{bucket:Bucket;mark:Mark}>={decide:{bucket:'decision',mark:'decision'},act:{bucket:'action',mark:'action'},blocked:{bucket:'blocked',mark:'blocked'},overdue:{bucket:'blocked',mark:'overdue'}};

type Props={groups:SessionGroup[];selected:string|null;
 /** 收尾消息已发出，还没收尾完。 */
 wrapping:(task:Task)=>boolean;
 /** 正在用上次缓存、后台核对中的会话，不标“旧数据”。 */
 checking:(task:Task)=>boolean;
 /** 会话不在打开工作台的这台设备上。 */
 away:(task:Task)=>boolean;
 state:boolean;p:Palette;now:number;onOpen:(task:Task)=>void};
export function SessionList({groups,selected,wrapping,checking,away,state,p,now,onOpen}:Props){
 return <>{groups.map(g=><View key={g.key}>
  {!!g.title&&<GroupBar title={g.title} count={g.tasks.length} mark={g.mark&&g.bucket?<Glyph mark={g.mark} color={tone(g.bucket,p).mark} cut={p.panel}/>:undefined} p={p}/>}
  {g.tasks.map(t=>{const key=taskKey(t);return <TaskRow key={key} task={t} p={p} now={now} active={selected===key} onOpen={onOpen} mark={g.mark==='overdue'?'overdue':undefined} state={state} away={away(t)} old={!!t.stale&&!checking(t)} note={wrapping(t)?'已发收尾消息，收尾完成后自动归档':undefined}/>;})}
 </View>)}</>;
}

/** 已交付的会话一起收尾归档。先说明会发生什么，再点一次才发出；确认的是点第一下时看到的那几个。 */
export function ReleaseBar({tasks,p,onRelease}:{tasks:Task[];p:Palette;onRelease:(tasks:Task[])=>Promise<void>}){
 const [picked,setPicked]=useState<string[]|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const chosen=picked?tasks.filter(t=>picked.includes(taskKey(t))):[];
 async function send(){setBusy(true);setError('');try{await onRelease(chosen);}catch(e){setError(`部分会话没有发出：${e instanceof Error?e.message:String(e)}`);}finally{setBusy(false);setPicked(null);}}
 if(!tasks.length&&!error&&!busy)return null;
 return <View testID="release-bar" style={{gap:6,paddingLeft:16,paddingRight:14,paddingVertical:6,backgroundColor:p.panel,borderBottomWidth:1,borderBottomColor:p.line}}>
  {!!error&&<Text accessibilityRole="alert" style={{...type.meta,color:tone('blocked',p).text}}>{error}</Text>}
  <View style={{flexDirection:'row',alignItems:'center',flexWrap:'wrap',gap:8}}>
   <Text style={{...type.meta,color:p.muted,flexGrow:1,flexShrink:1,flexBasis:200}}>{busy?'正在发送收尾消息…':chosen.length?'先给会话发一条收尾消息，让它核对你要的事做完没有，再清理。都做完了就自动归档；没做完的会回到「在等你」问你，你回了选项，它做完再归档。':'看过结果就可以放下。'}</Text>
   {!!chosen.length&&!busy&&<Button label="取消" onPress={()=>setPicked(null)} p={p} kind="ghost" small/>}
   {!!tasks.length&&<Button label={chosen.length?`确认收尾归档 ${chosen.length} 个`:`收尾归档 ${tasks.length} 个`} icon={chosen.length?undefined:'archive'} onPress={()=>chosen.length?void send():setPicked(tasks.map(taskKey))} p={p} kind={chosen.length?'primary':'outline'} small disabled={busy}/>}
  </View>
 </View>;
}
