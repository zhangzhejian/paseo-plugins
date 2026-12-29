import { createWorld } from './world.js';
import { departments, locate, nextStep, sampleRules, samples, seating } from './pipeline.js';
const $ = (id) => document.getElementById(id),
  el = (tag, cls = '', str = '') => {
    const n = document.createElement(tag);
    n.className = cls;
    n.textContent = str;
    return n;
  };
const icons = {
  cube: 'M12 2 3 7v10l9 5 9-5V7L12 2ZM3 7l9 5 9-5m-9 5v10M8 5l9 5',
  walk: 'M15 5a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3M6 13l1-4 5-2 4 5 4 1m-8-6-2 8 5 2 1 5m-6-7-2 4-4 2',
  group: 'M14 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0M2 21a8 7 0 0 1 16 0M17 5a4 4 0 0 1 0 7m1 3q4 1 4 6',
  refresh: 'M20 4v6h-6M4 20v-6h6M20 10a8.5 8.5 0 0 0-16-1m0 5a8.5 8.5 0 0 0 16 1',
  full: 'M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6',
  layers: 'm2 7 10-5 10 5-10 5Zm0 5 10 5 10-5M2 17l10 5 10-5',
  left: 'm15 6-6 6 6 6',
  right: 'm9 6 6 6-6 6',
  close: 'M6 6l12 12M6 18 18 6',
  reset: 'M12 5a7 7 0 1 1-.01 0M12 2v5m0 10v5M2 12h5m10 0h5M12 11v2',
  list: 'M9 6h12M9 12h12M9 18h12M3 6h1M3 12h1M3 18h1',
  heart: 'M12 21S2 14 2 8a5.2 5.2 0 0 1 10-2 5.2 5.2 0 0 1 10 2c0 6-10 13-10 13Z',
  hammer: 'm4 9 7-7 10 10-7 7zM9 14l-6 6 1 1 6-6',
  flask: 'M9 2h6M10 2v7L4 19a2 2 0 0 0 2 3h12a2 2 0 0 0 2-3L14 9V2M7 15h10',
  send: 'm3 3 19 9-19 9 3-9-3-9Zm3 9h15',
};
function icon(id) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.innerHTML = '<path d="' + icons[id] + '"/>';
  return svg;
}
document.querySelectorAll('[data-i]').forEach((b) => b.prepend(icon(b.dataset.i)));
function button(label, fn, cls = '', i) {
  const b = el('button', cls, label);
  b.onclick = fn;
  if (i) b.prepend(icon(i));
  return b;
}
function dot(status) {
  const d = el('i', 'dot');
  d.style.setProperty('--s', 'var(--' + status + ')');
  return d;
}
const names = { running: '进行中', waiting: '待回复', idle: '空闲', closed: '已关闭', error: '异常' };
const examples = [
  [
    '阿洛',
    '交互设计',
    'running',
    '重做欢迎页，给我两套排版。',
    '新版本已完成首屏布局。正在为窄屏调整标题间距，下一步检查键盘导航。',
  ],
  [
    '小麦',
    '前端开发',
    'waiting',
    '给首页加一个快捷搜索。',
    '快捷搜索已接通。还需要你决定是否显示最近打开的项目。',
  ],
  ['青柠', '数据分析', 'running', '整理本周的使用趋势。', '已清理重复记录，正在按工作日和周末分别汇总。'],
  ['可可', '动效设计', 'idle', '制作新的入场动画。', '已完成三段入场动画，包含减弱动态效果的版本。'],
  ['星野', '质量测试', 'running', '回归测试搜索弹窗。', '已覆盖键盘操作与空结果，接下来会测试网络中断。'],
  ['桃子', '产品策划', 'idle', '整理新手引导。', '引导文案已经精简到三步，等待下一版原型。'],
].map(([name, project, status, q, preview], i) => ({
  name,
  project: '示范工作室',
  status,
  provider: project,
  preview,
  id: 'demo' + i,
  messages: [
    { role: 'user', text: q },
    { role: 'assistant', text: preview },
  ],
}));
let previewTimer, refreshChat;
let demo = false,
  offline = false,
  agents = [],
  project = '',
  bio = false,
  dept = departments[0],
  rules = {},
  demoRules = sampleRules(),
  page = 0,
  team = [],
  mode = 'overview',
  index = -1,
  near = -1,
  drawer = '',
  invited = new Set(),
  world,
  version = 0,
  noticeTimer,
  fetchSeq = 0;
