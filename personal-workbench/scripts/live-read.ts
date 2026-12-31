import {createPaseoClient} from '@getpaseo/client';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Service} from '../server/service';
import {Store} from '../server/store';
import {HandoffStore} from '../server/handoff-store';
import {applyHandoffs,kindOf,kinds} from '../shared/handoff-view';
import {homedir} from 'node:os';
const dir=await mkdtemp(join(tmpdir(),'workbench-live-'));
const client=createPaseoClient({url:'ws://127.0.0.1:6767/ws',reconnect:{enabled:false},connectTimeoutMs:10000});
// 只读真实交接卡，核对「在等你」里会出现什么。
const cards=new HandoffStore(join(homedir(),'.paseo/plugin-data/personal-workbench/handoffs.json'));
try{await client.connect();const service=new Service(new Store(join(dir,'reviews.json')),ids=>cards.read(ids));const start=Date.now();const board=await service.board(client);const detail=board.tasks.find(t=>t.status==='idle');const selected=detail?await service.detail(client,detail.id):null;const entries=await cards.read(board.tasks.map(t=>t.id)),shown=applyHandoffs(board.tasks,Object.fromEntries(board.tasks.map(t=>[JSON.stringify(['',t.id]),entries[t.id]?.[0]]))),kindCounts=Object.fromEntries(kinds.map(k=>[k,shown.filter(t=>kindOf(t)===k).length]));
if(process.env.WORKBENCH_LIVE_LIST)for(const t of shown)if(kindOf(t)==='needs')console.log(t.auto??'人工',t.updatedAt.slice(0,10),t.bucket,t.summary);
const report={kinds:kindCounts,automations:[...new Set(board.tasks.map(t=>t.auto).filter(Boolean))],checkedAt:new Date().toISOString(),mode:'read-only',count:board.tasks.length,truncated:board.truncated,elapsedMs:Date.now()-start,replyReadFailures:board.tasks.filter(t=>t.warning.includes('失败')).length,buckets:board.tasks.reduce((a,t)=>(a[t.bucket]=(a[t.bucket]||0)+1,a),{} as Record<string,number>),detailRead:!!selected,detailHasSource:!!selected?.source,workspaceLinked:board.tasks.filter(t=>t.workspaceId).length,workspaceMetadataMissing:board.tasks.filter(t=>t.workspaceMetadataMissing).length,withLabels:board.tasks.filter(t=>t.workspaceLabels?.length).length,payloadBytes:Buffer.byteLength(JSON.stringify(board))};await writeFile(process.env.WORKBENCH_LIVE_REPORT||'artifacts/live-read.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));}finally{await client.close();await rm(dir,{recursive:true,force:true});}
