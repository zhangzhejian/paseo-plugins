import {useState,type ReactNode} from 'react';
import {Pressable,Text,View} from 'react-native';
import type {HandoffEntry} from '../shared/handoff';
import {statusLabels} from '../shared/handoff-view';
import type {Bucket} from '../shared/model';
import {recheckTime} from '../shared/priority';
import {when} from '../shared/time';
import {Glyph,Icon} from './icons';
import {mono,tone,type,type Palette} from './theme';
import {Button,Disclosure,Line,Section,selectedState,Tag,type Press} from './ui';

const statusBucket:Record<HandoffEntry['card']['status'],Bucket>={decide:'decision',act:'action',blocked:'blocked',progress:'running',delivered:'review',discussion:'unknown'};

/**
 * 交接卡：先结果，再要用户做的事，最后是记录。左侧标记列一眼区分有证据、只是自述、没做和挂起。
 * 传入 `onPick` 时选项可以点选，只用来生成回复草稿；`bare` 用在已经写明状态和时间的页面里。
 */
export function HandoffCardView({entry,p,fresh=true,bare=false,picks={},onPick}:{entry:HandoffEntry;p:Palette;fresh?:boolean;bare?:boolean;picks?:Record<number,string>;onPick?:(decision:number,label:string)=>void}){
 const c=entry.card,[recordOpen,setRecordOpen]=useState(false),[proofOpen,setProofOpen]=useState(false),[openContext,setOpenContext]=useState<number|null>(null);
 const body={...type.body,color:p.ink},sub={...type.meta,color:p.muted},status=tone(statusBucket[c.status],p),proven=c.done.filter(d=>d.verified).length;
 const entryLine=(mark:ReactNode,text:string,detail?:string,clip=false)=><Line mark={mark}><Text selectable style={body}>{text}</Text>{!!detail&&<Text selectable numberOfLines={clip?1:undefined} style={sub}>{detail}</Text>}</Line>;
 const pair=(label:string,text:string)=><View style={{flexDirection:'row',gap:10}}><Text style={{...sub,width:56,flexShrink:0}}>{label}</Text><Text selectable style={{...sub,color:p.sub,flex:1,minWidth:0}}>{text}</Text></View>;
 return <View testID="handoff-card" style={{gap:20}}>
  <View style={{gap:6}}>
   {!bare&&<View style={{flexDirection:'row',flexWrap:'wrap',columnGap:10,rowGap:2,alignItems:'baseline'}}>
    <Text style={{color:status.text,fontSize:12,lineHeight:18,fontWeight:'600'}}>交接卡 · {statusLabels[c.status]}</Text>
    <Text style={{...type.code,fontSize:11,color:p.muted}}>{when(entry.at)}{fresh?'':' · 这是上一轮的卡，会话之后有新动作'}</Text>
   </View>}
   <Text selectable accessibilityRole="header" style={{color:p.ink,...type.title}}>{c.headline}</Text>
   <Text selectable style={sub}>你当时要：{c.request}</Text>
   {fresh&&c.attention&&<View style={{gap:3,padding:10,borderRadius:6,backgroundColor:tone(c.attention.impact==='critical'?'blocked':'decision',p).wash}}>
    <Text selectable style={{...type.row,color:p.ink}}>{c.attention.reason}</Text>
    {!!c.attention.dueBy&&<Text selectable style={{...type.meta,color:p.sub}}>决策时限 {when(c.attention.dueBy)}{Date.parse(c.attention.dueBy)<=Date.now()?' · 已到期':''}</Text>}
   </View>}
   {fresh&&recheckTime(c,entry.at,Date.now())&&<Text style={{...type.body,color:tone('decision',p).text}}>以下是 {when(entry.at)} 的方案。请先回复核对当前时间和条件，再决定。</Text>}
   {entry.source==='fork'&&<Text style={sub}>Agent 没有交卡，这张由分叉会话补写。</Text>}
  </View>

  {c.decisions.map((d,i)=><View key={i} style={{borderWidth:1,borderColor:p.strong,borderRadius:8,overflow:'hidden'}}>
   <Pressable accessibilityRole="button" accessibilityLabel={`${i+1}. ${d.question}，${openContext===i?'收起':'展开'}背景`} onPress={()=>setOpenContext(v=>v===i?null:i)} style={{paddingHorizontal:14,paddingTop:12,paddingBottom:11,gap:4,backgroundColor:p.panel}}>
    <Text style={{color:p.ink,fontSize:14,lineHeight:21,fontWeight:'600'}}>{c.decisions.length>1?`${i+1}. `:''}{d.question}</Text>
    <Text style={sub} numberOfLines={openContext===i?undefined:2}>{d.context}</Text>
   </Pressable>
   {d.options.map(o=>{const on=picks[i]===o.label,recommended=o.label===d.recommend;return <Pressable key={o.label} testID="decision-option" accessibilityRole={onPick?'button':undefined} accessibilityLabel={onPick?`选择 ${o.label}：${o.action}`:undefined} {...(onPick?selectedState(on):{})} disabled={!onPick} onPress={()=>onPick?.(i,o.label)}
    style={({pressed,hovered}:Press)=>({flexDirection:'row',gap:11,paddingHorizontal:14,paddingVertical:10,borderTopWidth:1,borderTopColor:p.line,backgroundColor:on||onPick&&(pressed||hovered)?p.raised:'transparent'})}>
    <View style={{width:22,height:22,borderRadius:5,borderWidth:1,alignItems:'center',justifyContent:'center',borderColor:on?p.ink:p.strong,backgroundColor:on?p.ink:'transparent'}}><Text style={{...mono,fontSize:12,lineHeight:16,fontWeight:'600',color:on?p.bg:p.ink}}>{o.label}</Text></View>
    <View style={{flex:1,minWidth:0,gap:2}}>
     <View style={{flexDirection:'row',flexWrap:'wrap',alignItems:'center',columnGap:8,rowGap:2}}><Text selectable={!onPick} style={{...body,fontWeight:recommended?'600':'400',flexShrink:1}}>{o.action}</Text>{recommended&&<Tag text="推荐" p={p} color={p.ink} wash={on?p.line:undefined}/>}</View>
     <Text selectable={!onPick} style={sub}>代价：{o.cost} · 风险：{o.risk}</Text>
    </View>
   </Pressable>;})}
   <View style={{paddingHorizontal:14,paddingVertical:10,gap:3,borderTopWidth:1,borderTopColor:p.line}}>{pair('推荐理由',d.reason)}{pair('不回复时',d.ifNoReply)}</View>
  </View>)}

  {!!c.actions.length&&<Section title="要你亲手做" p={p}>{c.actions.map((a,i)=><View key={i}>{entryLine(<Glyph mark="action" color={tone('action',p).mark} cut={p.bg}/>,a.step,`为什么要你来：${a.whyYou}`)}</View>)}</Section>}
  {c.status==='progress'&&!!c.nextUpdateBy&&<View style={{flexDirection:'row',alignItems:'center',gap:8}}><Icon name="clock" color={p.muted}/><Text style={sub}>最晚汇报时间：{c.nextUpdateBy==='未约定'?'未约定':when(c.nextUpdateBy)}</Text></View>}
  {!!c.done.length&&<Section title="做了什么" count={[proven?`有证据 ${proven}`:'',c.done.length-proven?`自述 ${c.done.length-proven}`:''].filter(Boolean).join(' · ')} p={p} right={!!proven&&<Button label={proofOpen?'收起证据':'展开证据'} onPress={()=>setProofOpen(v=>!v)} expanded={proofOpen} p={p} kind="ghost" small/>}>
   {c.done.map((d,i)=><View key={i}>{entryLine(d.verified?<Glyph mark="accepted" color={tone('accepted',p).mark} cut={p.bg}/>:<Glyph mark="unknown" color={p.faint} cut={p.bg}/>,d.text,d.verified?d.evidence:undefined,!proofOpen)}</View>)}
  </Section>}
  {!!c.notDone.length&&<Section title="没做的事" p={p}>{c.notDone.map((d,i)=><View key={i}>{entryLine(<Icon name="close" color={p.muted}/>,d.text,`原因：${d.why}`)}</View>)}</Section>}
  {(!!c.parked.length||!!c.terms.length)&&(()=>{const text=`${recordOpen?'收起':'展开'}${c.parked.length?`挂起事项 ${c.parked.length} 项`:''}${c.parked.length&&c.terms.length?'、':''}${c.terms.length?`术语 ${c.terms.length} 个`:''}`;return <Disclosure label={text} open={recordOpen} onPress={()=>setRecordOpen(v=>!v)} p={p}>
   {c.parked.map((x,i)=><View key={`p${i}`}>{entryLine(<Icon name="pause" color={p.muted}/>,x.item,`条件：${x.condition}${x.reviewBy?` · 复查：${x.reviewBy}`:''}`)}</View>)}
   {c.terms.map((t,i)=><View key={`t${i}`} style={{flexDirection:'row',flexWrap:'wrap',columnGap:10}}><Text selectable style={{...body,fontWeight:'600'}}>{t.term}</Text><Text selectable style={{...sub,lineHeight:21,flexShrink:1}}>{t.meaning}</Text></View>)}
  </Disclosure>;})()}
 </View>;
}
