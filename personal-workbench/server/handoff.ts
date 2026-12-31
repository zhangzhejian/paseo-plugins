import {defineAgentTool,type PluginHandlerContext,type PluginServerContext} from '@getpaseo/plugin/server';
import {defineSettings} from '@getpaseo/plugin';
import {existsSync,mkdirSync,rmSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {z} from 'zod';
import {HANDOFF_CONVENTION,WRAPUP_PROMPT,canArchiveAfter,handoffSchema,parseHandoff,type Handoff} from '../shared/handoff';
import {HandoffStore} from './handoff-store';
import {reviewRoutine} from '../shared/priority';
import {onlyPicks} from '../shared/reply-choice';
import {findBinary,runFork,type ForkTarget} from './fork-card';
type PaseoApi=PluginHandlerContext['paseo'];

export const handoffSettings=defineSettings({id:'handoff',scope:'host',version:2,schema:z.object({
 inject:z.boolean().default(true).describe('给交互会话注入交接约定和 handoff 工具'),
 fork:z.boolean().default(true).describe('Agent 被拦下后仍没交卡时，分叉原会话补写交接卡'),
}),migrate:values=>{const v=(values??{}) as {inject?:boolean;fallback?:boolean};return {inject:v.inject??true,fork:v.fallback??true};}});
type Settings={inject:boolean;fork:boolean};
const DEFAULTS:Settings={inject:true,fork:true};

/**
 * Handoff cards come from the agent's own session:
 * 1. the convention and the `handoff` tool are injected into interactive sessions;
 * 2. a valid card leaves a marker file that the Stop hook (bin/handoff-gate.py) checks before letting the turn end;
 * 3. if the agent still ends without a card, a read-only fork of its session writes one, reusing the prompt cache.
 */
export function registerHandoff(server:PluginServerContext,dataDir:string,onChange:()=>void){
 const store=new HandoffStore(join(dataDir,'handoffs.json'));
 const gateDir=join(dataDir,'gate');mkdirSync(gateDir,{recursive:true,mode:0o700});
 const marker=(agentId:string)=>join(gateDir,`${agentId.replace(/[^\w.-]/g,'_')}.ok`);
 const bins={claude:findBinary('claude'),codex:findBinary('codex')};
 const settings=server.registerSettings(handoffSettings);
 let current:Settings=DEFAULTS;
 const readSettings=(s:Awaited<ReturnType<typeof settings.read>>)=>{current=s.status==='ready'?{...DEFAULTS,...(s.values as Partial<Settings>)}:DEFAULTS;};
 void settings.read().then(readSettings).catch(()=>{});
 const stopSettings=settings.subscribe(readSettings);
 const injected=new Set<string>(),pending=new Map<string,Handoff>(),forking=new Set<string>();
 const reviewed=new Set<string>();
 // Sessions being wrapped up. `sent` until the wrap-up turn ends; then the card whose decision or pending check still stands between the session and the archive.
 const wrapping=new Map<string,'sent'|Handoff>();

 const tool=defineAgentTool({name:'handoff',title:'提交交接卡',description:'每一轮结束前调用一次，提交给用户看的结构化交接卡。校验不通过会返回修改说明，改好后重新调用。',input:handoffSchema,
  async execute(input,{agent}){
   const result=parseHandoff(input);
   if(!result.ok)return {isError:true,text:`交接卡没有通过校验，请按下面的说明修改后重新调用 handoff：\n- ${result.problems.join('\n- ')}`};
   if(!reviewed.has(agent.id)&&reviewRoutine(result.card)){
    reviewed.add(agent.id);
    // 历史只触发一次额外提醒，不引用旧文本，更不能用旧选项替用户批准新动作。
    const previous=await store.read([agent.id]).then(rows=>rows[agent.id]).catch(()=>[]);
    const repeat=previous.some(entry=>entry.card.decisions.some(d=>d.question===result.card.decisions[0].question));
    const note=repeat?'同一会话曾问过相同问题。核对用户当时的决定是否仍适用，把可复用的做法写入本次交接，不能把旧决定当新授权。':'';
    return {isError:true,text:note+'这项测试请示可能已有授权。先核对本任务限制、已有批准和可用测试资源。明确覆盖时自行做完并验证，再交结果。未覆盖、用户要求逐次确认或仍无法判断时，写清实际缺口，直接重新交卡，保留用户的决定。此提示不构成授权。'};
   }
   pending.set(agent.id,result.card);injected.add(agent.id);
   writeFileSync(marker(agent.id),new Date().toISOString(),{mode:0o600});
   return {text:'交接卡已记录。'};
  }});

 const offOpen=server.addHook('agent.open.before',async({request})=>{
  const skip=!current.inject||request.purpose!=='interactive'||request.background||'paseo.schedule-id' in request.labels||'paseo.parent-agent-id' in request.labels;
  if(skip){injected.delete(request.agentId);return;}
  injected.add(request.agentId);
  return {...request,appendSystemPrompt:[...(request.appendSystemPrompt??[]),HANDOFF_CONVENTION],tools:[...request.tools,tool],
   env:{...request.env,PASEO_HANDOFF_AGENT:request.agentId,PASEO_HANDOFF_GATE_DIR:gateDir}};
 });

 const offBefore=server.addHook('agent.turn.before',async({agent})=>{
  reviewed.delete(agent.id);pending.delete(agent.id);rmSync(marker(agent.id),{force:true});
 });

 const offAfter=server.addHook('agent.turn.after',async({agent,turnId,outcome},{paseo})=>{
  reviewed.delete(agent.id);
  const wrap=wrapping.get(agent.id);wrapping.delete(agent.id);
  if(agent.background||!injected.has(agent.id)&&!pending.has(agent.id)&&!wrap)return;
  const at=new Date().toISOString();let card=pending.get(agent.id);pending.delete(agent.id);
  if(card){await store.add({agentId:agent.id,turnId,at,source:'tool',provider:agent.provider,card});onChange();}
  else if(outcome.kind==='completed')card=await forkCard(paseo,agent,turnId,at);
  // 收尾归档: archive once a card leaves nothing for the user. Until then the wrap-up stays open across the user's picks and the agent's own follow-up turns.
  if(!wrap||!card||outcome.kind!=='completed'||!await onlyWrapup(paseo,agent.id,turnId,wrap))return;
  if(!canArchiveAfter(card)){wrapping.set(agent.id,card);return;}
  try{await paseo.agents.ref(agent.id).archive();onChange();}catch{}
 });

 /** Nothing new was asked in this turn: only the wrap-up message, bare picks, or no user message at all (a scheduled check, a finished background task). Unreadable means no. */
 async function onlyWrapup(paseo:PaseoApi,agentId:string,turnId:string|null,wrap:'sent'|Handoff){
  if(!turnId)return false;
  try{
   const {entries}=await paseo.agents.ref(agentId).timeline.refetch({direction:'tail',limit:1,wholeTurns:true});
   const rows=entries.filter(e=>e.turnId===turnId);
   return rows.length>0&&rows.every(({item})=>item.type!=='user_message'||item.text.trim()===WRAPUP_PROMPT||onlyPicks(item.text,wrap==='sent'?undefined:wrap));
  }catch{return false;}
 }

 async function forkCard(paseo:PaseoApi,agent:{id:string;provider:string;cwd:string},turnId:string|null,at:string):Promise<Handoff|undefined>{
  if(!current.fork||forking.has(agent.id)){await store.miss(at);return;}
  forking.add(agent.id);
  try{
   // The timeline page carries the agent snapshot, including the provider session to fork from.
   const page=await paseo.agents.ref(agent.id).timeline.refetch({direction:'tail',limit:1}) as unknown as {agent?:{persistence?:{sessionId?:string}|null;runtimeInfo?:{sessionId?:string}|null;model?:string|null}};
   const snapshot=page.agent??{};
   const sessionId=snapshot.persistence?.sessionId??snapshot.runtimeInfo?.sessionId;
   const target:ForkTarget|null=sessionId?{provider:agent.provider,sessionId,model:snapshot.model??null,cwd:agent.cwd}:null;
   const parsed=target?parseHandoff(await runFork(target,bins)):null;
   if(parsed?.ok){await store.add({agentId:agent.id,turnId,at,source:'fork',provider:agent.provider,card:parsed.card});onChange();return parsed.card;}
   await store.miss(at);
  }catch{await store.miss(at).catch(()=>{});}
  finally{forking.delete(agent.id);}
 }

 /** 收尾归档: ask an idle session to settle what the user asked for and clean up; the turn-after hook archives it once nothing is left. */
 async function wrapup(paseo:PaseoApi,agentId:string,requireMessage=false){
  const ref=paseo.agents.ref(agentId),snapshot=await ref.refresh();
  if(!snapshot)throw Error('会话已不可用');
  const a=snapshot.agent;
  if(wrapping.get(agentId)==='sent')throw Error('已发送收尾指令');
  if(a.archivedAt)throw Error('会话已归档');
  // closed = the provider process has stopped; sending reopens it. Only a live turn or a pending permission blocks wrap-up.
  if(a.status==='running'||a.status==='initializing')throw Error('会话正在运行，等它停下再收尾归档');
  if(a.pendingPermissions?.length)throw Error('会话在等权限审批，请先到原会话处理');
  // The working directory (often a removed worktree) is gone: the session cannot reopen, and a stopped session has nothing left running. Archive directly.
  if(a.status!=='idle'&&a.cwd&&!existsSync(a.cwd)){
   if(requireMessage)throw Error('工作目录不存在，无法发送收尾指令');
   await ref.archive();onChange();return {ok:true as const,archived:true};}
  wrapping.set(agentId,'sent');
  try{await ref.send(WRAPUP_PROMPT);}catch(e){wrapping.delete(agentId);throw e;}
  return {ok:true as const,archived:false};
 }

 return {store,wrapup,close:()=>{offOpen();offBefore();offAfter();stopSettings();}};
}
