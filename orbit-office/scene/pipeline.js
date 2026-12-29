// 生物医药公司的部门、环节、设备，以及会话归入环节的规则。
// 每个部门是一间房，固定六个环节，对应六个工位。
// words 只收专业词，避免把普通软件任务误归进来；认不出的会话留在「待分配」。
const step = (id, name, device, machine, words, ask) => ({ id, name, device, machine, words, ask });

export const departments = [
  {
    id: 'discovery',
    name: '药物研发',
    color: '#14b8a0',
    outfit: 'coat',
    steps: [
      step('target', '靶点发现', '基因测序仪', 'sequencer', /靶点|测序|基因组|转录组|crispr/i, '请列出候选靶点、支持证据和仍存疑的地方。'),
      step('design', '分子设计', '分子全息台', 'hologram', /分子设计|分子生成|先导化合物|抗体设计|蛋白设计|构效关系/i, '请汇总候选分子、设计依据和下一轮修改方向。'),
      step('synth', '化合物合成', '通风橱与反应瓶', 'hood', /化合物|合成路线|有机合成|逆合成|收率/i, '请汇总合成路线、收率、杂质和当前卡点。'),
      step('screen', '高通量筛选', '机械臂与孔板', 'arm', /高通量|虚拟筛选|化合物筛选|苗头|ic50|孔板/i, '请列出筛选条件、命中结果和需要复测的样品。'),
      step('structure', '结构解析', '冷冻电镜', 'cryoem', /冷冻电镜|晶体结构|结构解析|结构预测|alphafold/i, '请说明结构结果、可信程度和不确定区域。'),
      step('compute', '计算模拟', '计算机柜', 'rack', /分子动力学|分子对接|自由能|药物计算|admet/i, '请说明模拟设置、主要结果和误差范围。'),
    ],
  },
  {
    id: 'testing',
    name: '实验测试',
    color: '#8b7cf0',
    outfit: 'coat',
    steps: [
      step('cell', '细胞培养', '生物安全柜', 'cabinet', /细胞培养|细胞系|细胞株|传代|转染/i, '请汇总培养条件、细胞活率和污染检查结果。'),
      step('flow', '细胞分析', '流式细胞仪', 'cytometer', /流式细胞|细胞活率|细胞凋亡|细胞实验|elisa/i, '请汇总对照设置、分组结果和异常数据。'),
      step('imaging', '显微成像', '荧光显微镜', 'microscope', /显微|荧光成像|病理切片|免疫荧光/i, '请说明成像条件、主要发现和需要重拍的样本。'),
      step('assay', '理化分析', '液相色谱仪', 'hplc', /hplc|色谱|溶出|含量测定|理化分析|杂质分析/i, '请汇总检测方法、结果和超出标准的项目。'),
      step('pk', '药代药理', '离心机与质谱仪', 'centrifuge', /药代|药效|药理|毒理|临床前|质谱|\bpk\b/i, '请汇总剂量分组、关键参数和安全性信号。'),
      step('sample', '样本管理', '超低温冰箱', 'freezer', /样本库|生物样本|样本管理|冻存|样品入库/i, '请核对样本数量、存放位置和缺失记录。'),
    ],
  },
  {
    id: 'clinical',
    name: '临床注册',
    color: '#4a90e8',
    outfit: 'scrub',
    steps: [
      step('protocol', '方案设计', '方案看板', 'board', /临床方案|试验方案|临床试验设计|入排标准/i, '请列出研究终点、入排标准和待定问题。'),
      step('enroll', '受试者入组', '随访床位', 'bed', /受试者|入组|知情同意|患者招募/i, '请汇总入组进度、脱落情况和招募障碍。'),
      step('monitor', '中心监查', '研究中心地图', 'map', /监查|研究中心|临床中心|\bcra\b/i, '请按研究中心列出进度、偏离和待关闭问题。'),
      step('safety', '药物警戒', '安全警示塔', 'beacon', /药物警戒|不良反应|不良事件|\bsae\b/i, '请列出安全性事件、上报时限和待处理事项。'),
      step('stats', '数据统计', '统计分析屏', 'chart', /生物统计|统计分析计划|揭盲|临床数据|\bedc\b/i, '请说明分析集、主要终点结果和缺失数据处理。'),
      step('filing', '注册申报', '申报资料柜', 'archive', /注册申报|申报资料|药监|nmpa|\bfda\b|\bctd\b|\bnda\b/i, '请列出申报资料清单、缺口和补充材料要求。'),
    ],
  },
  {
    id: 'production',
    name: '生产质控',
    color: '#f0a52e',
    outfit: 'clean',
    steps: [
      step('upstream', '细胞发酵', '生物反应器', 'bioreactor', /发酵|生物反应器|上游工艺|工艺放大/i, '请汇总批次参数、表达量和工艺偏差。'),
      step('purify', '分离纯化', '层析柱', 'column', /纯化|层析|下游工艺|超滤/i, '请汇总各步回收率、纯度和偏差。'),
      step('fill', '制剂灌装', '灌装线', 'filler', /灌装|制剂|冻干|片剂/i, '请汇总灌装批次、装量差异和停机原因。'),
      step('pack', '包装赋码', '包装机', 'packer', /赋码|药品包装|贴标|追溯码/i, '请核对包装数量、追溯码和不合格品。'),
      step('qc', '质量检验', '灯检机', 'inspector', /质量检验|质检|灯检|批检|\bgmp\b|无菌检查/i, '请列出检验项目、结果和未关闭的偏差。'),
      step('release', '放行入库', '冷库货架', 'shelf', /批放行|放行|稳定性试验|成品入库/i, '请列出放行条件、批记录缺口和库存状态。'),
    ],
  },
  {
    id: 'market',
    name: '市场销售',
    color: '#ee6c72',
    outfit: '',
    steps: [
      step('access', '市场准入', '准入看板', 'board', /市场准入|医保|药品定价|集采|药物经济学/i, '请汇总准入进度、价格依据和谈判风险。'),
      step('academic', '学术推广', '学术讲台', 'podium', /学术推广|学术会议|医学事务|\bkol\b/i, '请汇总活动安排、材料状态和合规审核意见。'),
      step('channel', '渠道管理', '渠道地图', 'map', /经销商|渠道管理|医院覆盖|药店/i, '请按区域汇总覆盖情况、库存和渠道问题。'),
      step('sales', '销售跟进', '业绩大屏', 'chart', /销售|业绩|回款|客户拜访/i, '请汇总目标完成率、重点客户和下一步动作。'),
      step('supply', '冷链配送', '冷链车', 'truck', /冷链|药品配送|药品物流/i, '请列出在途批次、温度异常和延误风险。'),
      step('service', '患者服务', '服务热线台', 'hotline', /患者服务|医学热线|用药咨询|患者援助/i, '请汇总高频问题、投诉和需要上报的情况。'),
    ],
  },
];

