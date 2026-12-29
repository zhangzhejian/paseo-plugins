import {useState} from 'react';
import {Pressable,Text,View} from 'react-native';
import type {DecisionContext,Evidence} from '../shared/decision-context';
import {type,type Palette} from './theme';
import {Disclosure} from './ui';

const Quote=({value,p}:{value:Evidence;p:Palette})=><Text selectable style={{...type.body,color:p.ink}}>{value.text}{value.clipped?'…（摘录已截短）':''}</Text>;
/** 摘自同一条消息的几句话共用一个来源，点开看原文。 */
function Source({values,p}:{values:Evidence[];p:Palette}){
 const [open,setOpen]=useState(false),{seq,role,at}=values[0];
 return <View style={{gap:4}}>
  <Pressable accessibilityRole="button" accessibilityLabel={`${open?'收起':'查看'}来源 ${seq}`} hitSlop={6} onPress={()=>setOpen(v=>!v)} style={{alignSelf:'flex-start'}}><Text style={{...type.code,fontSize:11,color:p.muted}}>{open?'收起来源':'来源'} {seq}</Text></Pressable>
  {open&&<View style={{marginTop:4,paddingLeft:12,paddingVertical:4,borderLeftWidth:2,borderLeftColor:p.strong,gap:4}}><Text style={{...type.code,fontSize:11,color:p.muted}}>当前会话 · 消息 {seq} · {role==='user'?'你的请求':'Agent 回复，未独立核验'} · {at?new Date(at).toLocaleString():'时间未知'}</Text><Text selectable style={{...type.meta,lineHeight:20,color:p.sub}}>{values.map(v=>v.quote).join('\n')}</Text></View>}
 </View>;
}
/** 没有交接卡时的决定说明：左列是固定的问题，右列只放会话原文；没找到的归到一句“还缺少”。 */
export function DecisionBrief({context,p,said='',stale=false}:{context?:DecisionContext;p:Palette;
 /** 页面标题已经写过的那句话，不再重复。 */
 said?:string;stale?:boolean}){
 const [history,setHistory]=useState(false);
 if(stale)return <Text style={{color:p.muted,...type.body}}>会话已有变化，旧决策摘要已隐藏。请保留备注后重新打开，读取最新上下文。</Text>;
 const action=context?.kind==='action',steps=(action?context?.steps:context?.options)??[],question=context?.question;
 const known=(rows:[string,(Evidence|null|undefined)[]][])=>rows.flatMap(([title,values])=>{const found=values.filter(v=>!!v);return found.length?[{title,found}]:[];});
 const rows=(list:ReturnType<typeof known>,sourced=false)=>list.map(({title,found},n)=><View key={title} style={{flexDirection:'row',flexWrap:'wrap',columnGap:16,rowGap:4,paddingVertical:12,borderTopWidth:n?1:0,borderTopColor:p.line}}><Text style={{width:124,color:p.sub,fontSize:12.5,lineHeight:21,fontWeight:'600'}}>{title}</Text><View style={{flexGrow:1,flexShrink:1,flexBasis:300,minWidth:0,gap:8}}>{found.map((value,i)=><Quote key={i} value={value} p={p}/>)}{sourced&&<Source values={found} p={p}/>}</View></View>);
 const asks=known([['需要你做什么',[said&&question?.text.replace(/^【[^】]*】\s*/,'')===said?null:question]],[action?'需要完成的操作':'选项与待确认事项',steps],['Agent 的推荐及理由',[action?null:context?.recommendation]],['暂不回复会怎样',[context?.waiting]]]);
 const background=known([['你原本想做什么',[context?.original]],['你最近的要求',[context?.request&&context.request.seq!==context.original?.seq?context.request:null]],['现在做到哪里了',[context?.progress]],['为什么现在需要你',[context?.why]]]);
 const gaps=[!context?.original&&!context?.request?'目标':null,!context?.progress?'当前进展':null,!context?.why?'此时需要决定的原因':null,!question?'具体决定':null,action?!steps.length?'操作步骤':null:!steps.length?'选项及影响':null,!action&&!context?.recommendation?'推荐理由':null,!context?.waiting?'不回复的后果':null].filter(Boolean);
 return <View style={{gap:16}}>
  {!!asks.length&&<View style={{borderWidth:1,borderColor:p.strong,borderRadius:8,overflow:'hidden'}}>
   <Text style={{...type.meta,color:p.muted,paddingHorizontal:14,paddingVertical:7,backgroundColor:p.panel,borderBottomWidth:1,borderBottomColor:p.line}}>摘自 Agent 的回复，内容未独立核验</Text>
   <View style={{paddingHorizontal:14,paddingBottom:12}}>{rows(asks)}<Source values={asks.flatMap(a=>a.found)} p={p}/></View>
  </View>}
  {!!background.length&&<View>{rows(background,true)}</View>}
  {!!gaps.length&&<Text style={{color:p.muted,...type.meta}}>还缺少：{gaps.join('、')}。这些内容没有替你猜测；可先回会话请 Agent 补充，再作决定。</Text>}
  {!!context?.history.length&&<Disclosure label={history?'收起此前讨论':'查看此前讨论'} text="此前讨论" open={history} onPress={()=>setHistory(v=>!v)} p={p}><Text style={{color:p.muted,...type.meta}}>以下是之前的回复摘录，只作历史背景，不代表当前进度或仍有效的选项。</Text>{context.history.map((value,i)=><View key={i} style={{gap:4}}><Quote value={value} p={p}/><Source values={[value]} p={p}/></View>)}</Disclosure>}
 </View>;
}
