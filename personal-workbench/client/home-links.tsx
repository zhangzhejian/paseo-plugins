import {Pressable,Text} from 'react-native';
import {categories,groupItems,type Item} from '../shared/inbox';
import {type Live} from '../shared/prod';
import {localDay,type Entry} from '../shared/daily';
import {useRemembered} from './page-memory';
import {type,type Palette} from './theme';
import {Icon} from './icons';
import {Pane,type Press} from './ui';

// 只展示各页上次读到的结果。打开首页不会触发外部系统查询。
export function HomeLinks({p,now,open}:{p:Palette;now:number;open:(index:number)=>void}){
 const [inbox]=useRemembered<{items:Item[];github:{error:string};lark:{error:string}}|undefined>('inbox.data',undefined);
 const [live]=useRemembered<Live|undefined>('prod.live',undefined);
 const [error]=useRemembered('prod.error.live','');
 const daily=[useDaily('review'),useDaily('patrol'),useDaily('nightly')];
 const due=inbox&&groupItems(inbox.items).filter(g=>categories(g,new Date(now)).has('到期提醒')).length;
 const day=localDay(now),attention=daily.filter(d=>d.rows.some(r=>r.day===day&&r.state==='attention')).length;
 const links=[
  ['统一待办',inbox?.github.error||inbox?.lark.error?'部分来源异常':inbox?`${due} 项到期或逾期`:'查看到期事项'],
  ['Prod 发布',error?'读取失败':live?`${live.todos.length} 项待办 · ${live.ahead} 个提交领先`:'查看发布进度'],
  ['每日检查',daily.some(d=>d.error)?'读取失败':attention?`今日 ${attention} 项需关注`:daily.every(d=>d.at)?`今日 ${daily.filter(d=>d.rows.some(r=>r.day===day&&!r.manual)).length}/3 项有记录`:'查看检查结果']
 ];
 return <Pane title="工作概览" note="上次查看时的数据" p={p} last>
  {links.map(([title,note],i)=><Pressable key={title} accessibilityRole="button" onPress={()=>open(i+2)}
   style={({hovered,pressed}:Press)=>({flexDirection:'row',gap:8,alignItems:'center',height:31,backgroundColor:pressed||hovered?p.raised:'transparent'})}>
   <Text style={{color:p.ink,fontSize:13}}>{title}</Text>
   <Text numberOfLines={1} style={{flex:1,textAlign:'right',color:p.muted,...type.meta}}>{note}</Text>
   <Icon name="right" color={p.muted}/>
  </Pressable>)}
 </Pane>;
}
function useDaily(kind:string){
 return useRemembered('daily.'+kind,{at:0,busy:true,error:'',rows:[] as Entry[]})[0];
}
