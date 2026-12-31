import {HomeActive} from './home-links';
import {useAcceptance} from './use-acceptance';
import {DailyView} from './daily';
import {ProdView} from './prod';
import {InboxView} from './inbox';
import {replyReceiptReadRpc,replyReceiptClaimRpc,replyReceiptSentRpc} from '../shared/rpc';
import {createReplyApi} from './reply-api';
import {createLaunchApi} from './launch';
import {project} from '../shared/prod';
import {sessionCache} from './session-cache';
import {PageMemoryContext} from './page-memory';
import {memo,useEffect,useMemo,useRef,useState,type ReactNode} from 'react';
import {AppState,View} from 'react-native';
import {cardsOn,useHandoffs,wrapupOn} from './handoff-bridge';
import {applyHandoffs} from '../shared/handoff-view';
import {useTokens} from './use-tokens';
import {getPaseoClient,useHosts,openExternalUrl,useRpc,useSubscription,type PluginScreenProps} from '@getpaseo/plugin/client';
import {boardRpc,detailRpc,changesRpc,remoteReadRpc,handoffReadRpc,wrapupRpc} from '../shared/rpc';
import type {Board,Task} from '../shared/model';
import {mergeBoards,taskKey,type HostView} from '../shared/fleet';
import {BoardView,type BoardProps} from './board';
import {PaneTabs} from './screen-tabs';
import {usePalette} from './theme';
import {refreshQueue} from './refresh-queue';
import {RemoteReader,bounded} from './remote-reader';
import type {Dispatch,SetStateAction,MutableRefObject} from 'react';
/** 没连上的主机按连接状态显示，不算正在核对缓存。 */
const away=(status:string)=>status==='connecting'||status==='error'?status:'offline';
/** 隐藏期间不重画；从显示变为隐藏的那一次仍要渲染，页面才知道该停止读数据。 */
const Frozen=memo(({children}:{on:boolean;children:ReactNode})=><>{children}</>,(prev,next)=>!prev.on&&!next.on);
/** 第一次打开才挂载，之后切走只是隐藏：搜索、筛选、选中项和滚动位置回来时都还在。 */
function Kept({on,children}:{on:boolean;children:ReactNode}){
 const opened=useRef(on);if(on)opened.current=true;
 return opened.current?<View style={{flex:1,display:on?'flex':'none'}}><Frozen on={on}>{children}</Frozen></View>:null;
}
function TaskScreen(props:PluginScreenProps & {onHome:(home:boolean)=>void;onPane:(pane:number)=>void;unified:boolean;prod:boolean;daily:boolean;focus?:BoardProps['focus'];onInbox:(task?:Task)=>void}){
 const get=useRpc(boardRpc),detail=useRpc(detailRpc),hydrate=useRpc(remoteReadRpc),readHandoffs=useRpc(handoffReadRpc),wrapupLocal=useRpc(wrapupRpc);
 const receiptRead=useRpc(replyReceiptReadRpc),receiptClaim=useRpc(replyReceiptClaimRpc),receiptSent=useRpc(replyReceiptSentRpc);
 const listed=useHosts();
 const signature=JSON.stringify([...new Map([{serverId:props.host.id,label:props.host.label,status:'online'},...listed].map(h=>[h.serverId,h])).values()].sort((a,b)=>a.serverId.localeCompare(b.serverId)));
 const hosts=useMemo(()=>JSON.parse(signature) as Array<{serverId:string;label:string;status:string}>,[signature]);
 const hostsRef=useRef(hosts);hostsRef.current=hosts;
 const cache=useMemo(()=>sessionCache(props.host.id),[props.host.id]);
 const [boards,setBoards]=useState<Record<string,Board>>(()=>cache.read(hosts.map(h=>h.serverId))),[views,setViews]=useState<Record<string,HostView>>(()=>Object.fromEntries(hosts.filter(h=>boards[h.serverId]).map(({serverId:id,label,status})=>[id,{id,label,status:status==='online'?'cached':away(status),sync:'polling',error:'显示上次缓存，正在后台核对最新状态',updatedAt:boards[id].fetchedAt}]))),[error,setError]=useState('');
 useEffect(()=>{cache.write(boards);},[cache,boards]);
 const [foreground,setForeground]=useState(AppState.currentState!=='background'&&AppState.currentState!=='inactive'),[retry,setRetry]=useState(0);
 const requests=useRef(new Map<string,()=>void>()),generations=useRef(new Map<string,number>());
 const reader=useMemo(()=>new RemoteReader(hydrate,cache.observations,cardsOn),[hydrate,cache]);
 const subscription=useSubscription(changesRpc,{enabled:foreground,retry,host:props.host.id},()=>requests.current.forEach(request=>request()));
 const live=subscription.status==='live';
 useEffect(()=>{const sub=AppState.addEventListener('change',state=>setForeground(state==='active'));return()=>sub.remove();},[]);

 useEffect(()=>{if(!foreground||!['closed','error'].includes(subscription.status))return;const timer=setTimeout(()=>setRetry(n=>n+1),3000);return()=>clearTimeout(timer);},[foreground,subscription.status,retry]);
 const activeViews=hosts.map(host=>views[host.serverId]??{id:host.serverId,label:host.label,status:'loading' as const,sync:'polling' as const,error:'',updatedAt:''});
 const merged=mergeBoards(activeViews,boards);
 const handoffs=useHandoffs(merged,{id:props.host.id,read:agentIds=>readHandoffs({agentIds})},cache);
 const cardsRef=useRef(handoffs.cards);cardsRef.current=handoffs.cards;
 const withCard=(task:Task)=>applyHandoffs([task],cardsRef.current)[0];
 const board={...merged,tasks:applyHandoffs(merged.tasks,handoffs.cards)};
 /** 上次的缓存正在重新核对，暂时仍按上次的状态显示。 */
 const checking=(t:Task)=>activeViews.some(h=>h.id===t.hostId&&h.status==='cached');
 useAcceptance(cache.dispatches,board.tasks,foreground&&(props.prod||props.unified));
 function requireHost(id:string){const host=hostsRef.current.find(h=>h.serverId===id);if(!host||host.status!=='online')throw new Error('来源主机已离线，恢复连接后再操作');return host;}
 const replyApi=createReplyApi(id=>{requireHost(id);return getPaseoClient(id);},async task=>{const hostId=task.hostId??props.host.id,host=requireHost(hostId);const next=hostId===props.host.id?await detail({id:task.id}):await reader.detail(getPaseoClient(hostId),{id:hostId,label:host.label},task.id);return withCard({...next,hostId,hostLabel:host.label,stale:false});},()=>requests.current.forEach(request=>request()),{read:receiptRead,claim:(identity,text)=>receiptClaim({...identity,text}),sent:async(identity,messageId)=>{await receiptSent({...identity,messageId});}});
 /** 新建工作区和会话。当前设备排在最前，离线设备不列。 */
 const launchApi=useMemo(()=>createLaunchApi(project,()=>hostsRef.current.filter(h=>h.status==='online').sort((a,b)=>Number(b.serverId===props.host.id)-Number(a.serverId===props.host.id)).map(h=>({id:h.serverId,label:h.label})),id=>{requireHost(id);return getPaseoClient(id);},()=>requests.current.forEach(request=>request())),[props.host.id]);
 // Token flow and usage for the command center; polling starts when it mounts and stops when it is hidden or unmounts.
 const liveTokens=useMemo<BoardProps['liveTokens']>(()=>{const local={id:props.host.id,label:props.host.label},kept=cache.tokens;return function useLiveTokens(range,minutes,visible){return useTokens(local,range,minutes,visible,{kept}).devices;};},[props.host.id,props.host.label]);
 const palette=usePalette(props.theme);
 const syncState=!foreground?'paused':activeViews.some(h=>h.status==='error'||h.status==='offline')?'fallback':activeViews.some(h=>h.status==='loading'||h.status==='connecting')?'connecting':activeViews.every(h=>h.sync==='live')?'live':'fallback';
 return <PageMemoryContext.Provider value={cache.pages}>{hosts.map(host=><HostSync key={host.serverId} host={host} cached={!!boards[host.serverId]} local={host.serverId===props.host.id} live={host.serverId===props.host.id&&live} foreground={foreground} get={get} reader={reader} requests={requests} generations={generations} setBoards={setBoards} setViews={setViews}/>)}<Kept on={props.daily}><DailyView p={palette} visible={foreground&&props.daily} online={id=>hosts.some(h=>h.serverId===id&&h.status==='online')} open={({agentId,serverId})=>{if(!props.navigation)throw Error('当前客户端不支持会话跳转');return props.navigation.openAgent({agentId,serverId});}}/></Kept><Kept on={props.prod}><ProdView dispatches={cache.dispatches} p={palette} tasks={board.tasks} checking={checking} reply={replyApi} launch={launchApi} openMade={m=>m.agentId?props.navigation?.openAgent({agentId:m.agentId,serverId:m.hostId}):props.navigation?.openWorkspace({workspaceId:m.workspaceId,serverId:m.hostId})} visible={foreground&&props.prod} host={props.host.label} open={t=>props.navigation?.openAgent({agentId:t.id,serverId:t.hostId??props.host.id})}/></Kept><Kept on={props.unified}><InboxView launch={launchApi} dispatches={cache.dispatches} openMade={m=>m.agentId?props.navigation?.openAgent({agentId:m.agentId,serverId:m.hostId}):props.navigation?.openWorkspace({workspaceId:m.workspaceId,serverId:m.hostId})} inbox={props.onInbox} p={palette} tasks={board.tasks} checking={checking} reply={replyApi} visible={foreground&&props.unified} host={props.host.label} open={t=>props.navigation?.openAgent({agentId:t.id,serverId:t.hostId??props.host.id})}/></Kept><View style={{flex:1,display:props.unified||props.prod||props.daily?'none':'flex'}}><HomeActive.Provider value={foreground&&!props.unified&&!props.prod&&!props.daily}><BoardView onHome={props.onHome} onPane={props.onPane} ui={cache.ui} liveTokens={liveTokens} replyApi={replyApi} localHost={props.host.id} focus={props.focus} board={board} loading={activeViews.some(h=>h.status==='loading')} error={error} palette={palette} syncState={syncState}
  refresh={()=>requests.current.forEach(request=>request())}
  detail={async(id,hostId=props.host.id)=>{const host=requireHost(hostId);const task=hostId===props.host.id?await detail({id}):await reader.detail(getPaseoClient(hostId),{id:hostId,label:host.label},id);return withCard({...task,hostId,hostLabel:host.label,stale:false});}}
  missingCards={handoffs.missing}
  release={async(list:Task[])=>{
   // 收尾归档: the owning host sends the wrap-up message and archives after the turn if nothing is left for the user.
   const failed:string[]=[];
   for(const task of list){const hostId=task.hostId??props.host.id;try{requireHost(hostId);const wrapup=hostId===props.host.id?(agentId:string)=>wrapupLocal({agentId}):wrapupOn(hostId);if(!wrapup)throw Error(`${task.hostLabel??hostId} 没装新版插件`);await wrapup(task.id);}catch(e){failed.push(`${task.title}：${e instanceof Error?e.message:String(e)}`);}}
   requests.current.forEach(request=>request());
   if(failed.length)throw Error(failed.join('；'));
  }}
  openAgent={(id,hostId=props.host.id)=>{try{requireHost(hostId);props.navigation?.openAgent({agentId:id,serverId:hostId});}catch(e){setError(e instanceof Error?e.message:String(e));}}}
  openLink={url=>void openExternalUrl(url).catch(e=>setError(String(e)))}/></HomeActive.Provider></View></PageMemoryContext.Provider>;
}

