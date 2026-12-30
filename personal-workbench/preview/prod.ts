import { services, steps } from '../shared/prod';
/** 演示用的假提交号：同一个序号每次都一样。 */
const fakeSha = (n: number) =>
  Array.from({ length: 5 }, (_, i) =>
    ((Math.imul(n + 7, 2654435761) ^ Math.imul(i + 3, 1597334677)) >>> 0).toString(16).padStart(8, '0'),
  ).join('');
const busy = new URLSearchParams(location.search).has('busy');
const kinds = ['缺陷修复', '新增功能', '缺陷修复', '文档与检查', '缺陷修复', '新增功能', '其他改动', '数据库相关'];
const extra = busy
  ? Array.from({ length: 43 }, (_, i) => ({
      title: ['修正课程目录滚动位置', '增加作业导出入口', '避免重复提交练习', '补充接口检查', '修正移动端按钮遮挡', '支持多份附件', '整理日志字段', '为练习记录增加索引'][i % 8],
      sha: fakeSha(i + 10),
      pr: i % 5 ? 130 + i : 0,
      kind: kinds[i % 8],
    }))
  : [];
const digest = 'sha256:7c1e0b9f4a2d5830',
  version = 'v2026.12.25-2';
const live = {
  at: Date.now(),
  base: version,
  head: fakeSha(1),
  ahead: 3 + extra.length,
  services: services.map((name) => ({
    name,
    version,
    declared: version,
    digest,
    expected: digest,
    ready: 2,
    total: 2,
    updated: 2,
    stable: true,
  })),
  runs: [{ id: 10, title: '发布样例 · 课程服务', at: '2026-12-25T04:10:00Z', status: 'success' }],
  warnings: [],
  checks: ['interface · success'],
  changes: ['修复练习页刷新后丢失草稿', '支持课程作品预览', '补充迁移说明']
    .map((title, i) => ({
      title,
      sha: fakeSha(i + 1),
      pr: 121 + i,
      kind: ['缺陷修复', '新增功能', '文档与检查'][i],
    }))
    .concat(extra),
  issues: [
    ...(new URLSearchParams(location.search).has('batch') ? Array.from({ length: 34 }, (_, i) => ({
      number: 200 + i,
      title: '生产验收 · 课程导出 ' + i,
      labels: ['生产验收'],
      refs: [120],
      url: 'https://github.com/botlearn-ai/botlearn-course/issues/' + (200 + i),
    })) : []),
    {
      number: 142,
      title: '生产验收 · 草稿恢复',
      labels: ['生产验收'],
      refs: [121],
      url: 'https://github.com/botlearn-ai/botlearn-course/issues/142',
    },
  ],
  todos: [
    { title: '课程上线后核对 #142', due: '', url: 'https://applink.feishu.cn/client/todo/detail?guid=demo' },
  ],
};
const files = {
  at: Date.now(),
  warning: '',
  records: [
    {
      id: '2026-12-28',
      candidate: live.head,
      baseline: version,
      prs: [121],
      stage: '生产验收',
      warning: '',
      decision:
        '模拟决定单 · 核对课程改动和验收条件' +
        (busy ? Array.from({ length: 20 }, (_, i) => `\n第 ${i + 1} 项：核对改动和回退办法`).join('') : ''),
      result: '',
      alarms: '模拟数据 · 7 条记录',
      tests: ['接口检查 · 已跑完', '核心流程 · 已跑完'],
      actions: Object.keys(steps).map((key, i) => ({
        key,
        state: i < 9 ? '已完成' : i === 9 ? '已开始，待核对' : '未开始',
        at: '',
        note: '',
      })),
    },
  ],
};
export async function prodPreview({ kind, offset }: { kind: string; offset: number }) {
  const str = JSON.stringify(kind === 'live' ? live : files);
  return {
    id: 1,
    busy: false,
    chunk: str.slice(offset, offset + 1000),
    more: offset + 1000 < str.length,
    error: '',
  };
}
