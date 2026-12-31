import {PaneTabs} from './screen-tabs';
import type {ReturnState} from './session-cache';
import type {ReplyApi} from './reply-api';
import {Detail} from './detail';
import {buildQueue,kindLabels,kindOf,kinds,type Kind} from '../shared/handoff-view';
import {everything,projectOf,scopeTasks,sortTasks,type Scope} from '../shared/views';
import {useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {ScrollView,Text,View,useWindowDimensions,type TextInput} from 'react-native';
import {FusionHome,type TokenSource} from './overview';
import {hostLevel,hostWords,PageStatus} from './page-status';
import {MotionProvider} from './motion';
import {faces,ReleaseBar,SessionList,type SessionGroup} from './session-list';
import {revealActiveRow} from './task-row';
import {baseName} from './task-text';
import {type,web,type Palette} from './theme';
import {Button,Empty,FilterButton,Filters,Notice,SearchBox,Segmented,Sheet,Toolbar,useHotkeys,useOwnWidth,type Filter} from './ui';
import {taskKey} from '../shared/fleet';
import type {Board,Task} from '../shared/model';

/** 五类会话各一页，互不重叠；「全部」是它们的总和。 */
export type Tab=Kind|'all'|'home';
export type BoardProps={onHome?:(home:boolean)=>void;onPane?:(index:number)=>void;ui?:ReturnState;liveTokens?:TokenSource;replyApi?:ReplyApi;board:Board|null;loading:boolean;error:string;palette:Palette;refresh:()=>void;detail?:(id:string,hostId?:string)=>Promise<Task>;openAgent:(id:string,hostId?:string)=>void;openLink:(url:string)=>void;release?:(tasks:Task[])=>Promise<void>;missingCards?:string[];preview?:boolean;syncState?:'live'|'connecting'|'fallback'|'paused'|'error';
  /** 打开工作台的这台设备：它的会话在清单里不写设备名。 */
  localHost?:string;
  /** Explicit navigation takes precedence over the previous view. */
  initialTab?:Tab;
  /** 从别的页面跳来时要打开的会话，没写会话就打开 `tab`（默认「在等你」）；`at` 每次不同，同一个会话可以再次打开。 */
  focus?:{key?:string;tab?:Tab;at:number;usage?:boolean}};
const keys=[[['J','K'],'上一条、下一条'],[['O'],'打开会话'],[['/'],'搜索'],[['1–7'],'切换分页']] as const;

export function BoardView(props:BoardProps){return <MotionProvider enabled={props.syncState!=='paused'}><BoardContent {...props}/></MotionProvider>;}
function BoardContent(props:BoardProps){
  const {board,loading,error,palette:p,refresh,openAgent,openLink}=props;
  const detailRequest=useRef(0),currentDetail=useRef<Task|null>(null),root=useRef<View>(null),main=useRef<ScrollView>(null),search=useRef<TextInput>(null);
  const [detailError,setDetailError]=useState(''),[opening,setOpening]=useState(false);
  const [now,setNow]=useState(Date.now);useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),30000);return()=>clearInterval(timer);},[]);
  const {ui}=props;
  const settling=loading||!!board?.hosts?.some(h=>h.status==='cached');
  const [saved]=useState(()=>props.focus?undefined:ui&&{...ui});
  const pending=useRef(saved?.selection);
  const restoreY=useRef(saved?.y??0);
  // 从会话回来停在离开时的分页；没有记录时打开指挥舱。
  const [tab,setTab]=useState<Tab>(props.initialTab??props.focus?.tab??saved?.tab??'home'),[scope,setScope]=useState(saved?.scope??everything),[filtersOpen,setFiltersOpen]=useState(saved?.filtersOpen??false);
  useEffect(()=>{if(ui)Object.assign(ui,{tab,scope,filtersOpen});},[ui,tab,scope,filtersOpen]);
  const resetScroll=()=>{
    restoreY.current=0;
    if(ui)ui.y=0;
    main.current?.scrollTo({y:0,animated:false});
  };
  const viewport=useRef(0),content=useRef(0);
  function restoreScroll(){
    if(!restoreY.current||!viewport.current||!content.current)return;
    const y=Math.min(restoreY.current,Math.max(0,content.current-viewport.current));
    if(y===restoreY.current||!settling){
      restoreY.current=0;
      if(ui)ui.y=y;
      main.current?.scrollTo({y,animated:false});
    }
  }
  const [selected,setSelected]=useState<Task|null>(null),[sent,setSent]=useState<ReadonlyMap<string,string>>(()=>new Map());
  const patch=(change:Partial<Scope>)=>setScope(s=>({...s,...change}));
  // Paseo 自己的侧栏会占去一部分窗口，所以按面板的实际宽度决定列表和详情是否并排。
  const windowWidth=useWindowDimensions().width,[measured,onMeasure]=useOwnWidth(root),width=measured||windowWidth;
  const wide=width>=860,narrow=width<700,stacked=width<760,dashboard=tab==='home';
  const openRequest=useRef(0),wideRef=useRef(wide);wideRef.current=wide;
  const hosts=board?.hosts??[],multiHost=hosts.length>1,tasks=board?.tasks??[];
  // 重新打开时先用上次缓存：设备核对完之前按缓存里的状态归类，免得清单先空一下。
  const checking=(t:Task)=>hosts.some(h=>h.id===t.hostId&&h.status==='cached');
  const kind=(t:Task)=>kindOf(t,now,checking(t));
  // 收尾消息发出后到这一轮结束前算“已发”；会话有了新回复却还在，就按它自己的状态显示。
  const wrapping=(t:Task)=>sent.has(taskKey(t))&&(sent.get(taskKey(t))===t.revision||kind(t)==='running');
  useLayoutEffect(()=>props.onHome?.(dashboard),[dashboard,props.onHome]);
  const scoped=useMemo(()=>dashboard?tasks:scopeTasks(tasks,scope),[board,scope,dashboard]);
  const groupsOf=(key:Tab):SessionGroup[]=>{
    if(key==='home')return [];
    if(key==='needs')return buildQueue(scoped,now,checking).flatMap(g=>g.group==='release'||!g.tasks.length?[]:[{key:g.key,title:g.label,...faces[g.group],tasks:g.tasks}]);
    const list=sortTasks(key==='all'?scoped:scoped.filter(t=>kind(t)===key),scope.sort,checking);
    if(key==='auto')return [...new Set(list.map(t=>t.auto!))].map(name=>({key:name,title:name,tasks:list.filter(t=>t.auto===name)}));
    if(scope.sort!=='project')return list.length?[{key,tasks:list}]:[];
    return [...new Set(list.map(projectOf))].map(project=>({key:project,title:baseName(project),tasks:list.filter(t=>projectOf(t)===project)}));
  };
  const groups=useMemo(()=>groupsOf(tab),[tab,scoped,now]);
  // 「上一条 / 下一条」和 J / K 跟随屏幕上看到的顺序。
  const order=groups.flatMap(g=>g.tasks);
  // The latest open request wins; an automatic pick is dropped if the window has narrowed meanwhile.
  async function select(t:Task,auto=false){
    if(t.stale){setDetailError('数据尚未核实（缓存更新、离线或读取失败），同步成功后再打开详情');return;}
    pending.current=undefined;
    const selection={key:taskKey(t),hostId:t.hostId,auto};
    if(ui)ui.selection=selection;
    const request=++openRequest.current;
    autoSelected.current=auto;
    setOpening(true);
    setDetailError('');
    try{
      const next=props.detail?await props.detail(t.id,t.hostId):t;
      if(request!==openRequest.current||auto&&!wideRef.current)return;
      currentDetail.current=next;
      setSelected(next);
    }catch(e){
      if(request!==openRequest.current)return;
      // A later screen may have requested the very same task.
      if(ui?.selection===selection)ui.selection=undefined;
      setDetailError(String(e));
    }finally{
      if(request===openRequest.current)setOpening(false);
    }
  }
  const latestSelected=board?.tasks.find(t=>taskKey(t)=== (selected?taskKey(selected):null))??(selected?.hostId&&!hosts.some(h=>h.id===selected.hostId)?{...selected,stale:true}:undefined);
  useEffect(()=>{
    if(!selected||!latestSelected||latestSelected.stale||!props.detail)return;
    const observed=currentDetail.current??selected;
    if(observed.revision===latestSelected.revision&&observed.version===latestSelected.version&&observed.bucket===latestSelected.bucket&&observed.summary===latestSelected.summary&&observed.title===latestSelected.title&&observed.taskTitle===latestSelected.taskTitle)return;
    let active=true;const request=++detailRequest.current;
    void props.detail(selected.id,selected.hostId).then(next=>{if(active&&request===detailRequest.current){currentDetail.current=next;setSelected(next);}}).catch(e=>{if(active)setDetailError(String(e));});
    return()=>{active=false;};
  },[latestSelected?.revision,latestSelected?.version,latestSelected?.bucket,latestSelected?.summary,latestSelected?.title,latestSelected?.taskTitle,latestSelected?.stale,selected?.id,selected?.hostId,selected?.revision,selected?.version]);
  const index=selected?order.findIndex(t=>taskKey(t)===taskKey(selected)):-1;
  const nextTask=order.slice(index+1).find(t=>!t.stale),previousTask=index>0?order.slice(0,index).findLast(t=>!t.stale):undefined;
  // Wide screens always show a detail: open the first readable task once per list head, never retry a failed key.
  const tried=useRef(''),autoSelected=useRef(false);
  const head=order.find(t=>!t.stale);
  /** 放下当前详情，连同还没返回的读取。 */
  const drop=()=>{if(ui)ui.selection=undefined;pending.current=undefined;++openRequest.current;++detailRequest.current;autoSelected.current=false;tried.current='';setOpening(false);setSelected(null);};
  // Wait for the original device before allowing the wide layout to pick its first row.
  useEffect(()=>{
    if(selected||opening||dashboard)return;
    const previous=pending.current;
    if(previous){
      const status=hosts.find(h=>h.id===previous.hostId)?.status;
      if(status==='cached'||status==='loading'||status==='connecting')return;
      pending.current=undefined;
      if(ui)ui.selection=undefined;
      const task=order.find(t=>taskKey(t)===previous.key);
      if(task&&!task.stale&&(!previous.auto||wide)){
        tried.current=previous.key;
        void select(task,previous.auto);
        return;
      }
    }
    if(!wide||!head||tried.current===taskKey(head))return;
    tried.current=taskKey(head);
    void select(head,true);
  },[board,wide,tab,selected,opening,head&&taskKey(head)]);
  // 窄屏不应先闪出宽屏自动选中的任务，也不能让指挥舱背后的旧详情盖住下次跳转。
  useEffect(()=>{if(!wide&&(autoSelected.current||dashboard))drop();},[wide,tab]);
  const show=(next:Tab)=>{
    if(next===tab)return;
    // 换分页就从头看起：列表回到顶部，宽屏打开第一个会话；没发出的回复草稿另外存着，不会丢。
    setFiltersOpen(false);setTab(next);setDetailError('');drop();resetScroll();
  };
  /** 从指挥舱或别的页面打开一个会话：切到它所在的分页再打开；它的设备还在核对缓存时，核对完再打开。 */
  const reveal=(t:Task)=>{
    setScope(everything);setTab(kind(t));
    if(!checking(t)){void select(t);return;}
    drop();
    pending.current={key:taskKey(t),hostId:t.hostId,auto:false};
  };
  const wanted=props.focus,target=wanted?.key?tasks.find(t=>taskKey(t)===wanted.key):undefined,shown=useRef(0);
  useLayoutEffect(()=>{if(!wanted||wanted.key&&!target||shown.current===wanted.at)return;shown.current=wanted.at;resetScroll();setFiltersOpen(false);setScope(everything);if(target)reveal(target);else{setTab(wanted.tab??'needs');drop();}},[wanted?.at,!!target]);
  // 详情可能要等远程设备返回，所以等选中项真正变化后再把那一行滚进视野。
  const stepping=useRef(false),selectedKey=selected?taskKey(selected):null;
  useEffect(()=>{if(!stepping.current)return;stepping.current=false;revealActiveRow(root.current);},[selectedKey]);
  const covered=!!selected&&!wide&&!dashboard&&!autoSelected.current;
  const step=(task:Task|undefined)=>{if(!task)return;stepping.current=wide;void select(task);};
  const walking=!dashboard&&(wide||covered);

  const counts:Record<Kind,number>={needs:0,release:0,running:0,other:0,auto:0};
  for(const t of scoped)counts[kind(t)]++;
  const tabs=[{key:'home' as Tab,text:'指挥中心'},...kinds.map(key=>({key:key as Tab,text:kindLabels[key],count:counts[key]})),{key:'all' as Tab,text:'全部',count:scoped.length}];
  useHotkeys(root,{
    j:walking?()=>step(nextTask):undefined,k:walking?()=>step(previousTask):undefined,
    o:selected&&!dashboard&&!latestSelected?.stale&&(wide||covered)?()=>openAgent(selected.id,selected.hostId):undefined,
    '/':covered?undefined:()=>{if(dashboard){show('all');requestAnimationFrame(()=>search.current?.focus());}else search.current?.focus();},...Object.fromEntries(tabs.map((t,i)=>[i+1,()=>show(t.key)])),
    Escape:filtersOpen&&!covered?()=>setFiltersOpen(false):covered?drop:undefined,
  });

  const down=hosts.filter(h=>['offline','error','connecting'].includes(h.status));
  const uncounted=hosts.filter(h=>h.status==='offline'||h.status==='error').map(h=>h.label).join('、');
  useEffect(restoreScroll,[settling]);
  const status=<PageStatus p={p} narrow={narrow} docked={web} busy={settling} at={board?.fetchedAt} onRefresh={refresh} disabled={loading} keys={keys}
    word={props.preview?'演示预览':props.syncState==='paused'?'同步已暂停':down.length?hosts.length>1?`${hosts.length-down.length}/${hosts.length} 台在线`:hostWords[down[0].status]:undefined}
    sources={hosts.map(h=>({key:h.id,label:h.label,level:hostLevel(h),word:hostWords[h.status],note:[
      h.status==='online'?'':h.error,
      h.status==='offline'||h.status==='error'?`${h.updatedAt?`最后同步 ${new Date(h.updatedAt).toLocaleTimeString('zh-CN',{hour12:false,hour:'2-digit',minute:'2-digit'})}，列表里是旧数据。`:''}它的会话不计入「在等你」。`:'',
      h.status==='online'&&props.missingCards?.includes(h.id)?'交接卡未读到，暂按会话状态和回复判断。':'',
    ].filter(Boolean).join(' ')||undefined}))}
    notes={[board?.warning,multiHost&&hosts.some(h=>h.id===props.localHost)&&`没写设备名的会话都在 ${hosts.find(h=>h.id===props.localHost)!.label} 上。`,tasks.some(t=>t.workspaceMetadataMissing)&&'部分工作区信息没有读到，项目和标签筛选可能不完整。',`每台设备读取最近 60 个人工会话，每个自动任务最近 3 次运行；更早的会话只要交接卡写着在等你，也会读出来${board?.truncated?'。其余会话没有加载':''}。`,dashboard&&'Token 合计 = 新输入 + 缓存写入 + 缓存读取 + 输出，推理算在输出里。流速按已结束的调用计算，不是网络逐字流量。来自各设备的本地 Agent 日志，不含提示词和回复。','交接卡由 Agent 自己写：实心勾附了证据，虚线圈只是自述，需要你核查。']}/>;
  const detailPane=selected?<Detail preview={props.preview} replyApi={props.replyApi} wide={wide} host={multiHost} onPrevious={previousTask?()=>step(previousTask):undefined} onNext={nextTask?()=>step(nextTask):undefined} position={index>=0?`${index+1} / ${order.length}`:''} key={`${taskKey(selected)}:${selected.revision}:${selected.version}:${selected.bucket}${wide?'':`:${selected.title}:${selected.taskTitle}`}`} task={selected} latest={latestSelected} p={p} onRelease={props.release?task=>release([task]):undefined} onClose={drop} openAgent={()=>openAgent(selected.id,selected.hostId)} openLink={openLink}/>:null;
  async function release(list:Task[]){await props.release?.(list);setSent(prev=>new Map([...prev,...list.map(t=>[taskKey(t),t.revision] as const)]));}
  if(covered)return <View ref={root} nativeID="wb-board" onLayout={onMeasure} style={{flex:1,backgroundColor:p.bg}}><Sheet p={p} scope="wb-board"/>{props.preview&&<PaneTabs boardOnly value={dashboard?0:1} onChange={i=>show(i?'needs':'home')} p={p}/>}
    {web&&!props.preview&&status}{detailPane}</View>;

  // 每个选项后面的数量都按当前分页统计，点了就能看到这么多条。
  const tally=(field:'project'|'label'|'host',of:(t:Task)=>string[])=>{
    const pool=filtersOpen?scopeTasks(tasks,{...scope,[field]:everything[field]}):[],found=new Map<string,number>();
    for(const t of pool)if(tab==='all'||dashboard||kind(t)===tab)for(const key of of(t))found.set(key,(found.get(key)??0)+1);
    return found;
  };
  const options=(name:string,found:Map<string,number>,value:string)=>[{key:'',text:'全部'},...[...new Set([...found.keys(),...(value?[value]:[])])].map(key=>({key,n:found.get(key)??0,text:name==='项目'?baseName(key):key})).sort((a,b)=>b.n-a.n||a.text.localeCompare(b.text)).map(o=>({key:o.key,text:filtersOpen?`${o.text} ${o.n}`:o.text,label:`${name}：${o.text}`}))];
  const perHost=tally('host',t=>t.hostId?[t.hostId]:[]);
  const filters:Filter[]=[
    {key:'project',label:'项目',options:options('项目',tally('project',t=>[projectOf(t)]),scope.project),value:scope.project,none:'',onChange:project=>patch({project})},
    ...(scope.label||tasks.some(t=>t.workspaceLabels?.length)?[{key:'label',label:'标签',options:options('标签',tally('label',t=>t.workspaceLabels??[]),scope.label),value:scope.label,none:'',onChange:(label:string)=>patch({label})}]:[]),
    ...(multiHost?[{key:'host',label:'设备',options:[{key:'all',text:'全部'},...hosts.map(h=>({key:h.id,text:`${h.label}${filtersOpen?` ${perHost.get(h.id)??0}`:''}`,label:`${h.label} · ${hostWords[h.status]}`}))],value:scope.host,none:'all',onChange:(host:string)=>patch({host})}]:[]),
    ...(tab==='needs'||dashboard?[]:[{key:'sort',label:'排序',options:[{key:'recent',text:'最近更新'},{key:'oldest',text:'最久没动'},{key:'project',text:'按项目'}],value:scope.sort,none:'recent',onChange:(sort:string)=>patch({sort:sort as Scope['sort']})}]),
  ];
  const reset=()=>setScope(everything),filtered=!!scope.query||filters.some(f=>f.key!=='sort'&&f.value!==f.none);
  const list=<>
    {tab==='release'&&!!props.release&&<ReleaseBar tasks={order.filter(t=>!t.stale&&!wrapping(t))} p={p} onRelease={async list=>{await release(list);if(selected&&list.some(t=>taskKey(t)===taskKey(selected)))drop();}}/>}
    <SessionList groups={groups} selected={selectedKey} wrapping={wrapping} checking={checking} away={t=>multiHost&&!!t.hostId&&t.hostId!==props.localHost} state={tab==='all'||tab==='other'||tab==='auto'} p={p} now={now} onOpen={t=>void select(t)}/>
    {!order.length&&<Empty p={p} title={settling&&!filtered?'正在核对会话…':filtered?'没有匹配的会话':tab==='needs'?'没有在等你的事':'这里暂时没有会话'}
      note={settling&&!filtered?undefined:tab==='needs'&&uncounted?`${uncounted} 没有同步，它的会话没有计入。`:filtered&&scoped.length?'别的分页里有匹配的会话。':undefined}>
      <View style={{flexDirection:'row',gap:8,paddingTop:8}}>
        {filtered&&!!scoped.length&&<Button label={`查看全部 ${scoped.length} 个`} onPress={()=>show('all')} p={p} small/>}
        {filtered&&<Button label="清除筛选" onPress={reset} p={p} kind="ghost" small/>}
        {!filtered&&!settling&&tab==='needs'&&!!counts.release&&<Button label={`查看已交付 ${counts.release} 个`} onPress={()=>show('release')} p={p} small/>}
      </View>
    </Empty>}
    {tab==='needs'&&!!order.length&&!!uncounted&&<Text style={{color:p.muted,...type.meta,paddingHorizontal:16,paddingVertical:12}}>{uncounted} 没有同步，它的会话没有计入。</Text>}
  </>;
  const beside=wide&&!dashboard&&(!!order.length||!!detailPane);
  return <View ref={root} nativeID="wb-board" onLayout={onMeasure} style={{flex:1,backgroundColor:p.bg}}><Sheet p={p} scope="wb-board"/>
    {props.preview&&<PaneTabs boardOnly value={dashboard?0:1} onChange={i=>show(i?'needs':'home')} p={p}/>}
    {(web||dashboard)&&status}
    {!dashboard&&<><View style={{zIndex:10}}><Toolbar p={p} narrow={stacked} tabs={<Segmented items={tabs.slice(1)} value={tab} onChange={show} p={p}/>}>
      <SearchBox input={search} label="搜索会话" placeholder="搜索会话或项目" value={scope.query} onChange={query=>patch({query})} p={p} narrow={stacked}/>
      <FilterButton filters={filters} open={filtersOpen} onPress={()=>setFiltersOpen(v=>!v)} p={p}/>
      {!web&&status}
    </Toolbar></View>
    <Filters filters={filters} open={filtersOpen} onReset={reset} p={p}/></>}
    {props.preview&&<Text key={dashboard?"home-preview":"list-preview"} style={{color:p.muted,...type.meta,paddingHorizontal:16,paddingVertical:6,borderBottomWidth:1,borderBottomColor:p.line}}>交互预览 · 演示数据，与真实会话及验收记录隔离</Text>}
    {(!!error||!!detailError)&&<View style={{gap:8,paddingHorizontal:16,paddingVertical:9,borderBottomWidth:1,borderBottomColor:p.line}}>
      {!!error&&<Notice kind="blocked" p={p} alert>同步失败：{error}。{board?'下方保留上次数据，请刷新后再操作。':'请重试。'}</Notice>}
      {!!detailError&&<Notice kind="blocked" p={p} alert>详情读取失败：{detailError}</Notice>}
    </View>}
    <View key={dashboard?'home':'sessions'} style={{flex:1,minHeight:0,flexDirection:'row'}}>
      <ScrollView ref={main} testID="workbench-main"
        onLayout={e=>{viewport.current=e.nativeEvent.layout.height;restoreScroll();}}
        onContentSizeChange={(_,height)=>{content.current=height;restoreScroll();}}
        scrollEventThrottle={16}
        onScroll={e=>{/* 滚动刚停就切走时，页面关掉后还会收到一次，这时量到的高度是 0。 */if(ui&&!restoreY.current&&e.nativeEvent.layoutMeasurement.height)ui.y=Math.max(0,e.nativeEvent.contentOffset.y);}} style={{flex:1,minWidth:0}} contentContainerStyle={{width:'100%',...(dashboard?{maxWidth:1480,alignSelf:'center',padding:narrow?12:16}:{})}} keyboardShouldPersistTaps="handled">
        {dashboard?<FusionHome onReady={()=>{
          if(web&&main.current){
            // 点阵量宽会改变高度，避免浏览器再次补偿已恢复的滚动距离。
            (main.current as unknown as HTMLElement).style.setProperty('overflow-anchor','none');
            if(restoreY.current)main.current.scrollTo({y:restoreY.current,animated:false});
          }
        }} incomplete={!!props.missingCards?.length||!!error} loading={settling} onPane={props.onPane} usage={wanted?.usage?wanted.at:undefined} liveTokens={props.liveTokens} localHost={props.localHost} openAgent={openAgent} tasks={scoped} hosts={hosts} p={p} now={now} kindOf={kind} queue={groupsOf('needs').flatMap(g=>g.tasks).slice(0,4)} onOpen={reveal}
          onShow={({kind,...to})=>{setScope({...everything,...to});show(kind??'all');}}/>:list}
      </ScrollView>
      {beside&&<View style={{flex:1.3,minWidth:0,borderLeftWidth:1,borderLeftColor:p.line}}>{detailPane??<View style={{flex:1,alignItems:'center',justifyContent:'center',padding:24}}><Text style={{color:p.muted,...type.body,textAlign:'center'}}>{opening?'正在读取会话…':'从左侧选择一个会话。'}</Text></View>}</View>}
    </View>
  </View>;
}
