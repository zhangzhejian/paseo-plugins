import {useState} from 'react';
import {Pressable,Text,View} from 'react-native';
import type {HandoffEntry} from '../shared/handoff';
import {statusLabels} from '../shared/handoff-view';
import type {Palette} from './board';

const when=(iso:string)=>{const d=new Date(iso);return Number.isNaN(d.getTime())?iso:d.toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'});};

/** The handoff card as the user reads it: result first, then what needs them, then the record. */
export function HandoffCardView({entry,p,fresh=true}:{entry:HandoffEntry;p:Palette;fresh?:boolean}){
 const c=entry.card,[recordOpen,setRecordOpen]=useState(false),[openContext,setOpenContext]=useState<number|null>(null);
 const label=(text:string)=><Text style={{color:p.muted,fontSize:12,fontWeight:'700'}}>{text}</Text>;
 const line=(mark:string,text:string,sub?:string,color=p.muted)=><View style={{flexDirection:'row',gap:8,alignItems:'flex-start'}}><Text style={{width:14,color,fontSize:13,lineHeight:21,fontWeight:'700'}}>{mark}</Text><View style={{flex:1,minWidth:0,gap:2}}><Text selectable style={{color:p.ink,fontSize:13,lineHeight:21}}>{text}</Text>{!!sub&&<Text selectable style={{color:p.muted,fontSize:12,lineHeight:19}}>{sub}</Text>}</View></View>;
 return <View testID="handoff-card" style={{gap:14}}>
  <View style={{flexDirection:'row',flexWrap:'wrap',gap:8,alignItems:'center'}}>
   <Text style={{color:p.accent,fontSize:12,fontWeight:'700'}}>交接卡 · {statusLabels[c.status]}</Text>
   <Text style={{color:p.muted,fontSize:11}}>{when(entry.at)}{entry.source==='fork'?' · Agent 没有交卡，由分叉会话补写':''}{fresh?'':' · 这是上一轮的卡，会话之后有新动作'}</Text>
  </View>
  <Text selectable accessibilityRole="header" style={{color:p.ink,fontSize:17,fontWeight:'700',lineHeight:25}}>{c.headline}</Text>
  <Text selectable style={{color:p.muted,fontSize:12,lineHeight:19}}>你当时要：{c.request}</Text>
  {c.decisions.map((d,i)=><View key={i} style={{backgroundColor:p.tint,borderRadius:10,padding:14,gap:8}}>
   <Pressable accessibilityRole="button" accessibilityLabel={`${i+1}. ${d.question}，${openContext===i?'收起':'展开'}背景`} onPress={()=>setOpenContext(v=>v===i?null:i)}><Text style={{color:p.ink,fontSize:14,fontWeight:'700',lineHeight:22}}>{c.decisions.length>1?`${i+1}. `:''}{d.question}</Text><Text style={{color:p.muted,fontSize:12,lineHeight:19}} numberOfLines={openContext===i?undefined:2}>{d.context}</Text></Pressable>
   {d.options.map(o=><View key={o.label} style={{flexDirection:'row',gap:8}}><Text style={{width:34,color:o.label===d.recommend?p.accent:p.muted,fontSize:13,fontWeight:'700',lineHeight:21}}>{o.label===d.recommend?'★':''}{o.label}</Text><View style={{flex:1,minWidth:0}}><Text selectable style={{color:p.ink,fontSize:13,lineHeight:21,fontWeight:o.label===d.recommend?'700':'400'}}>{o.action}{o.label===d.recommend?'（推荐）':''}</Text><Text selectable style={{color:p.muted,fontSize:12,lineHeight:19}}>代价：{o.cost} · 风险：{o.risk}</Text></View></View>)}
   <Text selectable style={{color:p.muted,fontSize:12,lineHeight:19}}>推荐理由：{d.reason}</Text>
   <Text selectable style={{color:p.muted,fontSize:12,lineHeight:19}}>↳ 不回复时：{d.ifNoReply}</Text>
  </View>)}
  {!!c.actions.length&&<View style={{gap:6}}>{label('要你亲手做')}{c.actions.map((a,i)=><View key={i}>{line('↗',a.step,`为什么要你来：${a.whyYou}`,p.accent)}</View>)}</View>}
  {c.status==='progress'&&!!c.nextUpdateBy&&<Text style={{color:p.muted,fontSize:12}}>最晚汇报时间：{c.nextUpdateBy==='未约定'?'未约定':when(c.nextUpdateBy)}</Text>}
  {!!c.done.length&&<View style={{gap:6}}>{label(`做了什么（✓ 有证据 ${c.done.filter(d=>d.verified).length} 项，○ 自述 ${c.done.filter(d=>!d.verified).length} 项）`)}{c.done.map((d,i)=><View key={i}>{line(d.verified?'✓':'○',d.text,d.verified?d.evidence:undefined,d.verified?p.accent:p.muted)}</View>)}</View>}
  {!!c.notDone.length&&<View style={{gap:6}}>{label('没做的事')}{c.notDone.map((d,i)=><View key={i}>{line('×',d.text,`原因：${d.why}`)}</View>)}</View>}
  {(!!c.parked.length||!!c.terms.length)&&<Pressable accessibilityRole="button" onPress={()=>setRecordOpen(v=>!v)}><Text style={{color:p.accent,fontSize:12,fontWeight:'600'}}>{recordOpen?'收起':'展开'}{c.parked.length?`挂起事项 ${c.parked.length} 项`:''}{c.parked.length&&c.terms.length?'、':''}{c.terms.length?`术语 ${c.terms.length} 个`:''}</Text></Pressable>}
  {recordOpen&&!!c.parked.length&&<View style={{gap:6}}>{label('挂起事项（条件满足后再处理）')}{c.parked.map((x,i)=><View key={i}>{line('⏸',x.item,`条件：${x.condition}${x.reviewBy?` · 复查：${x.reviewBy}`:''}`)}</View>)}</View>}
  {recordOpen&&!!c.terms.length&&<View style={{gap:6}}>{label('术语')}{c.terms.map((t,i)=><View key={i}>{line('·',t.term,t.meaning)}</View>)}</View>}
 </View>;
}
