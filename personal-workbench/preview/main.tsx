import React,{useEffect,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {BoardView} from '../client/board';
import {previewPalette as palette} from './themes';
import type {Board} from '../shared/model';
import {FleetPreview} from './fleet';
import {FooterPreview} from './footer';
import {fixture,busyFixture,autoFixture,demoContext,demoCards} from './fixtures';
import {applyHandoffs} from '../shared/handoff-view';
import {tokenLive,tokenSnapshot} from './token-fixtures';
import type {TokenRange} from '../shared/tokens';
import type {DeviceTokens} from '../client/use-tokens';
// Demo live flow: two devices answer, Danny is not connected. Re-read every 5 s like the real poller.
function usePreviewTokens(range:TokenRange,minutes:30|60):DeviceTokens[]{
 const [tick,setTick]=useState(0);useEffect(()=>{const t=setInterval(()=>setTick(n=>n+1),5000);return()=>clearInterval(t);},[]);
 void tick;return [{id:'host-a',label:'MacBook-Pro-24.local',status:'ready',live:tokenLive('local',minutes),snapshot:tokenSnapshot('local',range)},{id:'host-b',label:'Ouraca的Mac Mini',status:'ready',live:tokenLive('remote-a',minutes),snapshot:tokenSnapshot('remote-a',range)},{id:'host-c',label:'Danny',status:'missing',error:'此设备未接入 Token 采集器'}];
}
function App(){
 const [board,setBoard]=useState<Board>(()=>{if(location.search.includes('auto'))return autoFixture();if(location.search.includes('busy'))return busyFixture();try{return JSON.parse(localStorage.getItem('workbench-context-preview')||'null')||fixture();}catch{return fixture();}});
 useEffect(()=>{const update=(event:Event)=>{const {id,patch}=(event as CustomEvent).detail;setBoard(b=>({...b,tasks:b.tasks.map(t=>t.id===id?{...t,...patch,...(patch.reply!==undefined?{decisionContext:demoContext(Number(id.split('-')[1]),patch.reply)}:patch.revision?{decisionContext:undefined}:{})}:t),fetchedAt:new Date().toISOString()}));};window.addEventListener('workbench:demo-update',update);return()=>window.removeEventListener('workbench:demo-update',update);},[]);
 const cards=demoCards(id=>board.tasks.find(t=>t.id===id)?.updatedAt??new Date().toISOString());
 const withCards=!location.search.includes('cards')?board:{...board,tasks:applyHandoffs(board.tasks,Object.fromEntries(Object.entries(cards).map(([id,c])=>[JSON.stringify(['',id]),c])))};
 return <BoardView initialTab={new URLSearchParams(location.search).has('home')?'home':new URLSearchParams(location.search).has('queue')?'needs':'all'} liveTokens={usePreviewTokens} replyApi={{prepare:async task=>({task:structuredClone(board.tasks.find(t=>t.id===task.id)!),anchor:board.tasks.find(t=>t.id===task.id)!.revision}),send:async(prepared,text)=>{if(board.tasks.find(t=>t.id===prepared.task.id)!.revision!==prepared.anchor)throw Error('会话已有更新，请查看最新内容');(window as any).__replySends=((window as any).__replySends??[]).concat({id:prepared.task.id,text});return new URLSearchParams(location.search).has('uncertain')?'uncertain':'sent';},check:async()=> 'sent'}} board={withCards} palette={palette} loading={false} error="" preview syncState="live" detail={async id=>structuredClone(withCards.tasks.find(t=>t.id===id)!)} refresh={()=>setBoard(b=>({...b,fetchedAt:new Date().toISOString()}))} release={async list=>{(window as any).__wrapups=((window as any).__wrapups??[]).concat(list.map(t=>t.id));if((window as any).__keepWrapped)return;const ids=new Set(list.map(t=>t.id));setTimeout(()=>setBoard(b=>({...b,tasks:b.tasks.filter(t=>!ids.has(t.id))})),300);}} openAgent={id=>alert(`演示：打开原会话 ${id}`)} openLink={url=>window.open(url,'_blank','noopener,noreferrer')}/>;
}
const query=new URLSearchParams(location.search);
createRoot(document.getElementById('root')!).render(query.has('footer')?<FooterPreview/>:query.has('fleet')?<FleetPreview/>:<App/>);
