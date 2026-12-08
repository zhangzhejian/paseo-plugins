import {defineAgentTool,type PluginServerContext} from '@getpaseo/plugin/server';
import {defineSettings} from '@getpaseo/plugin';
import {mkdir} from 'node:fs/promises';
import {z} from 'zod';
import {FALLBACK_RULES,HANDOFF_CONVENTION,handoffSchema,parseHandoff,type Handoff} from '../shared/handoff';
import {HandoffStore} from './handoff-store';

export const handoffSettings=defineSettings({id:'handoff',scope:'host',version:1,schema:z.object({
 inject:z.boolean().default(true).describe('给交互会话注入交接约定和 handoff 工具'),
 fallback:z.boolean().default(true).describe('Agent 没交卡时用后台模型补写'),
 fallbackProvider:z.string().default('claude/claude-sonnet-5-5').describe('补写交接卡用的 provider/model'),
})});
type Settings={inject:boolean;fallback:boolean;fallbackProvider:string};
const DEFAULTS:Settings={inject:true,fallback:true,fallbackProvider:'claude/claude-sonnet-5-5'};

type Entry={item?:{type?:string;text?:string}};
const MAX_TRANSCRIPT=24000;
/** User and agent messages of the session, newest last, capped from the front. */
export function transcriptText(head:Entry[],tail:Entry[]){
 const line=(e:Entry)=>e.item?.type==='user_message'&&e.item.text?.trim()?`【用户】${e.item.text.trim()}`:e.item?.type==='assistant_message'&&e.item.text?.trim()?`【Agent】${e.item.text.trim()}`:null;
 const first=head.map(line).find(x=>x?.startsWith('【用户】'));
 let body=tail.map(line).filter(Boolean).join('\n\n');
 if(body.length>MAX_TRANSCRIPT)body='（前文省略）\n'+body.slice(-MAX_TRANSCRIPT);
 return first&&!body.includes(first)?`【会话最初的请求】${first.slice(4,1504)}\n\n${body}`:body;
}
/** Pull the first JSON object out of a model reply that may wrap it in prose or a code fence. */
export function extractJson(text:string):unknown{const start=text.indexOf('{'),end=text.lastIndexOf('}');if(start<0||end<=start)return null;try{return JSON.parse(text.slice(start,end+1));}catch{return null;}}

const FALLBACK_SYSTEM=`你替一个刚结束一轮工作的 Agent 补写交接卡。输入是会话记录（用户消息和 Agent 回复，不含工具输出）。只使用记录里有依据的信息；记录里没有证据的事，done 里一律标 verified=false。只输出一个 JSON 对象，不要输出任何其他文字。JSON 必须符合下面的字段说明。\n\n${HANDOFF_CONVENTION}\n\n${FALLBACK_RULES}\n\n字段说明（JSON Schema）：\n${JSON.stringify(z.toJSONSchema(handoffSchema,{io:'input'}))}`;

export function registerHandoff(server:PluginServerContext,dataDir:string,onChange:()=>void){
 const store=new HandoffStore(`${dataDir}/handoffs.json`);
 const settings=server.registerSettings(handoffSettings);
 let current:Settings=DEFAULTS;
 const readSettings=(s:Awaited<ReturnType<typeof settings.read>>)=>{current=s.status==='ready'?{...DEFAULTS,...(s.values as Partial<Settings>)}:DEFAULTS;};
 void settings.read().then(readSettings).catch(()=>{});
 const stopSettings=settings.subscribe(readSettings);
 const injected=new Set<string>(),pending=new Map<string,Handoff>(),filling=new Set<string>();

 const tool=defineAgentTool({name:'handoff',title:'提交交接卡',description:'每一轮结束前调用一次，提交给用户看的结构化交接卡。校验不通过会返回修改说明，改好后重新调用。',input:handoffSchema,
  execute(input,{agent}){
   const result=parseHandoff(input);
   if(!result.ok)return {isError:true,text:`交接卡没有通过校验，请按下面的说明修改后重新调用 handoff：\n- ${result.problems.join('\n- ')}`};
   pending.set(agent.id,result.card);
   return {text:'交接卡已记录。'};
  }});

 const offOpen=server.addHook('agent.open.before',async({request})=>{
  const skip=!current.inject||request.purpose!=='interactive'||request.background||'paseo.schedule-id' in request.labels||'paseo.parent-agent-id' in request.labels;
  if(skip){injected.delete(request.agentId);return;}
  injected.add(request.agentId);
  return {...request,appendSystemPrompt:[...(request.appendSystemPrompt??[]),HANDOFF_CONVENTION],tools:[...request.tools,tool]};
 });

 const offTurn=server.addHook('agent.turn.after',async({agent,turnId,outcome},{paseo})=>{
  if(!injected.has(agent.id)||agent.background)return;
  const at=new Date().toISOString(),card=pending.get(agent.id);pending.delete(agent.id);
  if(card){await store.add({agentId:agent.id,turnId,at,source:'tool',provider:agent.provider,card});onChange();return;}
  if(outcome.kind!=='completed')return;
  if(!current.fallback||filling.has(agent.id)){await store.miss(at);return;}
  filling.add(agent.id);
  try{
   const ref=paseo.agents.ref(agent.id);
   const tail=await ref.timeline.refetch({direction:'tail',limit:60,wholeTurns:true});
   const head=await ref.timeline.refetch({direction:'after',cursor:{epoch:tail.epoch,seq:0},limit:20});
   const transcript=transcriptText(head.entries as Entry[],tail.entries as Entry[]);
   const cwd=`${dataDir}/fallback`;await mkdir(cwd,{recursive:true,mode:0o700});
   const claude=current.fallbackProvider.startsWith('claude/');
   const helper=await paseo.agents.create({cwd,background:true,title:'交接卡补写',config:{provider:current.fallbackProvider,systemPrompt:FALLBACK_SYSTEM,...(claude?{modeId:'plan'}:{})},prompt:`会话记录：\n\n${transcript}`});
   const result=await helper.waitForFinish(180000);
   await helper.archive().catch(()=>{});
   const parsed=result.status==='idle'&&result.lastMessage?parseHandoff(extractJson(result.lastMessage)):null;
   if(parsed?.ok){await store.add({agentId:agent.id,turnId,at,source:'model',provider:agent.provider,card:parsed.card});onChange();}
   else await store.miss(at);
  }catch{await store.miss(at).catch(()=>{});}
  finally{filling.delete(agent.id);}
 });

 return {store,close:()=>{offOpen();offTurn();stopSettings();}};
}