export function Screen(props:PluginScreenProps){
 return <HostScreen key={props.host.id} {...props}/>;
}
function HostScreen(props:PluginScreenProps){
 const ui=useMemo(()=>sessionCache(props.host.id).ui,[props.host.id]);
 // 侧栏的「查看用量」带参数打开：直接到指挥舱。每次点击的时间不同，已经打开时也会切过去。
 const asked=props.params?.view==='tokens'?Number(props.params.at)||1:0,[pane,setPane]=useState(()=>asked?0:ui.pane),[focus,setFocus]=useState<BoardProps['focus']>(asked?{tab:'home',at:asked,usage:true}:undefined);
 useEffect(()=>{ui.pane=pane;},[ui,pane]);
 useEffect(()=>{if(asked){setFocus({tab:'home',at:asked,usage:true});setPane(0);}},[asked]);
 const p=usePalette(props.theme);
 const [home,setHome]=useState(()=>!!asked||!ui.tab||ui.tab==='home');
 // 工作台的前两个入口共用同一份会话数据和详情。
 const navigate=(index:number)=>{
   if(index<2){
     if(home!==(index===0))setFocus({tab:index===0?'home':'needs',at:Date.now()});
     setPane(0);
   }else setPane(index-1);
 };
 return <View style={{flex:1,backgroundColor:p.bg}}><PaneTabs value={pane?pane+1:home?0:1} onChange={navigate} p={p}/><TaskScreen onHome={setHome} onPane={navigate} unified={pane===1} prod={pane===2} daily={pane===3} focus={focus} onInbox={task=>{setFocus({key:task&&taskKey(task),at:Date.now()});setPane(0);}} key={props.host.id} {...props}/></View>;
}

