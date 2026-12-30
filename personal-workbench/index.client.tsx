import {connectCollector} from './client/token-bridge';
import {connectHandoffReader} from './client/handoff-bridge';
import {HandoffPanel} from './client/handoff-panel';
import {getPaseoClient,type PluginClientContext,type PluginScreenProps,type PluginSidebarItemProps} from '@getpaseo/plugin/client';
import {SidebarRow} from '@getpaseo/plugin/client/ui';
import {Screen} from './client/screen';
import {FlowFooter} from './client/flow-footer';
import {wrapupComposer} from './client/wrapup-composer';
import {ComposerGlow} from './client/composer-glow';
import {openWorkbench,rememberWorkbench} from './client/last-workbench';
import {useEffect} from 'react';
function Sidebar({currentScreen,openScreen}:PluginSidebarItemProps){return <SidebarRow label="个人工作台" icon="LayoutDashboard" active={currentScreen?.screenId==='workbench'} onPress={()=>openWorkbench(openScreen)}/>;}
export default function contribute(client:PluginClientContext){
  function Workbench(props:PluginScreenProps){
    // 设备没连上或插件已停用时 getPaseoClient 会抛错，入口就改为打开当前设备的工作台。
    useEffect(()=>rememberWorkbench(input=>{getPaseoClient(props.host.id);client.openScreen(input);}),[props.host.id]);
    return <Screen {...props}/>;
  }
  const cleanups=[wrapupComposer(client),connectCollector(client),connectHandoffReader(client),client.addAgentPanel({id:'handoff',title:'交接卡',icon:'ClipboardList',Component:HandoffPanel}),client.addScreen({id:'workbench',title:'个人工作台',Component:Workbench}),client.addSidebarHeaderItem({id:'workbench',title:'个人工作台',Component:Sidebar}),client.addSidebarFooterItem({id:'live-flow',title:'实时流速',Component:FlowFooter}),client.addComposerItem({id:'composer-glow',Component:ComposerGlow}),client.addCommandCenterItem({id:'open-workbench',title:'打开个人工作台',icon:'LayoutDashboard',context:'global',onSelect:ctx=>openWorkbench(ctx.openScreen)})];
  return ()=>cleanups.forEach(fn=>fn());
}
