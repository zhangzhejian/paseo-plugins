import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {mergeBoards,taskKey,type Observation,type HostView} from '../shared/fleet';
import {RemoteRecords} from '../server/remote-records';
import {RemoteReader,bounded} from '../client/remote-reader';
import {Store} from '../server/store';
import {emptyAnnotation,type Board,type Task} from '../shared/model';
import type {PluginHandlerContext} from '@getpaseo/plugin/server';
const o:Observation={hostId:'host-a',hostLabel:'主机 A',id:'same-id',title:'远程任务',workspace:'/repo',provider:'codex',status:'idle',updatedAt:'2026-11-30T01:00:00Z',lastUserMessageAt:'2026-11-30T00:00:00Z',permission:false,error:false,background:false,reply:'【已完成】本地修复，尚未发布',source:'same-id · seq 2',warning:''};
async function records(fn:(records:RemoteRecords)=>Promise<void>){const dir=await mkdtemp(join(tmpdir(),'workbench-fleet-'));try{await fn(new RemoteRecords(new Store(join(dir,'reviews.json'))));}finally{await rm(dir,{recursive:true,force:true});}}
test('同名同 ID 会话跨主机隔离，旧本机命名空间不冲突',()=>records(async r=>{
 const a=await r.read(o),b=await r.read({...o,hostId:'host-b',hostLabel:'主机 B'});assert.notEqual(taskKey(a),taskKey(b));assert.notEqual(a.revision,b.revision);
 const annotation=emptyAnnotation();annotation.goal='只属于主机 A';await r.save({observation:o,revision:a.revision,version:0,annotation});
 assert.equal((await r.read(o)).annotation.goal,'只属于主机 A');assert.equal((await r.read({...o,hostId:'host-b'})).annotation.goal,'');
}));
test('远程新结果拒绝旧表单，来源读取失败拒绝写入',()=>records(async r=>{
 const task=await r.read(o);await assert.rejects(r.save({observation:{...o,reply:'【已完成】新的结果'},revision:task.revision,version:0,annotation:emptyAnnotation()}),/新内容/);
 await assert.rejects(r.save({observation:{...o,warning:'读取失败'},revision:task.revision,version:0,annotation:emptyAnnotation()}),/来源不完整/);
}));
test('离线主机保留旧数据并标记过时，不影响在线主机且移除主机不再混入',()=>records(async r=>{
 const a=await r.read(o),b=await r.read({...o,hostId:'host-b'});const base={fetchedAt:'2026-11-30T00:00:00Z',truncated:false,warning:''};
 const boards:Record<string,Board>={'host-a':{...base,tasks:[a]},'host-b':{...base,tasks:[b]}};
 const hosts:HostView[]=[{id:'host-a',label:'A',status:'online',sync:'live',error:'',updatedAt:base.fetchedAt},{id:'host-b',label:'B',status:'offline',sync:'polling',error:'断线',updatedAt:base.fetchedAt}];
 const merged=mergeBoards(hosts,boards);assert.equal(merged.tasks.length,2);assert.equal(merged.tasks[0].stale,false);assert.equal(merged.tasks[1].stale,true);
 assert.equal(mergeBoards(hosts.slice(0,1),boards).tasks.length,1);
}));
test('各台设备先后核对完缓存时清单不换序，离线的才排到最后',()=>records(async r=>{
 const make=(hostId:string,updatedAt:string)=>r.read({...o,hostId,updatedAt}),base={fetchedAt:'2026-11-30T00:00:00Z',truncated:false,warning:''};
 const boards:Record<string,Board>={'host-a':{...base,tasks:[await make('host-a','2026-11-30T01:00:00Z')]},'host-b':{...base,tasks:[await make('host-b','2026-11-30T02:00:00Z')]}};
 const order=(a:HostView['status'],b:HostView['status'])=>mergeBoards(([['host-a',a],['host-b',b]] as const).map(([id,status])=>({id,label:id,status,sync:'polling',error:'',updatedAt:base.fetchedAt})),boards).tasks.map(t=>t.hostId+(t.stale?' 旧':''));
 assert.deepEqual(order('cached','cached'),['host-b 旧','host-a 旧']);assert.deepEqual(order('online','cached'),['host-b 旧','host-a']);assert.deepEqual(order('online','online'),['host-b','host-a']);
 assert.deepEqual(order('online','offline'),['host-a','host-b 旧']);
}));
test('远程读取复用现有标准 API，不要求远程插件；缓存也按主机隔离',()=>records(async r=>{
 let calls=0;const agent={id:'same-id',title:'任务',cwd:'/repo',provider:'codex',status:'idle',updatedAt:o.updatedAt,lastUserMessageAt:o.lastUserMessageAt};
 const api={agents:{list:async()=>({entries:[{agent}],pageInfo:{hasMore:false}}),ref:()=>({refresh:async()=>({agent}),timeline:{refetch:async()=>{calls++;return {entries:[{seqStart:2,seqEnd:2,timestamp:o.updatedAt,item:{type:'assistant_message',text:o.reply}}]};}}})}} as unknown as PluginHandlerContext['paseo'];
 const reader=new RemoteReader(value=>r.read(value));const first=await reader.board(api,{id:'a',label:'A'});await reader.board(api,{id:'a',label:'A'});await reader.board(api,{id:'b',label:'B'});
 assert.equal(calls,2);assert.equal(first.tasks[0].hostId,'a');assert.equal(first.tasks[0].bucket,'review');
}));
test('无响应主机有超时边界',async()=>{await assert.rejects(bounded(new Promise(()=>{}),10),/超时/);});

