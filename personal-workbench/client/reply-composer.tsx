import {useEffect,useRef,useState,type ReactNode} from 'react';
import {ScrollView,Text,TextInput,useWindowDimensions,View} from 'react-native';
import type {Task} from '../shared/model';
import {artifactLinks} from '../shared/model';
import {taskKey} from '../shared/fleet';
import {choiceDraft,mergeDraft,replyChoices} from '../shared/reply-choice';
import type {PreparedReply,ReplyApi,ReplyResult} from './reply-api';
import {type,type Palette} from './theme';
import {Button,IconButton} from './ui';

type Draft={prepared?:PreparedReply;text:string;generated?:string;editing:boolean;result?:ReplyResult;error:string};
const drafts=new Map<string,Draft>(),blank=():Draft=>({text:'',editing:false,error:''});
const changed=(task:Task,d:Draft)=>!!d.prepared&&(!!task.stale||task.revision!==d.prepared.task.revision||task.bucket!==d.prepared.task.bucket);
const permission=(task:Task)=>/权限/.test(task.reason);

type Props={task:Task;api?:ReplyApi;p:Palette;openAgent:()=>void;preview?:boolean;children?:ReactNode;
 /** 用户在交接卡上点选后生成的草稿；变化时写入输入框，不发送。 */
 suggestion?:string;
 /** 交接卡里有推荐项时，主按钮一次选好全部推荐。 */
 recommend?:()=>void;
 /** 宽布局才在按钮上写快捷键。 */
 wide?:boolean;
};
/** 固定在详情底部的操作区：平时是一排按钮，点回复后在按钮上方展开输入区。选择只生成草稿，发送必须再点一次。 */
export function ReplyBar({task,api,p,openAgent,preview,children,suggestion,recommend,wide}:Props){
 const blocked=permission(task);
 if(blocked||!api||(!drafts.get(taskKey(task))?.prepared&&!['decision','action','blocked','unknown','review'].includes(task.bucket)))return <Bar p={p}><Button label={blocked?'到原会话处理权限':'打开会话'} trailing="open" onPress={openAgent} p={p} kind="primary" keycap={wide?'O':undefined} disabled={!!task.stale}/>{children}</Bar>;
 return <Composer {...{task,api,p,openAgent,preview,children,suggestion,recommend,wide}}/>;
}
const Bar=({p,children,panel}:{p:Palette;children:ReactNode;panel?:ReactNode})=><View style={{borderTopWidth:1,borderTopColor:p.line,backgroundColor:p.panel}}>{panel}<View style={{flexDirection:'row',flexWrap:'wrap',alignItems:'center',gap:8,paddingHorizontal:16,paddingVertical:11}}>{children}</View></View>;

