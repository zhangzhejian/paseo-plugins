import { lstat, readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { homedir } from 'node:os';
import type { Batch } from '../shared/prod';
const str = (x: unknown, n = 200) => (typeof x === 'string' ? x.slice(0, n) : '');
const states = new Map(
  Object.entries({
    start: '已开始，待核对',
    done: '已完成',
    fail: '失败',
    never: '未执行',
    undone: '已退回',
  }),
);
async function text(root: string, rel: string) {
  let path = root;
  for (const segment of rel.split('/')) {
    if (!segment || segment === '.' || segment === '..' || segment.includes('\\')) throw Error();
    path = join(path, segment);
    const st = await lstat(path).catch((e) => {
      if (e.code !== 'ENOENT') throw e;
    });
    if (!st) return '';
    if (st.isSymbolicLink() || (!st.isDirectory() && !st.isFile()) || st.size > 4000000) throw Error();
  }
  return readFile(path, 'utf8');
}
async function batch(root: string, id: string): Promise<Batch> {
  const json = async (name: string) => JSON.parse((await text(root, name)) || '{}');
  const [r, d, result, log, alarm, md] = await Promise.all([
    json('release.json'),
    json('decision.json'),
    text(root, 'result.md'),
    text(root, 'progress.jsonl'),
    json('prod/alarms.json'),
    text(root, 'decision.md'),
  ]);
  if (!/^[0-9a-f]{7,40}$/i.test(r.candidate || '')) throw Error();
  const warnings: string[] = [];
  const actions = new Map<string, Batch['actions'][number]>();
  for (const a of r.actions || [])
    if (a.key) actions.set(a.key, { key: a.key, state: '未开始', note: str(a.detail), at: '' });
  let hold = '',
    approved = false,
    started = false;
  for (const line of log.split('\n').filter(Boolean)) {
    let e;
    try {
      e = JSON.parse(line);
    } catch {
      warnings.push('进度记录不完整');
      continue;
    }
    if (e.type === 'approved') approved = !!d.sheet && e.sheet === d.sheet && e.number === d.number;
    if (e.type === 'hold') hold = '暂停 ' + str(e.why);
    if (e.type === 'resume') hold = '';
    if (e.step && states.has(e.type)) {
      started = true;
      actions.set(e.step, {
        key: e.step,
        state: states.get(e.type)!,
        note: str(e.note || e.doing),
        at: str(e.at),
      });
    }
  }
  if (started && !approved) warnings.push('进度与当前决定单的批准记录无法对应，请回原会话核查');
  const tests: string[] = [];
  for (const file of (r.results || []).slice(0, 50)) {
    if (typeof file !== 'string' || !/^checks\/[\w./-]+\.json$/.test(file)) continue;
    try {
      const t = await json(file);
      const incomplete =
        t.complete === false ||
        !t.suite ||
        !Array.isArray(t.items) ||
        !t.items.length ||
        t.faults ||
        t.unreliable ||
        (t.expected != null && new Set(t.items.map((item: any) => item.id)).size !== t.expected) ||
        t.missing?.length ||
        t.items?.some((i: any) => i.status === 'blocked');
      const mismatch = t.source_sha && t.source_sha !== r.candidate;
      tests.push(
        (str(t.suite) || file) +
          ' · ' +
          (mismatch
            ? '版本不一致'
            : incomplete
              ? '未测全或缺少证据'
              : t.failed || t.items?.some((i: any) => i.status === 'failed')
                ? '有失败项'
                : '已跑完，见决定单'),
      );
    } catch {
      tests.push(file + ' · 无法读取');
    }
  }
  const events = [...actions.values()];
  const stage =
    hold ||
    (events.some((a) => a.state === '失败')
      ? '存在失败记录'
      : events.some((a) => a.state === '已退回')
        ? '有退回记录'
        : result
          ? '已有结果单'
          : started
            ? events.some((a) => a.key.startsWith('check_') && a.at)
              ? '生产验收'
              : '发布执行记录'
            : approved
              ? '已记录同意'
              : d.number
                ? '已出决定单'
                : tests.length
                  ? '测试与分级'
                  : '准备中');
  const alarmRows = Object.entries<any>(alarm.alarms || {});
  const risk = alarmRows.filter(([, x]) => x.state !== 'OK' || x.rang?.length).map(([key]) => key);
  const alarms = alarmRows.length
    ? str(alarm.read_at) +
      ' · ' +
      alarmRows.length +
      ' 条记录 · ' +
      (risk.length ? '需核查 ' + risk.join('、') : '未见异常')
    : '暂无告警记录';
  const learners: string[] = [];
  const deployed = events.find((a) => a.key === 'web' && a.state === '已完成')?.at;
  const stamp = deployed?.match(/^\d{4}-\d{2}-\d{2}/)?.[0] || id.slice(0, 10);
  for (const period of ['agent', 'hour', stamp]) {
    const m = await json('prod/learners-' + period + '.json');
    if (m.schema === 'release-learners/1' && m.name === period)
      learners.push(
        (period === 'agent' ? '练习服务切换' : period === 'hour' ? '首小时' : period) +
          ' · ' +
          str(m.said) +
          (m.trouble?.length ? ' · ' + m.trouble.length + ' 项需要核查' : ''),
      );
  }
  if (!learners.some((line) => line.startsWith(stamp))) learners.push(stamp + ' · 暂无当日统计，次日复查');
  if (result.length > 16000 || md.length > 16000) warnings.push('长文仅显示前 16000 字，完整内容请看原会话');
  const prs = [
    ...(r.changes || []).flatMap((x: any) => x.pulls || []),
    ...Object.keys(r.not_felt || {}).map(Number),
  ].filter(Number.isInteger);
  return {
    id,
    learners,
    candidate: r.candidate,
    baseline: str(r.online?.version),
    prs,
    stage,
    tests,
    actions: events,
    alarms,
    warning: warnings.join(' · '),
    decision: d.number
      ? '第 ' +
        d.number +
        ' 张 · ' +
        (({ go: '建议发布', fix: '建议先修复', test: '建议补测' } as Record<string, string>)[d.advice] ||
          '请核对原单') +
        '\n' +
        (md || [...(d.reasons || []), ...(d.untested || [])].join('\n')).slice(0, 16000)
      : '',
    result: result.slice(0, 16000),
  };
}
export async function files(root = join(homedir(), 'botlearn-releases')) {
  const records: Batch[] = [],
    issues: string[] = [];
  try {
    if ((await lstat(root)).isSymbolicLink()) throw Error();
    const ids = (await readdir(root, { withFileTypes: true }))
      .filter((d) => d.isDirectory() && /^\d{4}-\d{2}-\d{2}(-\d+)?$/.test(d.name))
      .map((d) => d.name)
      .sort((a, b) => b.localeCompare(a, 'en', { numeric: true }));
    for (const id of ids.slice(0, 20)) {
      try {
        records.push(await batch(join(root, id), id));
      } catch {
        issues.push(id + ' 批次材料缺失或无效');
      }
    }
    if (ids.length > 20) issues.push('仅展示最近 20 个目录');
  } catch {
    issues.push('本机未找到可读的 ~/botlearn-releases，其他发布机的进度未知');
  }
  return { records, warning: issues.join(' · '), at: Date.now() };
}
