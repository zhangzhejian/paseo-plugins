import { createContext, useCallback, useContext, useSyncExternalStore, type SetStateAction } from 'react';

/** of：位置属于哪份内容。 */
export type Spot = { x: number; y: number; of: string };
/**
 * 统一待办、Prod 发布和每日检查的界面状态：分页、筛选、选中项、没提交的文字、滚动位置和上次读到的清单。
 * 切去会话时 Paseo 会卸载整个工作台，回来从这里恢复。只在内存里，刷新、重启 Paseo 或更新插件后清空。
 */
export class PageMemory {
  readonly spots = new Map<string, Spot>();
  private values = new Map<string, unknown>();
  private listeners = new Set<() => void>();
  subscribe = (notify: () => void) => {
    this.listeners.add(notify);
    return () => {
      this.listeners.delete(notify);
    };
  };
  /** 第一次读到时记下初始值，之后每次渲染拿到的都是同一份。 */
  read<T>(key: string, initial: T | (() => T)): T {
    if (!this.values.has(key))
      this.values.set(key, typeof initial === 'function' ? (initial as () => T)() : initial);
    return this.values.get(key) as T;
  }
  write<T>(key: string, value: T) {
    this.values.set(key, value);
    this.listeners.forEach((fn) => fn());
  }
}
export const PageMemoryContext = createContext(new PageMemory());

/** 用法同 useState。页面关掉再打开还在；关掉之后写入也算数，例如点了保存就切走。 */
export function useRemembered<T>(key: string, initial: T | (() => T)) {
  const memory = useContext(PageMemoryContext),
    read = () => memory.read(key, initial);
  const set = useCallback(
    (next: SetStateAction<T>) =>
      memory.write(key, typeof next === 'function' ? (next as (old: T) => T)(read()) : next),
    [memory, key],
  );
  return [useSyncExternalStore(memory.subscribe, read), set] as const;
}
/** 用法同 useRef，存活范围同 useRemembered。 */
export const useRememberedRef = <T>(key: string, initial: T) =>
  useRemembered(key, () => ({ current: initial }))[0];
