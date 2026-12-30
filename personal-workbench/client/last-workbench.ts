import type { PluginClientContext, PluginScreenParams } from '@getpaseo/plugin/client';

type Open = PluginClientContext['openScreen'];
/** 各台设备的插件在同一个客户端里运行，放在 globalThis 上才能互相看到。只在内存里。 */
const key = Symbol.for('personal-workbench.last-opened.v1');
const root = globalThis as typeof globalThis & { [key]?: Open };

/** 工作台每次打开时登记，之后所有入口都回到这一个。它用不了时，open 要抛错。 */
export function rememberWorkbench(open: Open) {
  root[key] = open;
}

/**
 * 每台设备的工作台各记各的界面状态，Paseo 的入口却只打开当前设备的那个。
 * 从另一台设备的会话回来时，要回到刚才用的那个，否则看起来就像回到了初始状态。
 * 还没打开过，或刚才那个用不了时，打开当前设备的。
 */
export function openWorkbench(own: Open, params?: PluginScreenParams) {
  const input = { screenId: 'workbench', ...(params && { params }) };
  try {
    if (root[key]) return root[key](input);
  } catch {}
  own(input);
}