test('远程上下文跟随来源主机；同 ID 不混入另一设备目标',()=>records(async records=>{
 const make=(goal:string)=>{const agent={id:'same-id',title:'任务',cwd:'/repo',provider:'codex',status:'idle',updatedAt:o.updatedAt,lastUserMessageAt:o.lastUserMessageAt};const entries=[{seqStart:1,timestamp:o.lastUserMessageAt!,item:{type:'user_message',text:goal}},{seqStart:2,timestamp:o.updatedAt,item:{type:'assistant_message',text:'需要决定：是否继续？\n【需要你决定】是否继续？'}}];return {agents:{ref:()=>({refresh:async()=>({agent}),timeline:{refetch:async()=>({entries,epoch:'e',hasOlder:false})}})}} as unknown as PluginHandlerContext['paseo'];};
 const reader=new RemoteReader(value=>records.read(value));const a=await reader.detail(make('修改课程练习界面'),{id:'a',label:'A'},'same-id'),b=await reader.detail(make('修改工作台标签筛选'),{id:'b',label:'B'},'same-id');assert.equal(a.decisionContext?.original?.text,'修改课程练习界面');assert.equal(b.decisionContext?.original?.text,'修改工作台标签筛选');assert.notEqual(a.revision,b.revision);
}));

function pageOf(count:number){
 const entries=Array.from({length:count},(_,i)=>({agent:{id:String(i),title:'任务',cwd:'/repo',provider:'codex',status:'idle',updatedAt:o.updatedAt,lastUserMessageAt:o.lastUserMessageAt}}));
 return {agents:{list:async()=>({entries,pageInfo:{hasMore:false}}),ref:()=>({timeline:{refetch:async()=>({entries:[]})}})}} as unknown as PluginHandlerContext['paseo'];
}
const hydrated=(value:Observation):Task=>({...value,bucket:'review',reason:'核查',summary:'结果',reply:'仅供详情',annotation:emptyAnnotation(),version:0,revision:'r'});
const settle=()=>new Promise<void>(resolve=>setImmediate(resolve));
test('60 条远端会话快速返回，只发布首条进度和完整结果，完成后不补发',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const progress:Board[]=[];
 const board=await new RemoteReader(async value=>hydrated(value)).board(pageOf(60),{id:'a',label:'A'},()=>false,b=>progress.push(b));
 t.mock.timers.tick(1000);
 assert.deepEqual(progress.map(p=>p.tasks.length),[1]);
 assert.equal(progress[0].truncated,true);
 assert.equal(board.truncated,false);
 assert.equal(board.tasks.length,60);
 assert.equal(new Set(board.tasks.map(item=>item.id)).size,60);
 assert.ok([...progress[0].tasks,...board.tasks].every(item=>item.reply===''&&!item.decisionContext));
});
test('远端进度按主机合并，慢任务等待期间仍显示最新进度，取消后不更新',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 let finish!:()=>void,cancel=false;
 const wait=new Promise<void>(resolve=>finish=resolve);
 const reader=new RemoteReader(async value=>{if(value.id==='3')await wait;return hydrated(value);});
 const progress:Board[]=[];
 const read=(id:string)=>reader.board(pageOf(4),{id,label:id},()=>id==='a'&&cancel,b=>progress.push(b));
 const a=read('a'),b=read('b');
 await settle();
 assert.deepEqual(progress.map(p=>p.tasks.length),[1,1]);
 cancel=true;
 t.mock.timers.tick(100);
 assert.deepEqual(progress.map(p=>p.tasks.length),[1,1,3]);
 assert.ok(progress[2].tasks.every(item=>item.hostId==='b'));
 finish();
 await assert.rejects(a,/取消/);
 assert.equal((await b).tasks.length,4);
 t.mock.timers.tick(500);
 assert.equal(progress.length,3);
});
test('最后一条读取失败时先交付其余三条，保留原始错误，取消后不补发',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 for(const scenario of ['failed','cancelled','callback-error']){
  let cancel=false;
  const failure=Error('最后一条失败');
  const reader=new RemoteReader(async value=>{
   if(value.id==='3'){await settle();cancel=scenario==='cancelled';throw failure;}
   return hydrated(value);
  });
  const progress:Board[]=[];
  await assert.rejects(reader.board(pageOf(4),{id:'a',label:'A'},()=>cancel,b=>{
   progress.push(b);
   if(scenario==='callback-error'&&progress.length===2)throw Error('更新失败');
  }),error=>error===failure);
  assert.deepEqual(progress.map(p=>p.tasks.length),cancel?[1]:[1,3]);
  if(!cancel){
   assert.equal(progress[1].truncated,true);
   assert.match(progress[1].warning,/中断：3\/4/);
  }
  t.mock.timers.tick(500);
  assert.equal(progress.length,cancel?1:2);
 }
});
test('进度回调自身抛错时不重复发布',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const reader=new RemoteReader(async value=>hydrated(value));
 let calls=0;
 await assert.rejects(reader.board(pageOf(4),{id:'a',label:'A'},()=>false,()=>{
  calls++;throw Error('更新失败');
 }),/更新失败/);
 t.mock.timers.tick(500);
 assert.equal(calls,1);
});
test('远端读取失败时补发已成功的进度一次，迟到结果不再发布',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 let finish!:()=>void;
 const wait=new Promise<void>(resolve=>finish=resolve);
 const reader=new RemoteReader(async value=>{
  if(value.id==='2'){await settle();throw Error('主机读取失败');}
  if(value.id==='3')await wait;
  return hydrated(value);
 });
 const progress:number[]=[];
 await assert.rejects(reader.board(pageOf(4),{id:'a',label:'A'},()=>false,b=>progress.push(b.tasks.length)),/主机读取失败/);
 assert.deepEqual(progress,[1,2]);
 finish();
 await settle();
 t.mock.timers.tick(500);
 assert.deepEqual(progress,[1,2]);
});
