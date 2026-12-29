import {test} from 'node:test';
import assert from 'node:assert/strict';
import {dayOf,gapsOf,usageOf} from '../client/token-view';
import {total} from '../shared/tokens';
import type {DeviceTokens} from '../client/use-tokens';
import {tokenLive,tokenSnapshot} from '../preview/token-fixtures';

const device=(id:string,label:string,change:Partial<DeviceTokens>={}):DeviceTokens=>({id,label,status:'ready',live:tokenLive(id,30),snapshot:tokenSnapshot(id,'30d'),...change});
const local=device('local','本机'),remote=device('remote-a','开发服务器');

test('切换范围：新数据没到之前，仍是旧范围的数字和标注',()=>{
 const before=usageOf([local,remote],'90d');
 assert.equal(before.range,'30d');assert.equal(before.days,30);assert.equal(total(before.totals),9000000);
 // 一台先到：只算到了的那台，并说明另一台还在读。
 const half=[{...local,snapshot:tokenSnapshot('local','90d')},remote],partial=usageOf(half,'90d');
 assert.equal(partial.range,'90d');assert.equal(total(partial.totals),9000000);assert.equal(partial.daily.length,90);
 assert.deepEqual(gapsOf(half,'90d'),['开发服务器：用量读取中']);
});
test('离线设备保留历史用量，不进流速，会话不能点开，并写明停在什么时候',()=>{
 const at='2026-12-29T04:05:00.000Z',off={...remote,status:'offline' as const,snapshot:{...remote.snapshot!,generatedAt:at}},usage=usageOf([local,off],'30d');
 assert.equal(total(usage.totals),9000000);
 assert.deepEqual(usage.ranks.sessions.filter(r=>!r.open).map(r=>r.label).includes('远程高用量任务'),true);
 assert.deepEqual(gapsOf([local,off],'30d'),[`开发服务器：离线，用量停在 ${new Date(at).toLocaleTimeString('zh-CN',{hour12:false,hour:'2-digit',minute:'2-digit'})}`]);
 // 离线期间换了范围：旧范围的数字不能混进来。
 assert.equal(total(usageOf([{...local,snapshot:tokenSnapshot('local','7d')},off],'7d').totals),700000);
 assert.deepEqual(gapsOf([{...local,snapshot:tokenSnapshot('local','7d')},off],'7d'),['开发服务器：离线，没有计入']);
});
test('今日：在线设备用实时值，离线设备只取账本里当天的那一格',()=>{
 const today=dayOf(Date.now()),off={...remote,status:'offline' as const};
 assert.equal(usageOf([local,remote],'30d').today,300000);
 assert.equal(usageOf([{...local,live:{...local.live!,today:{total:5,output:1,calls:1}}},off],'30d',today).today,200005);
 // 离线设备的账本停在昨天：不能把昨天的数算成今天。
 assert.equal(usageOf([local,off],'30d','2099-01-01').today,100000);
 assert.equal(usageOf([{id:'x',label:'新设备',status:'loading'}],'30d').today,null,'还没有数据时不能写成 0');
});
test('排行：不同设备上编号相同的会话不合并；设备按用量排',()=>{
 const {ranks}=usageOf([local,remote],'30d');
 assert.deepEqual(ranks.sessions.slice(0,2).map(r=>[r.label,r.open?.hostId,r.device?.label]),[['远程高用量任务','remote-a','开发服务器'],['本机高用量任务','local','本机']]);
 assert.equal(new Set(ranks.sessions.map(r=>r.key)).size,ranks.sessions.length);
 assert.deepEqual(ranks.devices.map(r=>r.label),['开发服务器','本机']);
 assert.equal(ranks.sessions.length,18);
});
test('排行：采集端没给名称的行补上名称；“其他”是汇总，不参加排名',()=>{
 const {projects}=usageOf([local,remote],'30d').ranks,labels=projects.map(r=>r.label);
 assert.deepEqual(labels.slice(-3),['实验仓库','临时目录','其他']);assert.ok(projects.at(-1)!.value>projects.at(-2)!.value,'“其他”按大小会排在前面');
 const blank={...local.snapshot!,models:[{...local.snapshot!.models[0],key:'unknown',label:''}],projects:[{...local.snapshot!.projects[0],key:'/',label:''}]},odd=usageOf([{...local,snapshot:blank}],'30d').ranks;
 assert.deepEqual([odd.models[0].label,odd.projects[0].label],['未知','/']);
});
test('没有算全的原因逐台说明；一切正常时不写',()=>{
 assert.deepEqual(gapsOf([local,remote],'30d'),[]);
 const partial={...local,snapshot:{...local.snapshot!,coverage:{backfill:{done:false,files:688,filesDone:120},roots:[{source:'hermes',files:1,error:'ERR'},{source:'hermes',files:1,error:'ERR'}]}}};
 assert.deepEqual(gapsOf([partial],'30d'),['正在导入历史日志 120/688，Hermes 日志读取失败'],'只有一台设备时不写设备名');
 assert.deepEqual(gapsOf([local,{id:'c',label:'测试服务器',status:'missing'}],'30d'),['测试服务器：未接入，没有计入']);
 assert.deepEqual(gapsOf([local,{id:'c',label:'测试服务器',status:'error',snapshotError:'x'}],'30d'),['测试服务器：读取失败，没有计入']);
});
