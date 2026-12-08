import test from 'node:test';
import assert from 'node:assert/strict';
import {parseHandoff} from '../shared/handoff';
const base={status:'delivered',headline:'笔记格式已定为 Markdown，文件已创建',request:'在这个目录建一份笔记',done:[{text:'创建 notes.md',verified:true,evidence:'ls notes.md'}],notDone:[],decisions:[],actions:[]};
const decision={question:'笔记用什么格式？',context:'只影响新文件，不改已有文件。',options:[{label:'A',action:'Markdown',cost:'无',risk:'原文有符号'},{label:'B',action:'纯文本',cost:'无',risk:'无标题层级'}],recommend:'A',reason:'便于渲染',ifNoReply:'不创建文件'};
test('accepts a well-formed delivered card',()=>{assert.equal(parseHandoff(base).ok,true);});
test('rejects decisions hidden in delivered',()=>{const r=parseHandoff({...base,decisions:[decision]});assert.equal(r.ok,false);assert.match((r as {problems:string[]}).problems[0],/decide/);});
test('rejects verified without evidence',()=>{const r=parseHandoff({...base,done:[{text:'跑了测试',verified:true}]});assert.equal(r.ok,false);});
test('rejects recommend outside options',()=>{const r=parseHandoff({...base,status:'decide',decisions:[{...decision,recommend:'C'}]});assert.equal(r.ok,false);});
test('requires nextUpdateBy for progress',()=>{assert.equal(parseHandoff({...base,status:'progress'}).ok,false);assert.equal(parseHandoff({...base,status:'progress',nextUpdateBy:'2026-12-08T12:00:00+08:00'}).ok,true);});
test('rejects English-dominant headline',()=>{assert.equal(parseHandoff({...base,headline:'Notes file created as markdown 已完成'}).ok,false);});

import {mkdtemp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {extractJson,forkCommand,parseForkOutput} from '../server/fork-card';
import {spawnSync} from 'node:child_process';
import {writeFileSync} from 'node:fs';
import {HandoffStore} from '../server/handoff-store';
test('extractJson tolerates prose and code fences',()=>{assert.deepEqual(extractJson('好的：\n```json\n{"a":1}\n```'),{a:1});assert.equal(extractJson('没有 JSON'),null);});
test('store keeps the latest cards per agent and counts coverage',async()=>{
 const store=new HandoffStore(join(await mkdtemp(join(tmpdir(),'handoff-')),'h.json'));
 const card=parseHandoff(base);assert.ok(card.ok);
 for(let i=0;i<7;i++)await store.add({agentId:'a',turnId:`t${i}`,at:'2026-12-08T10:00:00Z',source:i%2?'fork':'tool',provider:'claude',card:card.card});
 await store.miss('2026-12-08T11:00:00Z');
 const got=await store.read(['a','b']);assert.equal(got.a.length,5);assert.equal(got.a[0].turnId,'t6');assert.deepEqual(got.b,[]);
 assert.deepEqual((await store.coverage())['2026-12-08'],{tool:4,fork:3,none:1});
});

test('fork commands stay read-only and resume the original session',()=>{
 const bins={claude:'claude',codex:'codex'};
 const c=forkCommand({provider:'claude',sessionId:'s1',model:'claude-opus-5-5',cwd:'/tmp'},bins)!;
 assert.deepEqual(c.args.slice(0,4),['-p','--resume','s1','--fork-session']);assert.ok(c.args.includes('--no-session-persistence'));assert.equal(c.args[c.args.indexOf('--tools')+1],'');assert.match(c.args[c.args.indexOf('--settings')+1],/disableAllHooks/);
 const x=forkCommand({provider:'codex',sessionId:'t1',model:null,cwd:'/tmp'},bins)!;
 assert.deepEqual(x.args.slice(0,2),['exec','fork']);assert.ok(x.args.includes('sandbox_mode="read-only"'));assert.ok(x.args.includes('t1'));
 assert.equal(forkCommand({provider:'pi',sessionId:'p',model:null,cwd:'/tmp'},bins),null);
});
test('fork output parsing for both providers',()=>{
 assert.deepEqual(parseForkOutput('claude',JSON.stringify({structured_output:{a:1}})),{a:1});
 assert.deepEqual(parseForkOutput('claude',JSON.stringify({result:'好的 {"a":2}'})),{a:2});
 assert.deepEqual(parseForkOutput('codex',['{"type":"thread.started"}',JSON.stringify({type:'item.completed',item:{type:'agent_message',text:'{"a":3}'}})].join('\n')),{a:3});
 assert.equal(parseForkOutput('codex','not json'),null);
});
test('stop hook blocks once, passes with a card, ignores other sessions',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'gate-')),hook=join(import.meta.dirname,'..','bin','handoff-gate.py');
 const run=(env:Record<string,string>,input:object)=>spawnSync(hook,{input:JSON.stringify(input),env:{...process.env,...env},encoding:'utf8'}).stdout;
 const env={PASEO_HANDOFF_AGENT:'agent-1',PASEO_HANDOFF_GATE_DIR:dir};
 assert.equal(run({PASEO_HANDOFF_AGENT:'',PASEO_HANDOFF_GATE_DIR:''},{stop_hook_active:false}),'');
 assert.match(run(env,{stop_hook_active:false}),/"decision": "block"/);
 assert.equal(run(env,{stop_hook_active:true}),'');
 writeFileSync(join(dir,'agent-1.ok'),'x');assert.equal(run(env,{stop_hook_active:false}),'');
});