type Host={serverId:string;label:string;status:string};
function HostSync({host,cached,local,live,foreground,get,reader,requests,generations,setBoards,setViews}:{host:Host;cached:boolean;local:boolean;live:boolean;foreground:boolean;get:(input:{})=>Promise<Board>;reader:RemoteReader;requests:MutableRefObject<Map<string,()=>void>>;generations:MutableRefObject<Map<string,number>>;setBoards:Dispatch<SetStateAction<Record<string,Board>>>;setViews:Dispatch<SetStateAction<Record<string,HostView>>>}){
 const hasBoard=useRef(cached);hasBoard.current=cached;
 useEffect(()=>{
  if(!foreground){setViews(previous=>previous[host.serverId]?{...previous,[host.serverId]:{...previous[host.serverId],sync:'paused'}}:previous);return;}
  let disposed=false;const cleanup:Array<()=>void>=[];
   const id=host.serverId,connected=host.status==='online';
   setViews(prev=>({...prev,[id]:{id,label:host.label,status:connected?(prev[id]?.status==='online'?'online':hasBoard.current?'cached':'loading'):away(host.status),sync:local&&live?'live':'polling',error:connected?(hasBoard.current?'显示上次缓存，正在后台核对最新状态':''):host.status==='connecting'?'Paseo 正在连接此主机；工作台等待连接建立':'Paseo 尚未连接此主机；请先在主机列表检查连接',updatedAt:prev[id]?.updatedAt??''}}));
   if(!connected)return;
   let source:ReturnType<typeof getPaseoClient>|undefined;
   let owned:Awaited<ReturnType<ReturnType<typeof getPaseoClient>['agents']['list']>>['subscription'];
   let attaching=false,lastSuccess=0,settled=hasBoard.current;const observed=new Map<string,string>();
   const setSync=(sync:'live'|'polling')=>{if(!disposed)setViews(prev=>prev[id]?{...prev,[id]:{...prev[id],sync}}:prev);};
   const queue=refreshQueue(async()=>{
    const generation=generations.current.get(id)??0;
    try{
     if(!local&&!source)source=getPaseoClient(id);
     const publish=(board:Board)=>{if(disposed||generation!==(generations.current.get(id)??0))return;setBoards(prev=>({...prev,[id]:{...board,tasks:board.tasks.map(t=>({...t,hostId:id,hostLabel:host.label,stale:false}))}}));setViews(prev=>({...prev,[id]:{...prev[id],id,label:host.label,status:'online',error:'',updatedAt:board.fetchedAt}}));};
     const board=local?await bounded(get({}),45000):await reader.board(source!,{id,label:host.label},()=>disposed,settled?undefined:publish);
     if(disposed||generation!==(generations.current.get(id)??0))return;publish(board);lastSuccess=Date.now();settled=true;
    }catch(e){lastSuccess=0;if(!disposed)setViews(prev=>({...prev,[id]:{...prev[id],status:'error',error:e instanceof Error?e.message:String(e)}}));}
   },350);
   requests.current.set(id,queue.request);queue.request();cleanup.push(()=>{queue.dispose();requests.current.delete(id);});
   // Remote directory events work without installing this plugin on the remote host.
   async function attach(){
    if(local||owned||attaching||disposed)return;attaching=true;
    try{
     source??=getPaseoClient(id);
     const result=await source.agents.list({filter:{includeArchived:false},sort:[{key:'updated_at',direction:'desc'}],page:{limit:60},subscribe:{},timeout:10000});
     if(disposed){await result.subscription.release();return;}
     owned=result.subscription;
     owned.subscribe({snapshot:()=>queue.request(),update:message=>{if(message.type==='agent_update'&&message.payload.kind==='upsert'){const a=message.payload.agent;const fingerprint=JSON.stringify([a.status,a.title,a.lastUserMessageAt,a.attentionTimestamp,a.attentionReason,a.pendingPermissions,a.backgroundWork,a.archivedAt,a.lastError]);if(observed.get(a.id)===fingerprint)return;observed.set(a.id,fingerprint);if(observed.size>300)observed.delete(observed.keys().next().value!);}queue.request();},error:()=>{setSync('polling');const old=owned;owned=undefined;void old?.release().catch(()=>{});}});
     setSync('live');queue.request();
    }catch{setSync('polling');}finally{attaching=false;}
   }
   void attach();
   const timer=setInterval(()=>{if(local||!owned||Date.now()-lastSuccess>=30000)queue.request();void attach();},local&&live?30000:5000);
   cleanup.push(()=>{clearInterval(timer);void owned?.release().catch(()=>{});});
  return()=>{disposed=true;cleanup.forEach(fn=>fn());};
 },[host.serverId,host.label,host.status,foreground,local,get,reader,live]);
 return null;
}
