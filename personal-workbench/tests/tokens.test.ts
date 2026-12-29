import {test} from 'node:test';import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm} from 'node:fs/promises';import {join} from 'node:path';import {tmpdir} from 'node:os';
import {TokenStore} from '../server/vendor/token-core.js';
import {registerTokens} from '../server/tokens';
import {snapshotSchema,summarize,total,combineLive,streamName} from '../shared/tokens';
import {registerCollector,collectorFor} from '../client/token-bridge';
import {tokenSnapshot,tokenLive} from '../preview/token-fixtures';
test('独立采集 Codex：缓存拆分、推理不重复、重复扫描与重启不重复计数',async()=>{
 const root=await mkdtemp(join(tmpdir(),'workbench-token-')),logs=join(root,'logs'),directory=join(root,'ledger'),now=Date.parse('2026-11-30T10:00:00Z');await mkdir(logs);
 const usage={input_tokens:100,cached_input_tokens:40,cache_write_input_tokens:10,output_tokens:20,reasoning_output_tokens:12,total_tokens:120};
 const event={type:'event_msg',timestamp:new Date(now-1000).toISOString(),payload:{type:'token_count',info:{last_token_usage:usage,total_token_usage:usage}}};
 await writeFile(join(logs,'rollout-test.jsonl'),[{type:'session_meta',payload:{id:'thread',cwd:'/demo'}},{type:'turn_context',payload:{model:'demo-model'}},{type:'event_msg',timestamp:new Date(now-5000).toISOString(),payload:{type:'task_started'}},{type:'response_item',payload:{type:'message',role:'user',content:[{type:'input_text',text:'PRIVATE_PROMPT'}]}},event,event].map(x=>JSON.stringify(x)).join('\n')+'\n');
 const options={directory,roots:[{source:'codex',path:logs}],now:()=>now,poll:false};let store=new TokenStore(options);
 try{await store.ready;const first=snapshotSchema.parse(await store.read({range:'7d',utcOffsetMinutes:480}));assert.equal(first.totals.calls,1);assert.equal(first.totals.input,50);assert.equal(first.totals.cacheWrite,10);assert.equal(first.totals.cacheRead,40);assert.equal(first.totals.reasoning,12);assert.equal(total(first.totals),120);await store.poll(true);assert.equal(snapshotSchema.parse(await store.read({range:'7d',utcOffsetMinutes:480})).totals.calls,1);await store.close();assert.ok(!(await readFile(join(directory,'tokens.json'),'utf8')).includes('PRIVATE_PROMPT'));store=new TokenStore(options);await store.ready;assert.equal(total(snapshotSchema.parse(await store.read({range:'7d',utcOffsetMinutes:480})).totals),120);}finally{await store.close();await rm(root,{recursive:true,force:true});}
});
test('跨设备统计累加，零用量仍可区分未接入',()=>{const a=tokenSnapshot('local','7d'),b=tokenSnapshot('remote-a','7d'),sum=summarize([a,b]);assert.equal(total(sum.totals),2100000);assert.equal(sum.daily.length,7);assert.deepEqual(sum.models.map(m=>[m.label,total(m)]),[['GPT 演示模型',1260000],['Claude 演示模型',630000],['轻量演示模型',210000]]);assert.equal(sum.daily.reduce((n,d)=>n+total(d),0),2100000);assert.equal(summarize([]).daily.length,0);});
test('跨设备实时桶按时间对齐而非下标相加',()=>{const a=tokenLive('local',30),b=tokenLive('remote-a',30);a.output=Array(180).fill(0);b.output=Array(180).fill(0);a.output[179]=100;b.output[178]=200;b.start=new Date(Date.parse(a.start)+10000).toISOString();const sum=combineLive([a,b],30);assert.equal(sum.output[178],300);assert.equal(sum.output[179],0);assert.equal(sum.rate,30);});
test('同一 host 重复注册不重复汇总，旧实例清理不删除新实例',()=>{const bridge={snapshot:async()=>tokenSnapshot('local','7d'),live:async()=>tokenLive('local',30)},removeOld=registerCollector('test-host',bridge),newBridge={...bridge},removeNew=registerCollector('test-host',newBridge);removeOld();assert.equal(collectorFor('test-host'),newBridge);removeNew();assert.equal(collectorFor('test-host'),undefined);});
test('到达量独立按时间聚合，不混入计时曲线',()=>{const a=tokenLive('local',30),b=tokenLive('remote-a',30);a.output.fill(0);b.output.fill(0);a.arrivalOutput=Array(180).fill(0);b.arrivalOutput=Array(180).fill(0);a.arrivalOutput[179]=100;b.arrivalOutput[178]=200;b.start=new Date(Date.parse(a.start)+10000).toISOString();const sum=combineLive([a,b],30);assert.equal(sum.arrivalOutput[178],300);assert.ok(sum.output.every(n=>n===0));});

