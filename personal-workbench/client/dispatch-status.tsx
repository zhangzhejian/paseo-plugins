import { Text, View } from 'react-native';
import type { useDispatches } from './dispatch';
import type { Made } from './launch';
import { tone, type, type Palette } from './theme';
import { Button } from './ui';

type Status = ReturnType<ReturnType<typeof useDispatches>>;
export function DispatchStatus({
  status,
  p,
  open,
}: {
  status: Status;
  p: Palette;
  open?: (made: Made) => void;
}) {
  if (!status) return null;
  const { made, busy, warning, text } = status;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
      <Text
        accessibilityLiveRegion="polite"
        style={{
          ...type.meta,
          flexShrink: 1,
          color: tone(warning ? 'decision' : busy ? 'running' : 'review', p).text,
        }}
      >
        {text}
      </Text>
      {open && made && (
        <Button
          label={made.agentId ? '打开会话' : '打开工作区'}
          kind="ghost"
          trailing="open"
          onPress={() => open(made)}
          small
          p={p}
        />
      )}
    </View>
  );
}
