import { readFile } from 'node:fs/promises';
import { z } from 'zod';
import type { Signal } from '../shared/business';

const source = z.object({
  base: z.string().regex(/^[a-zA-Z0-9]+$/),
  table: z.string().regex(/^tbl[a-zA-Z0-9]+$/),
});
const fields = {
  orders: ['订单状态', '实付金额', '订单性质', '兑换时间', '发码时间', '下单时间'],
  feedback: ['是否已解决', '是否转人工', '是否已回访用户'],
};
type Kind = keyof typeof fields;
const names = { orders: '小店履约', feedback: '网站反馈' };
type Run = (bin: 'lark-cli', args: string[]) => Promise<string>;
const page = z.object({
  ok: z.literal(true),
  data: z.object({
    fields: z.array(z.string()),
    data: z.array(z.array(z.unknown())),
    has_more: z.boolean(),
    record_id_list: z.array(z.string()),
    rev: z.number(),
  }),
});
const choice = (v: unknown) => (Array.isArray(v) && v.length === 1 ? v[0] : v);
export function summarize(kind: Kind, rows: unknown[][], now: number) {
  if (!rows.length) return { summary: '台账暂无可见记录', detail: '无法据此判断实际业务情况' };
  if (kind === 'feedback') {
    const count = (i: number, s: string) => rows.filter((r) => choice(r[i]) === s).length;
    const follow = count(2, '待回访'),
      unresolved = count(0, '未解决');
    return {
      summary: `共 ${rows.length} 条 · 未解决 ${unresolved} · 待回访 ${follow}`,
      detail: `转人工 ${count(1, '是')} 条，各状态可能重叠。${follow ? '优先核对待回访记录。' : ''}`,
    };
  }
  const real = rows.filter((r) => choice(r[2]) === '真实客户');
  const by = (s: string) => real.filter((r) => choice(r[0]) === s);
  const used = by('已兑换'),
    codes = by('已发码'),
    sent = by('已发货');
  const active = [...used, ...codes, ...sent];
  const overdue = codes.filter(
    (r) => !r[3] && typeof r[4] === 'string' && Date.parse(r[4]) <= now - 7 * 86400000,
  );
  const missing = codes.filter(
    (r) => !r[3] && (typeof r[4] !== 'string' || !Number.isFinite(Date.parse(r[4]))),
  );
  const paid =
    active.length && active.every((r) => typeof r[1] === 'number' && Number.isFinite(r[1]))
      ? '¥' + (active.reduce((s, r) => s + Math.round(Number(r[1]) * 100), 0) / 100).toFixed(2)
      : '未知';
  const other = real.length - active.length - by('已退款').length - by('已取消').length;
  const last = real
    .map((r) => (typeof r[5] === 'string' ? r[5].slice(0, 10) : ''))
    .sort()
    .at(-1);
  return {
    summary: `已兑换 ${used.length} · 已发码 ${codes.length} · 已发货 ${sent.length} · 三类实付 ${paid}`,
    detail: [
      overdue.length ? `${overdue.length} 笔发码已满 7 天仍无兑换时间，先核对回填。` : '',
      missing.length ? `${missing.length} 笔缺发码时间，无法判断等待时长。` : '',
    ]
      .filter(Boolean)
      .join(' '),
    basis: `台账累计 ${rows.length} 笔，仅统计真实客户 ${real.length} 笔。已退款 ${by('已退款').length}、已取消 ${by('已取消').length}、其他 ${other} 未计入实付。最近下单 ${last || '未知'}。`,
  };
}
export function businessReader(file: string, run: Run) {
  async function load(): Promise<Signal[]> {
    let config;
    try {
      config = JSON.parse(await readFile(file, 'utf8'));
    } catch (e: any) {
      if (e.code === 'ENOENT') return [];
      throw e;
    }
    return Promise.all(
      (Object.keys(fields) as Kind[])
        .filter((k) => config[k])
        .map(async (kind) => {
          const name = names[kind],
            at = Date.now();
          let url = '';
          try {
            const { base, table } = source.parse(config[kind]);
            url = 'https://www.feishu.cn/base/' + base + '?table=' + table;
            const rows: unknown[][] = [],
              ids = new Set<string>();
            let rev: number | undefined;
            for (;;) {
              const args = [
                'base',
                '+record-list',
                '--as',
                'user',
                '--format',
                'json',
                '--base-token',
                base,
                '--table-id',
                table,
                '--limit',
                '200',
                '--offset',
                String(rows.length),
                ...fields[kind].flatMap((f) => ['--field-id', f]),
              ];
              const { data: d } = page.parse(JSON.parse(await run('lark-cli', args)));
              const order = fields[kind].map((f) => d.fields.indexOf(f));
              if (
                order.includes(-1) ||
                d.record_id_list.length !== d.data.length ||
                (rev !== undefined && rev !== d.rev)
              )
                throw Error();
              rev = d.rev;
              d.record_id_list.forEach((id) => ids.add(id));
              for (const r of d.data) {
                if (r.length !== d.fields.length) throw Error();
                rows.push(order.map((i) => r[i]));
              }
              if (ids.size !== rows.length) throw Error();
              if (!d.has_more) break;
              if (!d.data.length || rows.length >= 10000) throw Error();
            }
            return { name, at, url, ...summarize(kind, rows, at) };
          } catch {
            return {
              name,
              at,
              url,
              summary: '未取得完整数据',
              detail: '请核对飞书权限、台账字段或稍后刷新。',
            };
          }
        }),
    );
  }
  let pending: Promise<Signal[]> | undefined,
    last = 0;
  return (force: boolean) => {
    if (!pending || Date.now() - last >= (force ? 30000 : 300000)) {
      last = Date.now();
      pending = load().catch(() => [
        {
          name: '业务数据',
          at: last,
          url: '',
          summary: '配置读取失败',
          detail: '请检查 business-source.json',
        },
      ]);
    }
    return pending;
  };
}