test('实时会话优先显示标题，缺标题时显示来源和短 ID',()=>{
  assert.equal(streamName({title:'修复登录页',source:'claude',sessionId:'01a23820-c90e-4f00'}),'修复登录页');
  assert.equal(streamName({title:null,source:'codex',sessionId:'01a23820-c90e-4f00'}),'Codex 会话 · 01a23820');
});

// Paseo 0.23 在请求返回后会收回请求里的接口；较早的版本没有 server.paseo，但请求里的接口一直有效。
for(const host of ['新版','旧版'] as const)test(`${host} Paseo：请求返回后仍能读到会话标题`,async()=>{
 const root=await mkdtemp(join(tmpdir(),'workbench-names-')),logs=join(root,'.codex','sessions','2026','01','01'),before=process.env.HOME,now=Date.now();
 await mkdir(logs,{recursive:true});const usage={input_tokens:100,cached_input_tokens:40,output_tokens:20,reasoning_output_tokens:0,total_tokens:120};
 await writeFile(join(logs,'rollout-named.jsonl'),[{type:'session_meta',payload:{id:'named',cwd:'/demo'}},{type:'turn_context',payload:{model:'demo-model'}},{type:'event_msg',timestamp:new Date(now-9000).toISOString(),payload:{type:'task_started'}},{type:'event_msg',timestamp:new Date(now-2000).toISOString(),payload:{type:'token_count',info:{last_token_usage:usage,total_token_usage:usage}}}].map(x=>JSON.stringify(x)).join('\n')+'\n');
 const page={entries:[{agent:{id:'agent-1',provider:'codex',persistence:{provider:'codex',sessionId:'named'},title:'修复登录页',cwd:'/demo',createdAt:new Date(now).toISOString(),status:'idle',labels:{}},project:{projectKey:'demo',projectName:'demo'}}],pageInfo:{hasMore:false}};
 const lasting={agents:{list:async()=>page},config:{get:async()=>({config:{providers:{}}})}},handlers=new Map<string,Function>();
 const live=async()=>{
  let end=()=>{};const ended=new Promise<never>((_,reject)=>{end=()=>reject(Error('请求已结束'));});ended.catch(()=>{});
  const paseo=host==='旧版'?lasting:{agents:{list:()=>ended},config:{get:()=>ended}};
  try{return await handlers.get('workbench.tokens.live')!({windowMinutes:30,utcOffsetMinutes:480},{paseo});}finally{end();}
 };
 const data=join(root,'home','plugin-data','personal-workbench');await mkdir(data,{recursive:true});await writeFile(join(data,'prices-v2.json'),JSON.stringify({at:now,table:{}})); // 有当天的价格表就不会联网下载
 process.env.HOME=root;let close=async()=>{};
 try{
  close=registerTokens({handle:(rpc:{name:string},fn:Function)=>handlers.set(rpc.name,fn),...(host==='新版'?{paseo:lasting}:{})} as never,join(root,'home'));
  let row:{title:string|null;agentId:string|null}|undefined;
  for(let i=0;i<40&&!row?.title;i++){row=(await live()).agents[0];await new Promise(done=>setTimeout(done,50));}
  assert.deepEqual([row?.title,row?.agentId],['修复登录页','agent-1']);
 }finally{process.env.HOME=before;await close();await rm(root,{recursive:true,force:true});}
});
