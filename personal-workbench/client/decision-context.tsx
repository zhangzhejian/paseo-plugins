import {useState,type ReactNode} from 'react';
import {Pressable,Text,View} from 'react-native';
import type {DecisionContext,Evidence} from '../shared/decision-context';
import {type,type Palette} from './theme';
import {Disclosure} from './ui';

function Quote({value,p}:{value:Evidence;p:Palette}){
 const [open,setOpen]=useState(false);
 return <View style={{gap:4}}>
  <Text selectable style={{...type.body,color:p.ink}}>{value.text}{value.clipped?'…（摘录已截短）':''}</Text>
  <Pressable accessibilityRole="button" accessibilityLabel={`${open?'收起':'查看'}来源 ${value.seq}`} hitSlop={6} onPress={()=>setOpen(v=>!v)} style={{alignSelf:'flex-start'}}><Text style={{...type.code,fontSize:11,color:p.muted}}>{open?'收起来源':'来源'} {value.seq}</Text></Pressable>
  {open&&<View style={{marginTop:4,paddingLeft:12,paddingVertical:4,borderLeftWidth:2,borderLeftColor:p.strong,gap:4}}><Text style={{...type.code,fontSize:11,color:p.muted}}>当前会话 · 消息 {value.seq} · {value.role==='user'?'你的请求':'Agent 回复，未独立核验'} · {value.at?new Date(value.at).toLocaleString():'时间未知'}</Text><Text selectable style={{...type.meta,lineHeight:20,color:p.sub}}>{value.quote}</Text></View>}
 </View>;
}
/** 没有交接卡时的决定说明：左列是固定的问题，右列只放会话原文，缺什么就写缺什么。 */
export function DecisionBrief({context,p,stale=false}:{context?:DecisionContext;p:Palette;stale?:boolean}){
 const [history,setHistory]=useState(false),[scope,setScope]=useState(false);
 if(stale)return <Text style={{color:p.muted,...type.body}}>会话已有变化，旧决策摘要已隐藏。请保留备注后重新打开，读取最新上下文。</Text>;
 const quiet={...type.body,color:p.muted},action=context?.kind==='action',steps=(action?context?.steps:context?.options)??[];
 const row=(title:string,children:ReactNode,first=false)=><View style={{flexDirection:'row',flexWrap:'wrap',columnGap:16,rowGap:4,paddingVertical:12,borderTopWidth:first?0:1,borderTopColor:p.line}}><Text style={{width:124,color:p.sub,fontSize:12.5,lineHeight:21,fontWeight:'600'}}>{title}</Text><View style={{flexGrow:1,flexShrink:1,flexBasis:300,minWidth:0,gap:12}}>{children}</View></View>;
 const item=(title:string,value:Evidence|null|undefined,missing:string,first=false)=>row(title,value?<Quote value={value} p={p}/>:<Text style={quiet}>{missing}</Text>,first);
 const gaps=[!context?.original&&!context?.request?'目标':null,!context?.progress?'当前进展':null,!context?.why?'此时需要决定的原因':null,!context?.question?'具体决定':null,action?!context?.steps.length?'操作步骤':null:!context?.options.length?'选项及影响':null,!action&&!context?.recommendation?'推荐理由':null].filter(Boolean);
 return <View style={{gap:16}}>
  <View style={{borderWidth:1,borderColor:p.strong,borderRadius:8,overflow:'hidden'}}>
   <Text style={{...type.meta,color:p.muted,paddingHorizontal:14,paddingVertical:7,backgroundColor:p.panel,borderBottomWidth:1,borderBottomColor:p.line}}>摘自 Agent 的回复，内容未独立核验</Text>
   <View style={{paddingHorizontal:14}}>
   {item('需要你做什么',context?.question,'未取得本轮具体问题。请先查看原会话中的权限请求或提问。',true)}
   {row(action?'需要完成的操作':'选项与待确认事项',steps.length?steps.map((option,i)=><Quote key={i} value={option} p={p}/>):<Text style={quiet}>{action?'最新回复没有列出明确操作步骤。':'最新回复未列出可识别的选项及影响。不能默认“同意 / 拒绝”的后果。'}</Text>)}
   {!action&&item('Agent 的推荐及理由',context?.recommendation,'尚未明确说明推荐理由。')}
   {item('暂不回复会怎样',context?.waiting,'尚未说明；不会把沉默当作同意。')}
   </View>
  </View>
  <View>
   {item('你原本想做什么',context?.original,'未取得起始目标；不能用会话标题代替。',true)}
   {context?.request&&context.request.seq!==context.original?.seq&&item('你最近的要求',context.request,'')}
   {item('现在做到哪里了',context?.progress,'最新回复未明确说明当前进展。')}
   {item('为什么现在需要你',context?.why,'最新回复未明确说明原因。')}
  </View>
  {!!gaps.length&&<Text style={{color:p.muted,...type.meta}}>还缺少：{gaps.join('、')}。这些内容没有替你猜测；可先回会话请 Agent 补充，再作决定。</Text>}
  <View>
   {!!context?.history.length&&<Disclosure label={history?'收起此前讨论':'查看此前讨论'} text="此前讨论" open={history} onPress={()=>setHistory(v=>!v)} p={p}><Text style={{color:p.muted,...type.meta}}>以下是之前的回复摘录，只作历史背景，不代表当前进度或仍有效的选项。</Text>{context.history.map((value,i)=><Quote key={i} value={value} p={p}/>)}</Disclosure>}
   <Disclosure label="摘要来源与读取范围" open={scope} onPress={()=>setScope(v=>!v)} p={p}><Text style={{color:p.muted,...type.meta}}>{context?.notes.join('\n')||'尚未取得来源记录。'}{'\n'}不调用额外模型，不根据关键词推断未说明的风险、授权或验证结果。每条内容可展开核对来源。</Text></Disclosure>
  </View>
 </View>;
}
