import { Platform } from 'react-native';
import { scene } from './scene';

type Frame = {
  title: string;
  srcdoc: string;
  style: { cssText: string };
  contentWindow: { postMessage(message: string, target: string, ports: unknown[]): void } | null;
  setAttribute(name: string, value: string): void;
  remove(): void;
};
type Event = { source: unknown; data: unknown };
type Request = { seq: number; path: string; payload?: unknown };
interface Port {
  onmessage: ((event: { data: Request }) => void) | null;
  close(): void;
  postMessage(value: unknown): void;
}
declare const document: { createElement(tag: 'iframe'): Frame };
declare const window: {
  addEventListener(type: 'message', fn: (event: Event) => void): void;
  removeEventListener(type: 'message', fn: (event: Event) => void): void;
  atob(value: string): string;
  MessageChannel: new () => { port1: Port; port2: Port };
  Blob: new (data: Uint8Array[]) => { stream(): { pipeThrough(pipe: unknown): unknown } };
  Response: new (body: unknown) => { text(): Promise<string> };
  DecompressionStream: new (format: string) => unknown;
};

export function mount(
  node: unknown,
  request: (path: string, payload: unknown) => Promise<unknown>,
  fail: () => void,
) {
  if (Platform.OS !== 'web' || !node) return () => {};
  const frame = document.createElement('iframe');
  frame.title = '3D 办公室';
  frame.setAttribute('sandbox', 'allow-scripts');
  frame.setAttribute('allow', 'fullscreen');
  frame.style.cssText = 'display:block;position:absolute;inset:0;width:100%;height:100%;border:0';
  const { port1, port2 } = new window.MessageChannel();
  let disposed = false;
  const timeout = setTimeout(() => {
    if (!disposed) fail();
  }, 12000);
  function connect(event: Event) {
    if (disposed || event.source !== frame.contentWindow || event.data !== 'orbit:ready') return;
    clearTimeout(timeout);
    window.removeEventListener('message', connect);
    frame.contentWindow?.postMessage('orbit:init', '*', [port2]);
  }
  window.addEventListener('message', connect);
  port1.onmessage = ({ data }) => {
    if (disposed || !Number.isSafeInteger(data?.seq) || typeof data.path !== 'string') return;
    const seq = data.seq;
    request(data.path, data.payload).then(
      (value) => {
        if (!disposed) port1.postMessage({ seq, value, ok: true });
      },
      () => {
        if (!disposed) port1.postMessage({ seq, ok: false });
      },
    );
  };
  async function boot() {
    const bytes = Uint8Array.from(window.atob(scene), (s) => s.charCodeAt(0));
    const stream = new window.Blob([bytes]).stream().pipeThrough(new window.DecompressionStream('gzip'));
    const html = await new window.Response(stream).text();
    if (disposed) return;
    frame.srcdoc = html;
    (node as { appendChild(child: Frame): void }).appendChild(frame);
  }
  boot().catch(() => {
    if (!disposed) fail();
  });
  return () => {
    disposed = true;
    clearTimeout(timeout);
    window.removeEventListener('message', connect);
    port1.close();
    port2.close();
    frame.remove();
  };
}
