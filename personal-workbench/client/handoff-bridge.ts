import {useEffect,useRef,useState} from 'react';
import type {PluginClientContext} from '@getpaseo/plugin/client';
import {handoffReadRpc,wrapupRpc} from '../shared/rpc';
import type {HandoffEntry} from '../shared/handoff';
import {taskKey} from '../shared/fleet';
import type {Board} from '../shared/model';

type Read=(agentIds:string[])=>Promise<Record<string,HandoffEntry[]>>;
type Wrapup=(agentId:string)=>Promise<unknown>;
type Bridge={read:Read;wrapup:Wrapup};
// Same pattern as the token bridge: each host's copy of the plugin registers its own host-scoped RPC.
const key=Symbol.for('personal-workbench.handoff-bridges.v2');
function registry():Map<string,Bridge>{const root=globalThis as typeof globalThis&{[key]?:Map<string,Bridge>};return root[key]??=new Map();}
/** 某台设备的交接卡；没装新版插件或读取失败时当作没有卡。 */
export async function cardsOn(hostId:string,ids:string[]){const read=registry().get(hostId)?.read,all:Record<string,HandoffEntry[]>={};if(read)for(let i=0;i<ids.length;i+=500)Object.assign(all,await read(ids.slice(i,i+500)).catch(()=>({})));return all;}
/** 收尾归档 must run on the host that owns the session. */
export function wrapupOn(hostId:string){return registry().get(hostId)?.wrapup;}
export function connectHandoffReader(client:PluginClientContext){
 let closed=false,remove=()=>{};const bridge:Bridge={read:agentIds=>client.rpc(handoffReadRpc,{agentIds}),wrapup:agentId=>client.rpc(wrapupRpc,{agentId})};
 void client.paseo.hosts.list().then(({self})=>{if(closed)return;registry().set(self.serverId,bridge);remove=()=>{if(registry().get(self.serverId)===bridge)registry().delete(self.serverId);};}).catch(()=>{});
 return()=>{closed=true;remove();};
}

export type Cards=Record<string,HandoffEntry|undefined>;
/**
 * Latest card per task, keyed by taskKey; `missing` lists hosts whose plugin cannot serve cards.
 * `kept` outlives the screen: reopening shows the same cards until each host answers again.
 */
export function useHandoffs(board:Board,local:{id:string;read:Read},kept:{cards:Cards}){
 const [cards,setCards]=useState(kept.cards),[missing,setMissing]=useState<string[]>([]);
 const localRef=useRef(local);localRef.current=local;
 const plan=new Map<string,string[]>();
 for(const task of board.tasks)if(task.hostId&&!task.stale)plan.set(task.hostId,[...(plan.get(task.hostId)??[]),task.id]);
 // Refetch whenever any host's board was read again; reading the local card file is cheap.
 const signature=JSON.stringify([board.fetchedAt,[...plan].map(([host,ids])=>[host,ids.slice(0,500)])]);
 useEffect(()=>{
  let active=true;const work=JSON.parse(signature)[1] as Array<[string,string[]]>;
  void Promise.all(work.map(async([hostId,ids])=>{
   const read=hostId===localRef.current.id?localRef.current.read:registry().get(hostId)?.read;
   if(!read)return {hostId,ok:false,entries:{}};
   try{return {hostId,ok:true,entries:await read(ids)};}catch{return {hostId,ok:false,entries:{}};}
  })).then(results=>{
   if(!active)return;
   const answered=new Set(results.map(r=>r.hostId));
   const next:Cards=Object.fromEntries(Object.entries(kept.cards).filter(([key])=>!answered.has(JSON.parse(key)[0])));
   for(const r of results)for(const [id,list] of Object.entries(r.entries))if(list[0])next[taskKey({id,hostId:r.hostId})]=list[0];
   kept.cards=next;setCards(next);setMissing(results.filter(r=>!r.ok).map(r=>r.hostId));
  });
  return()=>{active=false;};
 },[signature]);
 return {cards,missing};
}
