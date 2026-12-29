// 场景选择和会话的环节安排，按主机保存在当前客户端。场景框架是隔离的，只能经由这里读写。
type Store = { getItem(key: string): string | null; setItem(key: string, value: string): void };
export type Prefs = { bio: boolean; dept: string; rules: Record<string, string> };

const key = (host: string) => 'orbit-office:scene:' + host;
const store = () => (globalThis as unknown as { localStorage: Store }).localStorage;

function clean(value: unknown): Prefs {
  const raw = (value || {}) as Partial<Prefs>;
  const rules = Object.entries(raw.rules || {})
    .filter(([k, v]) => /^[sp]:/.test(k) && k.length < 220 && typeof v === 'string' && /^[a-z]{1,20}$/.test(v))
    .slice(-2000);
  return {
    bio: raw.bio === true,
    dept: typeof raw.dept === 'string' ? raw.dept.slice(0, 20) : 'discovery',
    rules: Object.fromEntries(rules),
  };
}

export function loadPrefs(host: string): Prefs | null {
  try {
    const text = store().getItem(key(host));
    return text ? clean(JSON.parse(text)) : null;
  } catch {
    return null;
  }
}

export function savePrefs(host: string, value: unknown): boolean {
  store().setItem(key(host), JSON.stringify(clean(value)));
  return true;
}