function Composer({task,api,p,openAgent,preview,children,suggestion,recommend,wide}:Props&{api:ReplyApi}){
 const k=taskKey(task),{height}=useWindowDimensions(),lock=useRef(false);
 const [draft,setDraft]=useState<Draft>(()=>drafts.get(k)??blank()),[busy,setBusy]=useState(false),[expanded,setExpanded]=useState(()=>!!drafts.get(k));
 const patch=(change:Partial<Draft>|((d:Draft)=>Draft))=>setDraft(d=>{const next=typeof change==='function'?change(d):{...d,...change};drafts.set(k,next);return next;});
 const run=async(fn:()=>Promise<void>)=>{if(lock.current)return;lock.current=true;setBusy(true);try{await fn();}catch(e){patch({error:e instanceof Error?e.message:String(e)});}finally{lock.current=false;setBusy(false);}};
 const shortcut=task.handoffFresh?undefined:replyChoices({...task,reply:task.reply||`【需要你决定】${task.summary}\n${(task.card??[]).map(l=>'- '+l).join('\n')}`}).choices.find(c=>c.recommended);
 const prepare=(useRecommendation=false)=>run(async()=>{
  const prepared=await api.prepare(task),receipt=prepared.receipt;
  patch(d=>({...d,prepared,error:'',editing:!!d.text||!!receipt,...(receipt?{text:receipt.text,result:receipt.state}:{})}));
  if(useRecommendation&&!receipt&&prepared.task.revision===task.revision){const recommended=replyChoices(prepared.task).choices.find(c=>c.recommended);if(recommended)patch({text:choiceDraft(recommended),editing:true});}
  setExpanded(true);
 });
 useEffect(()=>{
  if(!suggestion)return;
  const current=drafts.get(k)??blank(),stale=changed(task,current),done=!!current.result;
  // 这一轮已经发过，或结果还没核对：不改写已发送的内容。
  if(done&&!(stale&&current.result==='sent')){setExpanded(true);return;}
  patch(d=>{const base=done?blank():d;return {...base,prepared:stale?undefined:base.prepared,text:mergeDraft(base.text,base.generated??'',suggestion),generated:suggestion,editing:true,error:''};});
  setExpanded(true);
  if(stale||!current.prepared)void prepare();
 },[suggestion]);
 const old=changed(task,draft),choices=draft.prepared?replyChoices(draft.prepared.task):null,note={...type.meta,color:p.muted},text={...type.body,color:p.ink};
 const button=(label:string,onPress:()=>void,primary=false,disabled=false)=><Button label={label} onPress={onPress} p={p} kind={primary?'primary':'outline'} disabled={busy||disabled} small={!primary}/>;
 const ready=draft.prepared,sendable=ready&&!draft.result;
 const panel=(expanded&&(!!ready||draft.editing)||busy||!!draft.error)&&<ScrollView style={{maxHeight:Math.max(220,Math.round(height*.46))}} contentContainerStyle={{paddingHorizontal:16,paddingTop:12,paddingBottom:4,gap:10}} keyboardShouldPersistTaps="handled">
  <View style={{flexDirection:'row',alignItems:'flex-start',gap:8}}><Text style={{...text,flex:1,minWidth:0,fontWeight:'600'}} numberOfLines={3}>{ready?`当前决定：${ready.task.decisionContext?.question?.text||ready.task.summary}`:'回复这个会话'}</Text>{expanded&&<IconButton label="收起回复区域" icon="down" onPress={()=>setExpanded(false)} p={p}/>}</View>
  {busy&&<Text style={note}>正在核对会话或发送，请稍候…</Text>}
  {!!draft.error&&<><Text accessibilityRole="alert" style={text}>{draft.error}</Text><View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>{!draft.result&&button('重新核对会话',()=>void prepare())}</View></>}
  {expanded&&ready&&<>
   {choices?.hint.startsWith('决定前')&&!artifactLinks(ready.task.reply).length&&<Text style={note}>作品入口未提供，请打开原会话查看。</Text>}
   {draft.result==='sent'&&old&&!task.stale&&task.bucket!=='running'&&button('处理新一轮决定',()=>{drafts.delete(k);setDraft(blank());setExpanded(false);})}
   {!draft.result&&!old&&!suggestion&&<><Text style={note}>{choices?.hint}</Text><View style={{gap:6}}>{choices?.choices.map((choice,i)=><View key={i}>{button(`${choice.recommended?'选择推荐':'选择方案'}：${choice.text.slice(0,65)}${choice.text.length>65?'…':''}`,()=>patch({text:choiceDraft(choice),editing:true,error:''}))}</View>)}{!draft.editing&&button('填写其他回复',()=>patch({editing:true,error:''}))}</View></>}
   {old&&!draft.result&&<View style={{flexDirection:'row',flexWrap:'wrap',alignItems:'center',gap:8}}><Text style={{...text,flexShrink:1}}>会话已有更新或来源离线。草稿已保留，请重新核对。</Text>{button('查看最新内容',()=>void prepare())}</View>}
  </>}
  {expanded&&draft.editing&&<>
   <TextInput accessibilityLabel="决定回复内容" multiline maxLength={12000} editable={!busy&&!draft.result} value={draft.text} onChangeText={value=>patch({text:value})} placeholder="明确写出本次选择、条件或需要补充的信息" placeholderTextColor={p.muted}
    style={{minHeight:108,borderWidth:1,borderColor:p.strong,borderRadius:6,paddingHorizontal:12,paddingVertical:10,color:p.ink,backgroundColor:p.bg,fontSize:13,lineHeight:21,textAlignVertical:'top'}}/>
   {ready&&<View style={{flexDirection:'row',flexWrap:'wrap',alignItems:'center',gap:8}}>
    <Text numberOfLines={1} style={{...type.code,color:p.muted,flexGrow:1,flexShrink:1,flexBasis:160}}>发送到 {ready.task.hostLabel||'演示设备'} · {ready.task.title}</Text>
    {sendable&&<><Button label="取消编辑" onPress={()=>patch({editing:false})} p={p} kind="ghost" disabled={busy}/>{button(preview?'模拟发送此决定':'发送此决定',()=>void run(async()=>{const result=await api.send(ready,draft.text);patch({result,error:''});}),true,!!old||!draft.text.trim())}</>}
   </View>}
  </>}
  {expanded&&draft.result==='sent'&&<Text accessibilityLiveRegion="polite" style={text}>{preview?'演示回复已记录，未发送真实消息。':task.bucket==='running'?'决定已发送 · Agent 正在处理':'决定已发送 · 等待会话状态更新'}</Text>}
  {expanded&&draft.result==='uncertain'&&<><Text accessibilityRole="alert" style={text}>发送结果尚未确认，暂不重复发送。请核对原会话；未找到消息也不代表发送失败。</Text>{button('核对发送结果',()=>void run(async()=>patch({result:await api.check(ready!),error:''})))}</>}
 </ScrollView>;
 const quick=!!recommend||!!shortcut;
 const start=()=>draft.prepared||draft.editing?setExpanded(true):recommend?recommend():void prepare(!!shortcut);
 return <Bar p={p} panel={panel}>
  {!expanded&&<Button label={quick?'选择推荐方案':'回复'} icon="reply" onPress={start} p={p} kind={['decision','action','blocked'].includes(task.bucket)?'primary':'outline'} disabled={busy||!!task.stale}/>}
  <Button label="打开会话" trailing="open" onPress={openAgent} p={p} keycap={wide?'O':undefined} disabled={!!task.stale}/>{children}
 </Bar>;
}
