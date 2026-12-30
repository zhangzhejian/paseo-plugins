import {Dispatches} from './dispatch';
import {PageMemory} from './page-memory';
import type {Cards} from './handoff-bridge';
import type {DeviceTokens} from './use-tokens';
import type {Tab} from './board';
import type {Scope} from '../shared/views';

// Only navigation state. Never retain task details or replies here.
export type ReturnState={
 pane:number;
 tab?:Tab;
 scope?:Scope;
 filtersOpen?:boolean;
 selection?:{key:string;hostId?:string;auto:boolean};
 y:number;
};
import type {Board} from '../shared/model';
import type {ObservationCache} from './remote-reader';
/** In-memory only; namespaced by the installation host. No closed-screen network work. */
export class SessionCache {
 readonly dispatches=new Dispatches();
 readonly ui:ReturnState={pane:0,y:0};
 readonly pages=new PageMemory();
 cards:Cards={};
 /** 指挥舱的 Token 数据：从会话回来先显示上次的数。 */
 readonly tokens:{current:Record<string,DeviceTokens>}={current:{}};
 private boards=new Map<string,{board:Board;used:number}>();
 readonly observations:ObservationCache=new Map();
 constructor(private now=Date.now){}
 read(hostIds:string[]):Record<string,Board>{
  const result:Record<string,Board>={};
  for(const [id,item] of this.boards){if(this.now()-item.used>30*60_000||!hostIds.includes(id)){this.boards.delete(id);continue;}result[id]=item.board;}
  return result;
 }
 write(boards:Record<string,Board>){for(const [id,board] of Object.entries(boards)){this.boards.delete(id);this.boards.set(id,{board:{...board,tasks:board.tasks.map(task=>({...task,reply:''}))},used:this.now()});}while(this.boards.size>12)this.boards.delete(this.boards.keys().next().value!);}
}
const scopes=new Map<string,SessionCache>();
export function sessionCache(installationHost:string){let cache=scopes.get(installationHost);if(!cache){cache=new SessionCache();scopes.set(installationHost,cache);}else{scopes.delete(installationHost);scopes.set(installationHost,cache);}while(scopes.size>3)scopes.delete(scopes.keys().next().value!);return cache;}
