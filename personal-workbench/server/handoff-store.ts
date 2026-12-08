import {mkdir,readFile,writeFile,rename,unlink} from 'node:fs/promises';
import {dirname} from 'node:path';
import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import {handoffSchema} from '../shared/handoff';

export const handoffEntrySchema=z.object({agentId:z.string(),turnId:z.string().nullable(),at:z.string(),source:z.enum(['tool','model']),provider:z.string(),card:handoffSchema});
export type HandoffEntry=z.infer<typeof handoffEntrySchema>;
const counts=z.object({tool:z.number(),model:z.number(),none:z.number()});
const fileSchema=z.object({version:z.literal(1),agents:z.record(z.string(),z.array(handoffEntrySchema)),days:z.record(z.string(),counts)});
type HandoffFile=z.infer<typeof fileSchema>;
const KEEP_PER_AGENT=5,KEEP_DAYS=60;
const empty=():HandoffFile=>({version:1,agents:{},days:{}});

/** Latest handoff cards per agent plus daily coverage counts. Writes are serialized and atomic. */
export class HandoffStore {
 private queue:Promise<unknown>=Promise.resolve();
 constructor(private file:string){}
 private async load():Promise<HandoffFile>{try{return fileSchema.parse(JSON.parse(await readFile(this.file,'utf8')));}catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return empty();throw Error('交接库读取失败，已保留原文件');}}
 private mutate<T>(change:(data:HandoffFile)=>T):Promise<T>{
  const work=this.queue.then(async()=>{
   const data=await this.load();const result=change(data);
   const days=Object.keys(data.days).sort();for(const day of days.slice(0,Math.max(0,days.length-KEEP_DAYS)))delete data.days[day];
   await mkdir(dirname(this.file),{recursive:true,mode:0o700});
   const tmp=`${this.file}.${randomUUID()}.tmp`;
   try{await writeFile(tmp,JSON.stringify(data),{flag:'wx',mode:0o600});await rename(tmp,this.file);}finally{await unlink(tmp).catch(()=>{});}
   return result;
  });
  this.queue=work.catch(()=>{});return work;
 }
 add(entry:HandoffEntry){return this.mutate(data=>{const list=[entry,...(data.agents[entry.agentId]??[])].slice(0,KEEP_PER_AGENT);data.agents[entry.agentId]=list;this.bump(data,entry.at,entry.source);return entry;});}
 /** Count a finished turn that ended without any card. */
 miss(at:string){return this.mutate(data=>{this.bump(data,at,'none');});}
 private bump(data:HandoffFile,at:string,key:'tool'|'model'|'none'){const day=at.slice(0,10);const c=data.days[day]??{tool:0,model:0,none:0};c[key]+=1;data.days[day]=c;}
 async read(agentIds:string[]){const data=await this.load();return Object.fromEntries(agentIds.map(id=>[id,data.agents[id]??[]]));}
 async coverage(){return (await this.load()).days;}
}
