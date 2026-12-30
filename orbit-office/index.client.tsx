import type { PluginClientContext, PluginSidebarItemProps } from '@getpaseo/plugin/client';
import { SidebarRow } from '@getpaseo/plugin/client/ui';
import { Office } from './client/office';

function Entry({ currentScreen, openScreen }: PluginSidebarItemProps) {
  return (
    <SidebarRow
      icon="Building2"
      active={currentScreen?.screenId === 'office'}
      onPress={() => openScreen({ screenId: 'office' })}
    />
  );
}

export default function contribute(client: PluginClientContext) {
  const screen = client.addScreen({ id: 'office', title: '3D 办公室', Component: Office });
  const entry = client.addSidebarHeaderItem({ id: 'office', title: '3D 办公室', Component: Entry });
  return () => {
    entry();
    screen();
  };
}
