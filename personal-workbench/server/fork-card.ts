import {execFile} from 'node:child_process';
import {existsSync} from 'node:fs';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {z} from 'zod';
import {handoffSchema} from '../shared/handoff';

/** The provider session a fork starts from. Same model keeps the prompt cache warm. */
export type ForkTarget={provider:string;sessionId:string;model:string|null;cwd:string};

const FORK_PROMPT='（个人工作台自动消息）你在这一轮结束时没有提交交接卡。现在按交接约定，只输出本轮交接卡的一个 JSON 对象。不要调用任何工具，不要开始新的工作。';
const schemaJson=()=>JSON.stringify((({$schema:_,...rest})=>rest)(z.toJSONSchema(handoffSchema,{io:'input'}) as Record<string,unknown>));

export function findBinary(name:string){
 const candidates=[join(homedir(),'.local','bin',name),`/opt/homebrew/bin/${name}`,`/usr/local/bin/${name}`];
 return candidates.find(p=>existsSync(p))??name;
}

/** Command line for a read-only fork that answers once and leaves the original session untouched. */
export function forkCommand(target:ForkTarget,bins:{claude:string;codex:string}){
 if(target.provider==='claude')return {bin:bins.claude,args:['-p','--resume',target.sessionId,'--fork-session','--no-session-persistence','--tools','','--settings','{"disableAllHooks":true}','--output-format','json','--json-schema',schemaJson(),...(target.model?['--model',target.model]:[]),FORK_PROMPT]};
 if(target.provider==='codex')return {bin:bins.codex,args:['exec','fork','--json','--skip-git-repo-check','-c','sandbox_mode="read-only"',...(target.model?['-c',`model="${target.model}"`]:[]),target.sessionId,`${FORK_PROMPT}\n字段说明（JSON Schema）：${schemaJson()}`]};
 return null;
}

/** Pull the first JSON object out of a model reply that may wrap it in prose or a code fence. */
export function extractJson(text:string):unknown{const start=text.indexOf('{'),end=text.lastIndexOf('}');if(start<0||end<=start)return null;try{return JSON.parse(text.slice(start,end+1));}catch{return null;}}

/** The card candidate in a fork's stdout: Claude prints one JSON result, Codex prints JSONL events. */
export function parseForkOutput(provider:string,stdout:string):unknown{
 if(provider==='claude'){try{const out=JSON.parse(stdout);return out.structured_output??(typeof out.result==='string'?extractJson(out.result):null);}catch{return null;}}
 let last='';
 for(const line of stdout.split('\n')){try{const event=JSON.parse(line);if(event.type==='item.completed'&&event.item?.type==='agent_message')last=event.item.text??'';}catch{}}
 return last?extractJson(last):null;
}

export function runFork(target:ForkTarget,bins:{claude:string;codex:string},timeoutMs=180000):Promise<unknown>{
 const command=forkCommand(target,bins);
 if(!command)return Promise.resolve(null);
 return new Promise(resolve=>execFile(command.bin,command.args,{cwd:target.cwd,timeout:timeoutMs,maxBuffer:16*1024*1024},(error,stdout)=>resolve(error&&!stdout?null:parseForkOutput(target.provider,String(stdout)))));
}