export const steps = departments.flatMap((dept) => dept.steps.map((s, seat) => ({ ...s, dept, seat })));
const byId = new Map(steps.map((s) => [s.id, s]));
export const findStep = (id) => byId.get(id);

// 归位顺序：单个会话的安排、同项目的安排、会话名关键词、项目名关键词。
export function locate(agent, rules = {}) {
  const own = rules['s:' + agent.id];
  if (own === 'pool') return { by: '你把这个会话放在了待分配' };
  if (byId.has(own)) return { step: byId.get(own), by: '你为这个会话指定' };
  const shared = byId.get(rules['p:' + agent.project]);
  if (shared) return { step: shared, by: '按项目「' + agent.project + '」的安排' };
  for (const [text, label] of [
    [agent.name, '会话名'],
    [agent.project, '项目名'],
  ])
    for (const s of steps) {
      const hit = s.words.exec(text || '');
      if (hit) return { step: s, by: label + '包含「' + hit[0] + '」' };
    }
  return { by: '没有识别到医药环节' };
}

// 每个环节一个工位。同一环节有多个会话时，依次排到后面的房间。
export function seating(list, dept, rules) {
  const queues = dept.steps.map((s) => list.filter((a) => locate(a, rules).step?.id === s.id));
  const pages = Math.max(1, ...queues.map((q) => q.length));
  return { queues, pages, page: (n) => queues.map((q) => q[n] || null) };
}

export const nextStep = (id) => steps[steps.findIndex((s) => s.id === id) + 1];

