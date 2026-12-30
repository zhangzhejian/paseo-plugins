import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fixture} from '../preview/fixtures';
import {everything,scopeTasks,sortTasks} from '../shared/views';
import type {Task} from '../shared/model';
import type {HandoffEntry} from '../shared/handoff';
test('项目、标签、设备和搜索同时生效，默认条件不排除任何会话',()=>{
 const tasks=fixture().tasks.map((t,i)=>({...t,hostId:i%2?'mini':'local'}));
 assert.equal(scopeTasks(tasks,everything).length,tasks.length);
 assert.deepEqual(scopeTasks(tasks,{...everything,project:'/Projects/course',label:'课程',query:'测试'}).map(t=>t.id),['demo-1']);
 assert.ok(scopeTasks(tasks,{...everything,host:'mini'}).every(t=>t.hostId==='mini'));
 assert.equal(scopeTasks(tasks,{...everything,query:'没有这个词'}).length,0);
});
test('交接卡里要用户做的事也能搜到',()=>{
 const card={status:'act',headline:'密钥已泄露',decisions:[],actions:[{step:'在控制台删除旧密钥',whyYou:'需要登录'}],notDone:[]} as unknown as HandoffEntry['card'];
 const task={...fixture().tasks[0],handoff:{card} as HandoffEntry} as Task;
 assert.equal(scopeTasks([task],{...everything,query:'删除旧密钥'}).length,1);
});
test('最近更新、最久没动和按项目排序；没有核实的旧数据排在同组最后',()=>{
 const base=fixture().tasks[0],at=(id:string,updatedAt:string,project:string,stale=false):Task=>({...base,id,updatedAt,project,stale});
 const list=[at('a','2026-01-01T00:00:00Z','/p/b'),at('b','2026-01-03T00:00:00Z','/p/a'),at('c','2026-01-02T00:00:00Z','/p/b'),at('d','2026-01-04T00:00:00Z','/p/a',true)];
 const ids=(sort:'recent'|'oldest'|'project')=>sortTasks(list,sort).map(t=>t.id).join('');
 assert.equal(ids('recent'),'bcad');assert.equal(ids('oldest'),'acbd');assert.equal(ids('project'),'bdca');
 // 正在重新核对的缓存先留在原来的位置，核对完不用再换序。
 assert.equal(sortTasks(list,'recent',t=>t.id==='d').map(t=>t.id).join(''),'dbca');
});
test('工作区元数据读取失败显式标记；缓存合并并发读取，不使用随机 worktree 作为项目',async()=>{
 const {WorkspaceReader}=await import('../shared/workspace');let calls=0;
 const api={workspaces:{ref:()=>({refresh:async()=>{calls++;return {projectRootPath:'/repo/course',workspaceDirectory:'/worktrees/random',labels:['课程']};}})}};
 const reader=new WorkspaceReader();const result=await Promise.all([reader.read(api as never,'ws'),reader.read(api as never,'ws')]);assert.equal(calls,1);assert.equal(result[0].project,'/repo/course');assert.deepEqual(result[0].workspaceLabels,['课程']);
 const missing=await new WorkspaceReader().read({workspaces:{ref:()=>({refresh:async()=>null})}} as never,'gone');assert.equal(missing.workspaceMetadataMissing,true);
});