const data = $('content'),
  dialog = document.querySelector('dialog'),
  tags = examples.map((a, i) => {
    const b = button('', () => inspect(i), 'tag');
    $('labels').append(b);
    return b;
  });
const link = new Promise((resolve) => {
  function connect(e) {
    if (e.source !== parent || e.data !== 'orbit:init' || !e.ports[0]) return;
    removeEventListener('message', connect);
    const port = e.ports[0];
    port.onmessage = ({ data }) => {
      const ticket = pending.get(data.seq);
      if (!ticket) return;
      pending.delete(data.seq);
      clearTimeout(ticket.timer);
      if (data.ok) ticket.resolve(data.value);
      else ticket.reject(Error('Paseo 请求失败'));
    };
    resolve(port);
  }
  addEventListener('message', connect);
  parent.postMessage('orbit:ready', '*');
});
const pending = new Map();
let nonce = 0;
async function api(path, payload) {
  const port = await link;
  return new Promise((resolve, reject) => {
    const seq = ++nonce;
    const timer = setTimeout(() => {
      pending.delete(seq);
      reject(Error('请求超时'));
    }, 30000);
    pending.set(seq, { resolve, reject, timer });
    port.postMessage({ seq, path, payload });
  });
}
function toast(str) {
  clearTimeout(noticeTimer);
  $('toast').textContent = str;
  $('toast').hidden = false;
  noticeTimer = setTimeout(() => ($('toast').hidden = true), 3300);
}
function confirmAction(title, body, label, fn) {
  $('question').textContent = title;
  $('body').textContent = body;
  $('confirm').textContent = label;
  $('cancel').onclick = () => dialog.close();
  $('confirm').onclick = () => {
    dialog.close();
    fn();
  };
  dialog.showModal();
  $('cancel').focus();
}
function sorted(list) {
  return list.toSorted(
    (a, b) =>
      ['waiting', 'error', 'running', 'idle', 'closed'].indexOf(a.status) -
      ['waiting', 'error', 'running', 'idle', 'closed'].indexOf(b.status),
  );
}
// dept 为 null 时显示「待分配」：沿用普通办公室，列出未归入环节的会话。
const placeOf = (a) => locate(a, demo ? demoRules : rules);
function inProject() {
  return agents.filter((a) => !project || a.project === project);
}
function rows() {
  const list = inProject();
  return bio ? list.filter((a) => (placeOf(a).step?.dept.id ?? null) === (dept?.id ?? null)) : list;
}
// 当前筛选下的房间：办公室每六个会话一间，部门内按环节入座。
function layout() {
  const list = rows();
  if (bio && dept) return { list, ...seating(list, dept, demo ? demoRules : rules) };
  return {
    list,
    pages: Math.max(1, Math.ceil(list.length / 6)),
    page: (n) => list.slice(n * 6, n * 6 + 6),
  };
}
function goTo(a) {
  if (bio) dept = placeOf(a).step?.dept ?? null;
  const { pages, page: at } = layout();
  for (let n = 0; n < pages; n++) {
    const i = at(n).findIndex((r) => r?.id === a.id);
    if (i < 0) continue;
    pageTo(n);
    return inspect(i);
  }
}
function members() {
  return team.flatMap((a, i) => (a && invited.has(a.id) ? [i] : []));
}
const present = () => team.filter(Boolean);
function display() {
  const { list: all, pages, page: at, queues } = layout();
  page = Math.min(page, pages - 1);
  team = at(page);
  invited = new Set(present().flatMap((a) => (invited.has(a.id) ? [a.id] : [])));
  const proj = project || (demo ? (bio ? '示范生物医药' : '示范工作室') : '全部项目');
  world?.enter(bio ? dept : null);
  paintFlow();
  $('source').lastElementChild.textContent = demo ? '演示' : offline ? '已离线' : 'Paseo';
  $('source').firstElementChild.style.setProperty(
    '--s',
    demo ? 'var(--waiting)' : offline ? 'var(--error)' : 'var(--running)',
  );
  $('project').replaceChildren(icon('layers'), proj);
  $('stats').replaceChildren();
  for (const state of ['running', 'waiting', 'error', 'idle', 'closed']) {
    const count = all.filter((a) => a.status === state).length;

    if (count) {
      const chip = el('span', 'count-chip');
      chip.append(dot(state), count + ' ' + names[state]);
      $('stats').append(chip);
    }
  }
  if (!all.length)
    $('stats').textContent = !bio ? '暂无可用会话' : dept ? '本部门暂无会话，可从待分配安排' : '没有待分配的会话';
  $('page').textContent = '第 ' + (page + 1) + ' / ' + pages + ' 间';
  $('prev').disabled = page === 0;
  $('next').disabled = page === pages - 1;
  tags.forEach((b, i) => {
    const a = team[i];
    b.hidden = !a;
    if (!a) return;
    b.replaceChildren(dot(a.status), el('span', '', a.name), el('small', '', String(i + 1)));
    b.title = (bio && dept ? dept.steps[i].name + ' · ' : '') + a.name + ' · ' + a.project + ' · ' + names[a.status];
  });
  world?.populate(
    team,
    project || (bio ? (dept ? '全部项目' : '待分配') : demo ? '示范工作室' : 'ORBIT'),
    all.length + ' SESSIONS    /    ' + all.filter((a) => a.status === 'running').length + ' LIVE',
    queues?.map((q) => ({ count: q.length, status: sorted(q)[0]?.status })),
  );
  paintMode();
}
// 顶部流程条：各部门的会话数，圆点取最需要关注的状态。
function paintFlow() {
  document.body.classList.toggle('bio', bio);
  $('flow').hidden = !bio;
  $('scene').replaceChildren(icon(bio ? 'cube' : 'flask'), el('span', '', bio ? '普通办公室' : '生物医药'));
  if (!bio) return;
  const all = inProject();
  $('flow').replaceChildren(
    ...[...departments, null].flatMap((d, i) => {
      const list = all.filter((a) => (placeOf(a).step?.dept.id ?? null) === (d?.id ?? null));
      const b = button(
        '',
        () => {
          dept = d;
          save();
          pageTo(0);
        },
        d?.id === dept?.id ? 'active' : '',
      );
      b.append(dot(sorted(list)[0]?.status || 'closed'), d ? d.name : '待分配', el('small', '', String(list.length)));
      if (d) b.style.setProperty('--dept', d.color);
      return i && d ? [el('i', 'arrow', '→'), b] : [b];
    }),
  );
}
async function save() {
  if (demo) return;
  try {
    await api('prefs', { bio, dept: dept?.id ?? '', rules });
  } catch {
    toast('安排未能保存，重新打开后会恢复原样');
  }
}
function toggleScene() {
  bio = !bio;
  save();
  switchView('overview');
  page = 0;
  project = '';
  invited.clear();
  if (demo) agents = [];
  display();
  refresh();
}
// 只改变会话坐在哪个环节，不会给会话发消息。
function assign(a, stage, whole) {
  const book = demo ? demoRules : rules;
  if (whole) {
    for (const row of agents) if (row.project === a.project) delete book['s:' + row.id];
    if (stage === 'pool') delete book['p:' + a.project];
    else book['p:' + a.project] = stage;
  } else book['s:' + a.id] = stage;
  save();
  goTo(a);
  const s = placeOf(a).step;
  toast(s ? '已安排到 ' + s.dept.name + ' · ' + s.name : '已移到待分配');
}
function stagePicker(a) {
  const { step, by } = placeOf(a),
    wrap = el('div', 'stage'),
    line = el('div', 'row'),
    choice = el('select'),
    after = step && nextStep(step.id);
  choice.ariaLabel = '所在环节';
  choice.add(new Option('待分配', 'pool'));
  for (const d of departments) {
    const g = el('optgroup');
    g.label = d.name;
    for (const s of d.steps) g.append(new Option(s.name + ' · ' + s.device, s.id));
    choice.append(g);
  }
  choice.value = step?.id || 'pool';
  choice.onchange = () => assign(a, choice.value, false);
  line.append(choice);
  if (after) line.append(button('转到' + after.name, () => assign(a, after.id, false), 'next', 'right'));
  const same = button('同项目会话都放到这个环节', () =>
    confirmAction(
      '安排整个项目？',
      '项目「' + a.project + '」现有和以后新开的会话都会归入「' + step.name + '」。之前的单独安排会被替换。不会给会话发消息。',
      '确认安排',
      () => assign(a, step.id, true),
    ),
  );
  same.className = 'link';
  wrap.append(line, el('small', 'sub', by + '。调整环节只改变座位，不会给会话发消息。'));
  if (step) wrap.append(same);
  return wrap;
}
function paintMode() {
  document.body.classList.toggle('open', !!drawer);
  for (const m of ['overview', 'walk', 'meeting']) $(m).classList.toggle('active', mode === m);
  const roam = mode === 'walk',
    meet = mode === 'meeting';
  $('sight').hidden = !roam || !!drawer;
  $('movement').hidden = !roam || !!drawer || !matchMedia('(pointer:coarse)').matches;
  $('tips').innerHTML = roam
    ? '<kbd>W A S D</kbd> 移动 <em></em>拖动转头 <em></em><kbd>E</kbd> 查看 <em></em><kbd>空格</kbd> 敲一下'
    : meet
      ? '点击成员查看工作 <em></em><kbd>Esc</kbd> 散会'
      : '拖动旋转 <em></em>滚轮缩放 <em></em>点击工位查看工作';
  $('meetBar').hidden = !meet || !!drawer;
  if (meet)
    $('meetBar').replaceChildren(
      '参会 ' + members().length + ' 人',
      button('查看汇报', report, 'primary'),
      button('散会', () => switchView('overview')),
    );
  world?.setView(mode, index, members());
}
function close() {
  clearInterval(refreshChat);
  version++;
  drawer = '';
  index = -1;
  $('drawer').hidden = true;
  data.replaceChildren();
  paintMode();
}
function switchView(next) {
  if (next === 'meeting' && !present().length) return toast('本房间暂无会话');
  if (next === 'meeting' && !members().length) invited = new Set(present().map((a) => a.id));
  if (mode === 'meeting' && next !== 'meeting') invited.clear();
  mode = next;
  close();
}
function pageTo(n) {
  switchView('overview');
  page = n;
  invited.clear();
  display();
}
function panel(type, title) {
  clearInterval(refreshChat);
  version++;
  drawer = type;
  world?.stop();
  $('drawer').hidden = false;
  $('drawer').classList.toggle('wide', type !== 'desk');
  $('title').textContent = title;
  data.replaceChildren();
  paintMode();
  return version;
}
async function refresh(manual = false) {
  const seq = ++fetchSeq;
  try {
    const list = demo ? (bio ? samples : examples) : sorted(await api('agents'));
    if (seq !== fetchSeq || drawer || mode === 'meeting') return;
    offline = false;
    $('notice').hidden = !!list.length;
    if (!world) {
      $('notice').hidden = false;
      $('notice').textContent = '请开启浏览器图形加速。会话目录仍可使用。';
    } else if (!list.length) $('notice').textContent = 'Paseo 暂无会话，点击右上角切换演示。';
    if (agents.length && !manual) {
      // Keep seats stable while the user is looking around.
      const byId = new Map(list.map((a) => [a.id, a]));
      for (const a of agents)
        if (a.preview && byId.get(a.id)?.updated === a.updated) byId.get(a.id).preview = a.preview;
      const stable = agents.map((a) => byId.get(a.id)).filter(Boolean),
        old = new Set(agents.map((a) => a.id));
      agents = stable.concat(list.filter((a) => !old.has(a.id)));
    } else agents = list;
    if (project && !inProject().length) project = '';
    display();
    if (manual) toast(demo ? '演示数据已刷新' : '已同步 ' + list.length + ' 个会话');
  } catch {
    if (seq !== fetchSeq) return;
    offline = true;
    $('notice').hidden = false;
    $('notice').textContent = agents.length
      ? '连接中断，显示上次同步的数据'
      : '无法连接 Paseo，点击右上角可进入演示';
    display();
  }
}
function directory(filter = false) {
  if (drawer) close();
  panel('directory', '会话目录 · ' + agents.length);
  const input = el('input');
  input.placeholder = '搜索会话、项目或模型提供方';
  input.type = 'search';
  const group = el('select'),
    state = el('select'),
    filters = el('div', 'row'),
    list = el('div', 'list');
  group.ariaLabel = '项目';
  state.ariaLabel = '状态';
  group.add(new Option('全部项目', ''));
  for (const p of new Set(agents.map((a) => a.project))) group.add(new Option(p, p));
  group.value = project;
  state.add(new Option('全部状态', ''));
  for (const [k, v] of Object.entries(names)) state.add(new Option(v, k));
  const choose = button(
    '进入所选项目',
    () => {
      project = group.value;
      pageTo(0);
    },
    'primary',
    'layers',
  );
  filters.append(group, state);
  data.append(input, filters, choose, list);
  function render() {
    list.replaceChildren();
    const term = input.value.trim().toLowerCase();
    for (const a of agents) {
      if (
        (group.value && group.value !== a.project) ||
        (state.value && a.status !== state.value) ||
        ![a.name, a.project, a.provider].join(' ').toLowerCase().includes(term)
      )
        continue;
      const b = button(
        '',
        () => {
          project = group.value;
          goTo(a);
        },
        'item',
      );
      const label = el('div', '', a.name);
      label.append(
        el(
          'small',
          '',
          [bio && (placeOf(a).step?.name || '待分配'), a.project, a.provider, names[a.status], stamp(a)].filter(Boolean).join(' · ')),
      );
      b.append(dot(a.status), label, icon('right'));
      list.append(b);
    }
    if (!list.childElementCount) list.append(el('p', 'sub', '没有匹配的会话'));
  }
  input.oninput = group.onchange = state.onchange = render;
  render();
  (filter ? group : input).focus();
}
function stamp(a) {
  return a.updated
    ? new Date(a.updated).toLocaleString('zh-CN', {
        month: 'numeric',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '';
}
async function messages(a) {
  if (demo) return a.messages;
  return (await api('read/' + a.id)).messages;
}
function inspect(i, compose = false) {
  if (!team[i] || (mode === 'meeting' && !members().includes(i))) return;
  index = i;
  const a = team[i],
    v = panel('desk', (bio && dept ? dept.steps[i].name + ' · ' + dept.steps[i].device : '工位 0' + (i + 1)) + (demo ? ' · 演示' : ' · Paseo'));
  const title = el('h2', '', a.name),
    meta = el('div', 'sub', [a.project, a.provider, stamp(a)].filter(Boolean).join('  /  '));
  const label = el('div', 'row');
  label.append(dot(a.status), names[a.status], meta);
  const log = el('div', 'log', '正在读取最近对话…'),
    actions = el('div', 'row react');
  const invite = button('', () => {
    if (invited.has(a.id)) invited.delete(a.id);
    else invited.add(a.id);
    note();
    toast(invited.size ? '已选 ' + invited.size + ' 人，点击「会议」入座' : '已取消邀请');
  });
  function note() {
    invite.textContent = invited.has(a.id) ? '已邀请 ✓' : '邀入会议';
    invite.prepend(icon('group'));
  }
  note();
  const react = (kind) => feedback(i, kind);
  actions.append(
    button('表扬', () => react('praise'), '', 'heart'),
    button('敲一下', () => react('bonk'), '', 'hammer'),
  );

  if (mode !== 'meeting') actions.append(invite);
  if (!demo) {
    const full = button(
      '查看原对话',
      async () => {
        try {
          await api('chat/' + a.id);
        } catch {
          toast('无法打开原对话，请刷新会话列表。');
        }
      },
      'chat-open',
    );
    full.prepend(icon('list'));
    title.append(full);
  }

  const shortcuts = el('div', 'row quick');
  const stage = bio && placeOf(a).step;
  const presets = [
    ...(stage ? [['问' + stage.name, stage.ask]] : []),
    ['问进度', '请简述当前进度、已完成的成果和下一步。'],
    ['查阻塞', '目前有什么阻塞？需要我做哪些决定？'],
    ['看成果', '请列出本次交付成果、验证结果以及未验证的地方。'],
  ];
  const input = el('textarea');
  for (const [title, question] of presets)
    shortcuts.append(
      button(title, () => {
        input.value = question;
        input.focus();
      }),
    );
  input.rows = 2;
  input.maxLength = 3000;
  input.placeholder = demo ? '试试输入「进度」或「阻塞」' : '给这个会话下达指令…';
  const bottom = el('div', 'row'),
    send = button(demo ? '模拟发送' : '发送指令', submit, 'primary', 'send');
  bottom.append(
    el('small', 'sub', demo ? '模拟对话，仅本页有效。' : '表扬和敲击仅有动画。发送会调用当前智能体。'),
    send,
  );
  data.append(title, label, ...(bio && mode !== 'meeting' ? [stagePicker(a)] : []), actions, log, shortcuts, input, bottom);
  if (compose) input.focus();
  const append = (m) => {
    const item = el('article', m.role);
    item.append(el('small', '', m.role === 'user' ? '你' : demo ? a.name : '最近回复 · 摘录'), m.text);
    log.append(item);
  };
  let reading = false,
    lastSignature = '';
  async function read(auto = false) {
    if (reading) return;
    reading = true;
    try {
      const msgs = await messages(a);
      if (v !== version) return;
      const signature = JSON.stringify(msgs);
      if (lastSignature === signature) return;
      lastSignature = signature;
      const stick = !auto || log.scrollTop + log.clientHeight >= log.scrollHeight - 35,
        scroll = log.scrollTop;
      log.replaceChildren();
      msgs.forEach(append);
      if (!msgs.length) log.textContent = '还没有可显示的对话。';
      const last = msgs.findLast((m) => m.role === 'assistant');
      if (last) {
        if (!demo) a.preview = last.text;
        world?.preview(i, last.text);
      }
      log.scrollTop = stick ? log.scrollHeight : scroll;
    } catch {
      if (v === version && !auto)
        log.replaceChildren(
          '读取失败，请检查 Paseo。',
          button('重试', () => read()),
        );
    } finally {
      reading = false;
    }
  }
  read();
  if (!demo)
    refreshChat = setInterval(() => {
      if (v === version && !document.hidden && !dialog.open) read(true);
    }, 15000);
  function submit() {
    const text = input.value.trim();
    if (!text) return input.focus();
    if (demo) {
      const answer = /阻塞|卡住/.test(text)
        ? a.status === 'waiting'
          ? '还在等你的决定。' + a.preview
          : '目前没有需要你解决的问题。'
        : /进度|成果/.test(text)
          ? a.preview
          : '演示指令已记下。切换到 Paseo 后可以与真实智能体对话。';
      a.messages.push({ role: 'user', text }, { role: 'assistant', text: answer });
      input.value = '';
      read();
      return;
    }
    confirmAction(
      '发送给「' + a.name + '」？',
      a.project +
        ' · ' +
        a.id.slice(0, 8) +
        '\n\n' +
        text +
        '\n\n运行中的任务会排队，空闲会话可能立即执行。沿用该会话的权限并可能产生模型费用。',
      '确认发送',
      async () => {
        send.disabled = true;
        input.disabled = true;
        try {
          const r = await api('send/' + a.id, { text, confirm: a.id });
          if (!r.ok) throw Error();
          toast('Paseo 已接收指令');
          input.value = '';
          if (v === version) read(true);
        } catch {
          toast('无法确认投递，请先到 Paseo 核对，避免重复发送。');
        } finally {
          send.disabled = false;
          input.disabled = false;
        }
      },
    );
  }
}
async function report() {
  index = -1;
  const v = panel('report', '会议 · 最新汇报');
  data.append(el('p', 'sub', '读取参会者最近一次回复，点击姓名查看完整上下文。不会发送指令。'));
  const tasks = members().map((i) => {
    const a = team[i],
      card = el('div', 'report'),
      p = el('p', '', '正在读取…');
    const b = button(a.name, () => inspect(i), 'item');
    b.prepend(dot(a.status));
    card.append(b, el('small', 'sub', a.project + '  ·  ' + names[a.status]), p);
    data.append(card);
    return async () => {
      try {
        const m = await messages(a);
        p.textContent = m.findLast((row) => row.role === 'assistant')?.text || '暂无回复。';
      } catch {
        p.textContent = '读取失败，请在工位重试。';
      }
    };
  });
  async function pull() {
    while (v === version && tasks.length) await tasks.shift()();
  }
  await Promise.all([pull(), pull()]);
}
$('source').onclick = () =>
  confirmAction(
    demo ? '切换到当前主机？' : '切换到演示办公室？',
    demo
      ? '将显示当前主机的项目、会话名和状态。进入工位、在工位附近停留或查看会议汇报时会读取最近对话。'
      : '使用六个虚构会话体验办公室。演示操作不会影响你的真实任务。',
    '切换',
    () => {
      demo = !demo;
      demoRules = sampleRules();

      switchView('overview');
      agents = [];
      page = 0;
      project = '';
      invited.clear();
      display();
      refresh();
    },
  );
$('scene').onclick = toggleScene;
$('close').onclick = close;
$('project').onclick = () => directory(true);
$('directory').onclick = () => directory();
$('prev').onclick = () => pageTo(page - 1);
$('next').onclick = () => pageTo(page + 1);
$('reset').onclick = () => world?.reset();
$('full').onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    toast('当前浏览器无法全屏');
  }
};
$('refresh').onclick = () => {
  switchView('overview');
  refresh(true);
};
for (const m of ['overview', 'walk', 'meeting']) $(m).onclick = () => switchView(m);
$('near').onclick = () => inspect(near);
function feedback(i, kind) {
  if (!team[i]) return;
  world?.react(i, kind);
  toast(kind === 'praise' ? '感谢认可！  ✦' : '哎哟，我要找人事！');
}
function proximity(i) {
  clearTimeout(previewTimer);
  const a = team[i];
  if (!demo && a && !a.preview)
    previewTimer = setTimeout(async () => {
      if (near !== i || team[i] !== a || drawer || mode !== 'walk') return;
      try {
        const latest = (await messages(a)).findLast((m) => m.role === 'assistant');
        if (latest && team[i] === a) {
          a.preview = latest.text;
          world?.preview(i, a.preview);
        }
      } catch {}
    }, 700);
  near = i;
  $('near').hidden = i < 0;
  if (i >= 0)
    $('near').replaceChildren(
      el('kbd', '', 'E'),
      '查看',
      team[i]?.name.slice(0, 12) || '',
      el('kbd', '', 'F'),
      '对话',
    );
}
for (const b of document.querySelectorAll('[data-key]')) {
  b.onpointerdown = (e) => {
    b.setPointerCapture(e.pointerId);
    world?.key(b.dataset.key, true);
  };
  b.onlostpointercapture = () => world?.key(b.dataset.key, false);
}
window.onkeydown = (e) => {
  if (dialog.open || e.ctrlKey || e.altKey || e.metaKey) return;
  if (e.code === 'Escape') {
    if (drawer) close();
    else switchView('overview');
    return;
  }
  if (drawer || e.repeat) return;
  if (e.code === 'KeyG') directory();
  else if (e.code === 'KeyM') switchView(mode === 'meeting' ? 'overview' : 'meeting');
  else if (e.code === 'Space' && mode === 'walk' && near >= 0) {
    e.preventDefault();
    feedback(near, 'bonk');
  } else if (e.code === 'KeyE' || e.code === 'KeyF') inspect(near, e.code === 'KeyF');
  else if (/^Digit[1-6]$/.test(e.code)) inspect(+e.code.at(-1) - 1);
  else world?.key(e.code, true);
};
window.onkeyup = (e) => world?.key(e.code, false);
window.onblur = () => world?.stop();
try {
  world = createWorld($('world'), tags, inspect, proximity);
} catch (e) {
  console.error(e);
  $('notice').textContent = '请开启浏览器图形加速。会话目录仍可使用。';
  $('notice').hidden = false;
}
$('load').hidden = true;
async function start() {
  try {
    const saved = await api('prefs');
    if (saved) {
      bio = !!saved.bio;
      rules = saved.rules || {};
      dept = saved.dept === '' ? null : departments.find((d) => d.id === saved.dept) || departments[0];
    }
  } catch {}
  refresh();
}
start();
setInterval(() => {
  if (!drawer && !document.hidden && !dialog.open && mode !== 'meeting' && !demo) refresh();
}, 30000);
