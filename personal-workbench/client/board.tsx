import type {ReplyApi} from './reply-api';
import {useWorkViews,FilterPanel,ViewNotices,viewModes,type PreferenceApi} from './work-views';
import {Queue} from './queue';
import {Detail} from './detail';
import {buildQueue} from '../shared/handoff-view';
import {scopeTasks,visibleTasks,groupOf,defaultFilter,projectOf,type ViewFilter} from '../shared/views';
import {memo,useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {ScrollView,Text,View,useWindowDimensions,type TextInput} from 'react-native';
import {FusionHome,type LiveTokenSource} from './overview';
import {HostChips,HostDot,hostWords,SearchFilter,SyncControl,SyncPanel} from './top-bar';
import {MotionProvider,StatusMotion,CountMotion} from './motion';
import {Glyph,Icon} from './icons';
import {revealActiveRow,TaskRow} from './task-row';
import {baseName,headline,projectName} from './task-text';
import {tone,type,type Palette} from './theme';
import {Chip,Empty,Hint,NavRow,NavTitle,Notice,Segmented,Sheet,StatusBar,sticky,useHotkeys,useOwnWidth,VERSION} from './ui';
import {taskKey} from '../shared/fleet';
import {buckets,labels,type Board,type Bucket,type Task} from '../shared/model';

export type BoardProps={liveTokens?:LiveTokenSource;replyApi?:ReplyApi;preferences?:PreferenceApi;board:Board|null;loading:boolean;error:string;palette:Palette;refresh:()=>void;detail?:(id:string,hostId?:string)=>Promise<Task>;openAgent:(id:string,hostId?:string)=>void;openLink:(url:string)=>void;release?:(tasks:Task[])=>Promise<void>;missingCards?:string[];preview?:boolean;syncState?:'live'|'connecting'|'fallback'|'paused'|'error';
  /** First view on open; the plugin always starts on the home page (the preview harness may start elsewhere). */
  initialLayout?:Layout};
export type Layout='queue'|'home'|'list';
const layouts=[{key:'queue',text:'队列',label:'队列视图',icon:'inbox'},{key:'home',text:'指挥舱',label:'指挥舱视图',icon:'pulse'},{key:'list',text:'列表',label:'列表视图',icon:'list'}] as const;

const BucketRow=memo(function BucketRow({bucket,p,rail,active,number,onShow}:{
  bucket:Bucket|'all';p:Palette;rail:boolean;active:boolean;number:number;onShow:(bucket:Bucket|'all')=>void
}){
  const text=bucket==='all'?'全部状态':labels[bucket],label=`${text} ${number}`,c=bucket==='all'?null:tone(bucket,p);
  if(!rail)return <Chip text={label} active={active} onPress={()=>onShow(bucket)} p={p}/>;
  const mark=!c||bucket==='all'?<Icon name="list" color={p.muted} size={13}/>:number?<StatusMotion bucket={bucket} color={c.mark} p={p} attention/>:<Glyph mark={bucket==='running'?'unknown':bucket} color={p.faint} cut={p.bg}/>;
  return <NavRow label={label} text={text} active={active} dim={!number} onPress={()=>onShow(bucket)} p={p} mark={mark}><CountMotion value={number}><Text style={{...type.code,color:number?active?p.ink:p.sub:p.faint}}>{number}</Text></CountMotion></NavRow>;
});

export function BoardView(props:BoardProps){return <MotionProvider enabled={props.syncState!=='paused'}><BoardContent {...props}/></MotionProvider>;}
function BoardContent(props:BoardProps){
  const {board,loading,error,palette:p,refresh,openAgent,openLink}=props;
  const detailRequest=useRef(0),currentDetail=useRef<Task|null>(null),root=useRef<View>(null),search=useRef<TextInput>(null);
  const [detailError,setDetailError]=useState(''),[opening,setOpening]=useState(false);
  const work=useWorkViews(props.preferences);
  const [now,setNow]=useState(Date.now);useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),30000);return()=>clearInterval(timer);},[]);
  const {host:hostFilter,bucket:filter,query}=work.filter;
  const updateFilter=(change:Partial<ViewFilter>)=>work.setFilter(f=>({...f,...change}));
  const setHostFilter=(host:string)=>updateFilter({host}),setQuery=(query:string)=>updateFilter({query});
  const [selected,setSelected]=useState<Task|null>(null),[filtersOpen,setFiltersOpen]=useState(false),[statusOpen,setStatusOpen]=useState(false);
  // The queue of things waiting for the user is the home page; the command deck and the full list are a tab away.
  const [layout,setLayout]=useState<Layout>(props.initialLayout??'queue');
  const setFilter=work.setFilter;
  const showBucket=useCallback((bucket:Bucket|'all')=>{
    setFilter(f=>({...f,bucket}));
    setLayout('list');
  },[setFilter]);
  // Paseo 自己的侧栏会占去一部分窗口，所以按面板的实际宽度分栏：够宽时列表和详情并排，再宽一些显示侧栏。
  const windowWidth=useWindowDimensions().width,[measured,onMeasure]=useOwnWidth(root),width=measured||windowWidth;
  const wide=width>=860,rail=width>=1080,compact=width<480;
  const openRequest=useRef(0),wideRef=useRef(wide);wideRef.current=wide;
  const hostOptions=board?.hosts??[],multiHost=hostOptions.length>1||hostOptions.some(h=>h.status!=='online');
  const viewTitle=({inbox:'收件箱',needs:'现在需要我',focus:'本次专注',later:'稍后处理',everything:'全部记录'})[work.filter.mode];
  const mode=work.filter.mode==='focus'||work.filter.mode==='later'?'inbox':work.filter.mode;
  const all=scopeTasks(board?.tasks??[],{...work.filter,mode},{},now),tasks=layout==='home'?[]:visibleTasks(all,work.filter);
  const groups=useMemo(()=>layout==='queue'?buildQueue(all,now):[],[layout,board,work.filter,now]);
  // 「上一条 / 下一条」和 J / K 跟随屏幕上看到的顺序。
  const order=layout==='queue'?groups.flatMap(g=>g.tasks):tasks;
  // The latest open request wins; an automatic pick is dropped if the window has narrowed meanwhile.
  async function select(t:Task,auto=false){if(t.stale){setDetailError('数据尚未核实（缓存更新、离线或读取失败），同步成功后再打开详情');return;}const request=++openRequest.current;autoSelected.current=auto;setOpening(true);setDetailError('');try{const next=props.detail?await props.detail(t.id,t.hostId):t;if(request!==openRequest.current||auto&&!wideRef.current)return;currentDetail.current=next;setSelected(next);}catch(e){if(request===openRequest.current)setDetailError(String(e));}finally{if(request===openRequest.current)setOpening(false);}}
  const latestSelected=board?.tasks.find(t=>taskKey(t)=== (selected?taskKey(selected):null))??(selected?.hostId&&!hostOptions.some(h=>h.id===selected.hostId)?{...selected,stale:true}:undefined);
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
  useEffect(()=>{if(!wide||layout==='home'||selected||opening||!head||tried.current===taskKey(head))return;tried.current=taskKey(head);void select(head,true);},[wide,layout,selected,opening,head&&taskKey(head)]);
  // 窄屏不应先闪出宽屏自动选中的任务，也不能让指挥舱背后的旧详情盖住下次跳转。
  useEffect(()=>{
    if(wide||(!autoSelected.current&&layout!=='home'))return;
    ++openRequest.current;
    ++detailRequest.current;
    autoSelected.current=false;
    tried.current='';
    setOpening(false);
    setSelected(null);
  },[wide,layout]);
  // 详情可能要等远程设备返回，所以等选中项真正变化后再把那一行滚进视野。
  const stepping=useRef(false),selectedKey=selected?taskKey(selected):null;
  useEffect(()=>{if(!stepping.current)return;stepping.current=false;revealActiveRow(root.current);},[selectedKey]);
  const dashboard=layout==='home',covered=!!selected&&!wide&&!dashboard&&!autoSelected.current;
  const step=(task:Task|undefined)=>{if(!task)return;stepping.current=wide;void select(task);};
  const walking=!dashboard&&(wide||covered);
  useHotkeys(root,{
    j:walking?()=>step(nextTask):undefined,k:walking?()=>step(previousTask):undefined,
    o:selected&&!dashboard&&!latestSelected?.stale&&(wide||covered)?()=>openAgent(selected.id,selected.hostId):undefined,
    '/':covered?undefined:()=>search.current?.focus(),1:()=>setLayout('queue'),2:()=>setLayout('home'),3:()=>setLayout('list'),
    Escape:statusOpen?()=>setStatusOpen(false):filtersOpen?()=>setFiltersOpen(false):covered?()=>setSelected(null):undefined,
  });
  const detailPane=selected?<Detail preview={props.preview} replyApi={props.replyApi} wide={wide} onPrevious={previousTask?()=>step(previousTask):undefined} onNext={nextTask?()=>step(nextTask):undefined} position={index>=0?`${index+1} / ${order.length}`:''} key={`${taskKey(selected)}:${selected.revision}:${selected.version}:${selected.bucket}${wide?'':`:${selected.title}:${selected.taskTitle}`}`} task={selected} latest={latestSelected} p={p} onRelease={props.release?task=>props.release!([task]):undefined} onClose={()=>setSelected(null)} openAgent={()=>openAgent(selected.id,selected.hostId)} openLink={openLink}/>:null;
  if(covered)return <View ref={root} nativeID="wb-board" onLayout={onMeasure} style={{flex:1,backgroundColor:p.bg}}><Sheet p={p} scope="wb-board"/>{detailPane}</View>;

  // 侧栏只需要各状态的数量，不为「全部状态」额外排序整份列表。
  const counts=new Map<Bucket,number>();
  for(const task of all)counts.set(task.bucket,(counts.get(task.bucket)??0)+1);
  const total=all.length-(mode==='everything'?0:(counts.get('accepted')??0));
  const nav=(bucket:Bucket|'all')=><BucketRow key={bucket} bucket={bucket} p={p} rail={rail} active={layout==='list'&&filter===bucket} number={bucket==='all'?total:counts.get(bucket)??0} onShow={showBucket}/>;
  const modes=viewModes.filter(([key])=>key!=='focus'&&key!=='later'&&(key!=='needs'||mode==='needs'));
  const modeItem=([key,text]:readonly [ViewFilter['mode'],string])=>{const active=mode===key,onPress=()=>{updateFilter({mode:key,bucket:'all'});setLayout('list');};
    return rail?<NavRow key={key} label={text} text={text} active={active&&layout==='list'} onPress={onPress} p={p} mark={<Icon name={key==='everything'?'history':'inbox'} color={p.muted} size={13}/>}/>:<Chip key={key} text={text} p={p} active={active} onPress={onPress}/>;};
  // 设备和项目的数量按未验收会话统计，不受当前选中的设备或项目影响。
  const perHost=new Map<string,number>(),perProject=new Map<string,number>();
  for(const t of board?.tasks??[]){if(t.bucket==='accepted')continue;if(t.hostId)perHost.set(t.hostId,(perHost.get(t.hostId)??0)+1);if(hostFilter==='all'||t.hostId===hostFilter)perProject.set(projectOf(t),(perProject.get(projectOf(t))??0)+1);}
  const projects=[...perProject].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])),topProjects=projects.filter(([key],i)=>i<8||key===work.filter.project);
  const sync=props.syncState??(props.preview?'live':'connecting');
  const notices=[...(board?.warning?[{text:board.warning,tone:tone('decision',p).text}]:[]),...hostOptions.filter(h=>h.status!=='online').map(host=>({text:`${host.label}：${host.error||'正在读取此主机'}${host.updatedAt?` · 最后成功同步 ${new Date(host.updatedAt).toLocaleTimeString()}，列表中为旧数据`:''}`,tone:tone(['loading','cached'].includes(host.status)?'unknown':'blocked',p).text})),...(board?.tasks.some(t=>t.workspaceMetadataMissing)?[{text:'部分工作区信息未读取成功，项目与标签筛选可能不完整；恢复读取后自动补齐。',tone:p.muted}]:[])];
  const custom=JSON.stringify({...work.filter,query:''})!==JSON.stringify(defaultFilter());
  const scopeParts=[work.filter.project&&`项目：${baseName(work.filter.project)}`,work.filter.label&&`标签：${work.filter.label}`,work.filter.sort!=='priority'&&(work.filter.sort==='recent'?'最近更新优先':'最早更新优先'),work.filter.group!=='none'&&(work.filter.group==='project'?'按项目分组':'按状态分组')].filter(Boolean),scopeNote=scopeParts.join(' · '),activeConditions=scopeParts.length;
  const previewNote='交互预览 · 演示数据，与真实会话及验收记录隔离',coverage=`每台主机最近 60 个未归档会话${board?.truncated?'（还有会话未加载）':''}`;
  const syncControl=<SyncControl hosts={hostOptions} sync={sync} loading={loading} preview={props.preview} fetchedAt={board?.fetchedAt} notices={notices} open={statusOpen} onToggle={()=>setStatusOpen(v=>!v)} onRefresh={refresh} p={p} compact={compact}/>;
  const strip=(children:React.ReactNode)=><ScrollView horizontal showsHorizontalScrollIndicator={false} style={{flexGrow:0,borderBottomWidth:1,borderBottomColor:p.line}} contentContainerStyle={{gap:6,paddingHorizontal:12,paddingVertical:7}}>{children}</ScrollView>;
  const list=<View>
    <View style={{...sticky(),flexDirection:'row',alignItems:'center',gap:8,minHeight:40,paddingHorizontal:16,backgroundColor:p.bg,borderBottomWidth:1,borderBottomColor:p.line}}><Text accessibilityRole="header" style={{color:p.ink,...type.heading}}>{viewTitle}{filter==='all'?'':` · ${labels[filter]}`}</Text><Text style={{...type.code,color:p.muted}}>{tasks.length}</Text></View>
    {!tasks.length&&<Empty title={loading?'正在读取会话…':query?'没有匹配的任务':'这里暂时没有任务'} note={query||custom?'调整搜索或重置筛选，查看其他工作。':'有新的会话进展时会自动出现在这里。'} p={p}/>}
    {tasks.map((t,i)=>{const group=groupOf(t,work.filter),first=work.filter.group!=='none'&&(i===0||group!==groupOf(tasks[i-1],work.filter));return <View key={taskKey(t)}>
      {first&&<View style={{...sticky(40),height:30,justifyContent:'center',paddingHorizontal:16,backgroundColor:p.panel,borderBottomWidth:1,borderBottomColor:p.line}}><Text style={{color:p.sub,fontSize:12.5,lineHeight:18,fontWeight:'600'}}>{work.filter.group==='status'?labels[t.bucket]:baseName(group)}</Text></View>}
      <TaskRow task={t} p={p} now={now} active={selectedKey===taskKey(t)} label={`查看任务：${t.title}`} onOpen={task=>void select(task)} meta={[labels[t.bucket],headline(t)!==t.title?t.title:'',projectName(t),t.hostLabel].filter(Boolean).join(' · ')}/>
    </View>;})}
  </View>;
  return <View ref={root} nativeID="wb-board" onLayout={onMeasure} style={{flex:1,backgroundColor:p.bg}}><Sheet p={p} scope="wb-board"/>
    {/* 第一行：当前视图、搜索与筛选、同步状态。任何视图都用同一行。 */}
    <View style={{flexDirection:'row',alignItems:'center',flexWrap:'wrap',gap:8,paddingHorizontal:12,paddingVertical:7,borderBottomWidth:1,borderBottomColor:p.line,zIndex:10}}>
      <Segmented items={compact?layouts.map(({icon:_,...item})=>item):layouts} value={layout} onChange={setLayout} p={p}/>
      {width<700&&syncControl}
      <SearchFilter input={search} query={query} onQuery={setQuery} filtersOpen={filtersOpen} onToggleFilters={()=>setFiltersOpen(v=>!v)} active={activeConditions} canReset={!filtersOpen&&(custom||!!query)} onReset={()=>work.setFilter(defaultFilter())} p={p} compact={width<700}/>
      {width>=700&&syncControl}
      {statusOpen&&<View style={{position:'absolute',top:46,right:12,...(compact?{left:12}:{width:360}),zIndex:20}}><SyncPanel hosts={hostOptions} sync={sync} notices={notices} onRefresh={refresh} loading={loading} p={p}/></View>}
    </View>
    {filtersOpen&&<FilterPanel work={work} board={board} p={p} modes={rail?undefined:modes.map(modeItem)}/>}
    {!rail&&multiHost&&strip(<HostChips hosts={hostOptions} value={hostFilter} onChange={setHostFilter} p={p}/>)}
    {!rail&&layout==='list'&&strip(<>{nav('all')}{buckets.map(nav)}</>)}
    <ViewNotices work={work} p={p}/>
    {(!!error||!!detailError||(!filtersOpen&&!!scopeNote))&&<View style={{gap:8,paddingHorizontal:16,paddingVertical:9,borderBottomWidth:1,borderBottomColor:p.line}}>
      {!!error&&<Notice kind="blocked" p={p} alert>同步失败：{error}。{board?'下方保留上次数据，请刷新后再操作。':'请重试。'}</Notice>}
      {!!detailError&&<Notice kind="blocked" p={p} alert>详情读取失败：{detailError}</Notice>}
      {!filtersOpen&&!!scopeNote&&<Text style={{color:p.muted,...type.meta}}>当前范围：{scopeNote}</Text>}
    </View>}
    <View style={{flex:1,minHeight:0,flexDirection:'row'}}>
      {rail&&<ScrollView testID="workbench-rail" style={{width:216,flexGrow:0,backgroundColor:p.panel,borderRightWidth:1,borderRightColor:p.line}} contentContainerStyle={{paddingHorizontal:8,paddingBottom:16,gap:1}}>
        <NavTitle p={p}>范围</NavTitle>{modes.map(modeItem)}
        <NavTitle p={p}>状态</NavTitle>{nav('all')}{buckets.map(nav)}
        {multiHost&&<><NavTitle p={p}>设备</NavTitle><NavRow label={`全部主机 ${hostOptions.length}`} text="全部主机" count={hostOptions.length} active={hostFilter==='all'} onPress={()=>setHostFilter('all')} p={p} mark={<Icon name="host" color={p.muted} size={13}/>}/>
          {hostOptions.map(h=><NavRow key={h.id} label={`${h.label} · ${hostWords[h.status]}`} text={h.label} dim={h.status!=='online'} active={hostFilter===h.id} onPress={()=>setHostFilter(h.id)} p={p} mark={<HostDot host={h} p={p}/>}>{h.status==='online'?<Text style={{...type.code,color:p.sub}}>{perHost.get(h.id)??0}</Text>:<Text style={{fontSize:11,lineHeight:16,color:p.muted}}>{hostWords[h.status]}</Text>}</NavRow>)}</>}
        {projects.length>1&&<><NavTitle p={p}>项目</NavTitle>{topProjects.map(([key,n])=><NavRow key={key} label={`只看项目 ${baseName(key)}`} text={baseName(key)} count={n} active={work.filter.project===key} onPress={()=>updateFilter({project:work.filter.project===key?'':key})} p={p} mark={<Icon name="folder" color={p.muted} size={13}/>}/>)}
          {projects.length>topProjects.length&&<NavRow label="查看全部项目" text={`其余 ${projects.length-topProjects.length} 个项目`} dim active={false} onPress={()=>setFiltersOpen(true)} p={p} mark={null}/>}</>}
      </ScrollView>}
      <ScrollView testID="workbench-main" style={{flex:1,minWidth:0}} contentContainerStyle={{width:'100%',...(dashboard?{maxWidth:1480,alignSelf:'center',padding:width>=700?16:12}:{})}} keyboardShouldPersistTaps="handled">
        {dashboard&&<Text accessibilityRole="header" style={{position:'absolute',width:1,height:1,overflow:'hidden',opacity:0}}>指挥舱</Text>}
        {dashboard?<FusionHome liveTokens={props.liveTokens} tasks={all} hosts={hostOptions} p={p} now={now} onOpen={t=>{setLayout('list');void select(t);}} onShow={scope=>{work.setFilter(f=>({...f,bucket:scope.bucket??'all',...(scope.needs?{mode:'needs' as const}:{}),...(scope.host?{host:scope.host}:{}),...(scope.project?{project:scope.project}:{})}));setLayout('list');}}/>
          :layout==='queue'?<Queue groups={groups} tasks={all} hosts={hostOptions} missing={props.missingCards??[]} p={p} now={now} selected={selectedKey} onOpen={t=>void select(t)} onRelease={async list=>{await props.release?.(list);if(selected&&list.some(t=>taskKey(t)===taskKey(selected))){tried.current='';setSelected(null);}}}/>
          :list}
        <Text style={{color:p.muted,...type.meta,paddingHorizontal:dashboard?0:16,paddingVertical:16}}>{layout==='queue'?'交接卡由 Agent 自己写：实心勾表示附了证据，虚线圈表示只是自述，需要你核查。':''}{rail?'':`${layout==='queue'?'\n':''}${props.preview?`${previewNote}\n`:''}个人工作台 ${VERSION} · ${coverage}`}</Text>
      </ScrollView>
      {wide&&!dashboard&&<View style={{flex:1.3,minWidth:0,borderLeftWidth:1,borderLeftColor:p.line}}>{detailPane??<View style={{flex:1,alignItems:'center',justifyContent:'center',padding:24}}><Text style={{color:p.muted,...type.body,textAlign:'center'}}>{opening?'正在读取任务详情…':order.length?'从左侧选择一项查看上下文。':'当前范围没有任务。'}</Text></View>}</View>}
    </View>
    {rail&&<StatusBar text={props.preview?previewNote:coverage} p={p}>
      {!dashboard&&<><Hint keys={['J','K']} text="上下移动" p={p}/><Hint keys={['O']} text="打开会话" p={p}/></>}<Hint keys={['/']} text="搜索" p={p}/><Hint keys={['1','2','3']} text="切换视图" p={p}/>
    </StatusBar>}
  </View>;
}
