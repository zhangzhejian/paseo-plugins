import { services, steps } from '../shared/prod';
const digest = 'sha256:01234567890abcdef',
  version = 'v2026.12.25-2';
const live = {
  at: Date.now(),
  base: version,
  head: 'a'.repeat(40),
  ahead: 3,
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
  changes: ['修复练习页刷新后丢失草稿', '支持课程作品预览', '补充迁移说明'].map((title, i) => ({
    title,
    sha: (i + 1).toString().repeat(40),
    pr: 121 + i,
    kind: ['缺陷修复', '新增功能', '文档与检查'][i],
  })),
  issues: [
    {
      number: 142,
      title: '生产验收 · 草稿恢复',
      labels: ['生产验收'],
      refs: [121],
      url: 'https://github.com/demo/course/issues/142',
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
      decision: '模拟决定单 · 核对课程改动和验收条件',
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