// [环节, 姓名, 状态, 提问, 回复]，全部为虚构内容。
export const samples = [
  ['target', '自免靶点证据梳理', 'running', '整理三个候选靶点的证据。', '已整理两个候选靶点的遗传学证据，正在核对第三个的组织表达。'],
  ['design', '先导分子第二轮优化', 'running', '改进溶解度。', '已提出 12 个修改方案，正在比较溶解度与活性的取舍。'],
  ['synth', '中间体路线比较', 'waiting', '比较两条合成路线。', '路线一步骤少，路线二原料更易采购。需要你决定优先哪一条。'],
  ['screen', '激酶活性初筛', 'running', '分析初筛数据。', '已处理 8 块孔板，其中 1 块对照异常，建议复测。'],
  ['structure', '复合物结构分析', 'idle', '检查结合口袋。', '口袋区域清晰，外侧环区分辨率较低，结论需要谨慎使用。'],
  ['compute', '结合自由能估算', 'error', '计算前十个分子。', '第 7 个分子的模拟没有收敛，任务已停止。'],
  ['design', '抗体人源化设计', 'idle', '给出人源化方案。', '已给出三个版本，并标注了需要回复突变的位置。'],
  ['cell', '稳转细胞株培养', 'running', '跟踪培养记录。', '第 6 代活率稳定，正在核对培养基批号。'],
  ['flow', '细胞凋亡数据分析', 'waiting', '设门并汇总结果。', '两种设门方式结论不同，需要你确认采用哪一种。'],
  ['imaging', '荧光图像计数', 'running', '统计阳性细胞。', '已完成 40 张图像，6 张失焦图像已单独列出。'],
  ['assay', '含量测定方法验证', 'running', '汇总方法验证数据。', '线性和精密度已完成，正在整理耐用性结果。'],
  ['pk', '大鼠药代参数汇总', 'idle', '汇总药代参数。', '三个剂量组的参数已汇总，高剂量组个体差异较大。'],
  ['sample', '样本库位置核对', 'running', '核对样本位置。', '已核对两层冻存架，发现 3 条位置记录缺失。'],
  ['protocol', '二期方案草案', 'waiting', '起草方案要点。', '主要终点有两个备选，需要你和医学负责人确认。'],
  ['enroll', '入组进度跟踪', 'running', '汇总入组情况。', '入组进度略慢于计划，主要受筛选失败影响。'],
  ['monitor', '中心问题清单', 'running', '整理监查问题。', '已按中心归类，正在标注超过期限的问题。'],
  ['safety', '安全性事件复核', 'error', '复核事件编码。', '有 2 条记录缺少发生日期，无法继续编码。'],
  ['filing', '申报资料缺口检查', 'running', '检查资料完整性。', '质量部分已检查完，正在检查非临床部分。'],
  ['upstream', '反应器批次分析', 'running', '比较三个批次。', '第三批溶氧波动较大，正在比对补料时间。'],
  ['purify', '层析收率改进', 'idle', '分析收率下降原因。', '推断与上样量偏高有关，建议先做小试确认。'],
  ['fill', '灌装停机分析', 'running', '分析停机记录。', '停机集中在换瓶阶段，正在统计每次时长。'],
  ['pack', '追溯码核对', 'running', '核对赋码记录。', '已核对 5 个批次，暂未发现重复码。'],
  ['qc', '偏差调查报告', 'waiting', '起草调查报告。', '根因分析已完成，需要你确认纠正措施。'],
  ['release', '批记录审核', 'running', '检查放行资料。', '批记录已审核 80%，仍缺一份环境监测记录。'],
  ['access', '准入材料准备', 'running', '准备价值材料。', '疗效部分已完成，正在补充经济学证据。'],
  ['academic', '学术会议讲稿', 'waiting', '修改讲稿。', '讲稿已更新，等待你确认是否送合规审核。'],
  ['channel', '区域覆盖分析', 'idle', '分析覆盖缺口。', '华东覆盖较好，西南缺口最大。'],
  ['sales', '季度业绩复盘', 'running', '分析季度业绩。', '正在按产品和区域拆分目标完成率。'],
  ['supply', '冷链温度异常排查', 'error', '排查温度记录。', '一条运输记录中断，暂时无法判断是否超温。'],
  ['service', '患者咨询归类', 'running', '归类咨询问题。', '已归类 200 条咨询，用药时间类问题最多。'],
].map(([stage, name, status, q, preview], i) => ({
  id: 'bio' + i,
  name,
  stage,
  status,
  preview,
  project: '示范生物医药',
  provider: findStep(stage).name,
  messages: [
    { role: 'user', text: q },
    { role: 'assistant', text: preview },
  ],
}));
export const sampleRules = () => Object.fromEntries(samples.map((a) => ['s:' + a.id, a.stage]));
