import type {PluginClientContext, PluginSidebarItemProps} from "@getpaseo/plugin/client";
import {SidebarRow} from "@getpaseo/plugin/client/ui";
import {FactoryScreen} from "./client/screen";

function Sidebar({currentScreen, openScreen}: PluginSidebarItemProps) {
  return <SidebarRow label="会话工厂" icon="Factory" active={currentScreen?.screenId === "factory"} onPress={() => openScreen({screenId: "factory"})} />;
}

export default function contribute(client: PluginClientContext) {
  const cleanups = [
    client.addScreen({id: "factory", title: "会话工厂", Component: FactoryScreen}),
    client.addSidebarHeaderItem({id: "factory", title: "会话工厂", Component: Sidebar}),
    client.addCommandCenterItem({id: "open-factory", title: "打开会话工厂", icon: "Factory", context: "global", onSelect: ctx => ctx.openScreen({screenId: "factory"})}),
  ];
  return () => cleanups.forEach(fn => fn());
}
