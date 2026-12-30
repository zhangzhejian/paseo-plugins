import { useContext, useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from 'react';
import { ScrollView, type ScrollViewProps } from 'react-native';
import { PageMemoryContext } from './page-memory';

export type Scroller = { scrollTo: (to: { x?: number; y?: number; animated?: boolean }) => void };
type Props = Omit<ScrollViewProps, 'onLayout' | 'onContentSizeChange'> & {
  id: string;
  of?: string;
  scroller?: Ref<Scroller>;
};
/** 还没到目标，又已经滚到头：是内容不够高，不是用户自己停在这里。 */
const short = (want: number, got: number, room: number) => want - got > 1 && got >= room - 1;
/**
 * 会记住位置的滚动区。of 说明位置属于哪份内容，内容换了就从头开始。
 * 重新打开时内容可能还没读完：先到能到的地方，变高后再继续；用户自己滚动或过了 8 秒就不再挪动。
 */
export function RememberedScroll({ id, of = '', scroller, onScroll, ...props }: Props) {
  const { spots } = useContext(PageMemoryContext),
    view = useRef<ScrollView>(null),
    shown = useRef(of);
  const [saved] = useState(() => spots.get(id)),
    [until] = useState(() => Date.now() + 8000),
    goal = useRef(saved?.of === of && (saved.x || saved.y) ? saved : undefined);
  function settle() {
    if (Date.now() > until) goal.current = undefined;
    if (goal.current) view.current?.scrollTo({ x: goal.current.x, y: goal.current.y, animated: false });
  }
  const jump: Scroller['scrollTo'] = ({ x = 0, y = 0, animated = false }) => {
    goal.current = undefined;
    spots.set(id, { x, y, of: shown.current });
    view.current?.scrollTo({ x, y, animated });
  };
  useImperativeHandle(scroller, () => ({ scrollTo: jump }));
  useLayoutEffect(() => {
    if (shown.current === of) return settle();
    shown.current = of;
    jump({});
  });
  return (
    <ScrollView
      ref={view}
      testID={id}
      scrollEventThrottle={32}
      {...props}
      onLayout={settle}
      onContentSizeChange={settle}
      onScroll={(event) => {
        onScroll?.(event);
        const { contentOffset: at, contentSize: all, layoutMeasurement: box } = event.nativeEvent,
          to = goal.current;
        // 隐藏时量到的高度是 0，这时的位置不算。
        if (!box.width || !box.height) return;
        if (
          to &&
          Date.now() < until &&
          (short(to.y, at.y, all.height - box.height) || short(to.x, at.x, all.width - box.width))
        )
          return;
        goal.current = undefined;
        spots.set(id, { x: at.x, y: at.y, of: shown.current });
      }}
    />
  );
}
