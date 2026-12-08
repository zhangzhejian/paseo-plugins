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
import {transcriptText,extractJson} from '../server/handoff';
import {HandoffStore} from '../server/handoff-store';
test('transcript keeps the first request when the tail no longer has it',()=>{
 const u=(text:string)=>({item:{type:'user_message',text}}),a=(text:string)=>({item:{type:'assistant_message',text}});
 const t=transcriptText([u('最初的任务'),a('好')],[u('第二个请求'),{item:{type:'tool_call'}},a('完成')]);
 assert.match(t,/^【会话最初的请求】最初的任务/);assert.match(t,/【用户】第二个请求\n\n【Agent】完成$/);
});
test('extractJson tolerates prose and code fences',()=>{assert.deepEqual(extractJson('好的：\n```json\n{"a":1}\n```'),{a:1});assert.equal(extractJson('没有 JSON'),null);});
test('store keeps the latest cards per agent and counts coverage',async()=>{
 const store=new HandoffStore(join(await mkdtemp(join(tmpdir(),'handoff-')),'h.json'));
 const card=parseHandoff(base);assert.ok(card.ok);
 for(let i=0;i<7;i++)await store.add({agentId:'a',turnId:`t${i}`,at:'2026-12-08T10:00:00Z',source:i%2?'model':'tool',provider:'claude',card:card.card});
 await store.miss('2026-12-08T11:00:00Z');
 const got=await store.read(['a','b']);assert.equal(got.a.length,5);assert.equal(got.a[0].turnId,'t6');assert.deepEqual(got.b,[]);
 assert.deepEqual((await store.coverage())['2026-12-08'],{tool:4,model:3,none:1});
});
