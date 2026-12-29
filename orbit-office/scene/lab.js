// 生物医药场景的房间。五个部门共用平面布局，设备、主色和陈列不同。
import * as T from 'three';
import { machine } from './machines.js';
import {
  PI,
  sin,
  cos,
  tau,
  ink,
  box,
  ball,
  cyl,
  canvas,
  panel,
  group,
  chair,
  plant,
  shade,
  text,
  station,
} from './kit.js';

const white = 0xf4f8f8,
  steel = 0xaebcc2,
  pale = 0xdde8e9;
const stateColors = { error: '#ff6f77', waiting: '#ffb64d', running: '#37dfa6', idle: '#9db3bf', closed: '#7d909b' };
const seatX = (i) => ((i % 3) - 1) * 4.68 - 0.6,
  seatZ = (i) => (i < 3 ? -0.72 : 2.96);

const showcase = {
  // DNA 双螺旋
  discovery(p, m) {
    cyl(p, white, 1.2, 0.2, -4.3, 1.02, 0.4, 1.12);
    cyl(p, 0x14b8a0, 1.2, 0.42, -4.3, 0.92, 0.05);
    const dna = group(m, 1.2, 0.6, -4.3);
    for (let i = 0; i < 21; i++) {
      const a = i * 0.47,
        y = i * 0.128,
        rung = group(dna, 0, y, 0);
      rung.rotation.y = a;
      box(rung, [0x5be38a, 0x5aa8ff, 0xffd84a, 0xff6b6b][i % 4], 0.27, 0, 0, 0.52, 0.045, 0.045);
      box(rung, [0x5aa8ff, 0x5be38a, 0xff6b6b, 0xffd84a][i % 4], -0.27, 0, 0, 0.52, 0.045, 0.045);
      ball(rung, 0x20bda6, 0.56, 0, 0, 0.115);
      ball(rung, 0x4c8fe0, -0.56, 0, 0, 0.115);
    }
    plant(p, 4, 0, -5, 1.2, white);
    plant(p, 6.6, 0, -5, 1.2, white);
    return (t) => (dna.rotation.y = t * 0.35);
  },
  // 试剂冷柜和摇床
  testing(p, m) {
    for (let i = 0; i < 4; i++) {
      const x = 3.35 + i * 1.02;
      box(p, white, x, 1.08, -4.7, 0.96, 2.08, 0.86, 0.04);
      box(p, 0x29404e, x, 1.14, -4.25, 0.8, 1.66, 0.03);
      for (let r = 0; r < 4; r++) {
        box(p, steel, x, 0.46 + r * 0.4, -4.22, 0.76, 0.03, 0.05);
        for (let k = 0; k < 6; k++)
          cyl(p, [0x8b7cf0, 0xf08fb0, 0x58a9ee, 0xf4c04d][(k * 3 + r + i) % 4], x - 0.31 + k * 0.124, 0.56 + r * 0.4, -4.2, 0.042, 0.17);
      }
    }
    box(p, white, 4.9, 0.44, -3.02, 2.3, 0.88, 0.8, 0.05);
    const tray = group(m, 4.9, 0.95, -3.02);
    box(tray, steel, 0, 0, 0, 2, 0.05, 0.62, 0.02);
    for (let i = 0; i < 5; i++) {
      cyl(tray, [0xf08fb0, 0xffc66d, 0x8b7cf0][i % 3], -0.76 + i * 0.38, 0.13, 0, 0.05, 0.2, 0.15);
      cyl(tray, white, -0.76 + i * 0.38, 0.27, 0, 0.055, 0.1);
    }
    return (t) => tray.position.set(4.9 + 0.05 * cos(t * 7), 0.95, -3.02 + 0.05 * sin(t * 7));
  },
  // 随访病房
  clinical(p) {
    for (const x of [3.7, 6.2]) {
      box(p, steel, x, 0.42, -4.2, 1.16, 0.12, 2.1, 0.03);
      box(p, white, x, 0.58, -4.2, 1.1, 0.22, 2.02, 0.08);
      box(p, 0x7fb6ec, x, 0.66, -3.86, 1.16, 0.14, 1.34, 0.05);
      box(p, white, x, 0.75, -4.94, 0.76, 0.14, 0.4, 0.06);
      box(p, steel, x, 0.8, -5.25, 1.16, 0.8, 0.06, 0.02);
      box(p, white, x + 0.92, 0.38, -4.95, 0.46, 0.76, 0.46, 0.04);
      box(p, ink, x + 0.92, 1, -4.95, 0.42, 0.34, 0.06, 0.02);
    }
    for (let i = 0; i < 12; i++) box(p, i % 2 ? 0xb8dcef : 0xcbe7f4, 4.96, 1.12, -5.3 + i * 0.17, 0.05, 1.9, 0.17, 0.02);
    box(p, steel, 4.96, 2.1, -4.36, 0.05, 0.05, 2.2);
  },
  // 不锈钢储罐和管道
  production(p, m) {
    for (let i = 0; i < 3; i++) {
      const x = 3.3 + i * 1.62;
      for (const s of [-0.38, 0.38]) box(p, steel, x + s, 0.2, -4.4, 0.08, 0.4, 0.08);
      cyl(p, 0xc7d2d6, x, 1.24, -4.4, 0.62, 1.7);
      ball(p, 0xc7d2d6, x, 2.09, -4.4, 0.62, 0.24, 0.62);
      ball(p, 0xc7d2d6, x, 0.4, -4.4, 0.62, 0.2, 0.62);
      cyl(p, 0xf0a52e, x, 1.72, -4.4, 0.63, 0.09);
      cyl(p, steel, x, 2.45, -4.4, 0.06, 0.4);
      cyl(p, ink, x, 1.24, -3.79, 0.15, 0.05).rotation.x = PI / 2;
    }
    box(p, steel, 4.92, 2.64, -4.4, 3.5, 0.1, 0.1);
    const pulses = [0, 1, 2].map(() => ball(m, new T.MeshBasicMaterial({ color: 0xffc65c }), 0, 2.64, -4.4, 0.085));
    return (t) => pulses.forEach((o, i) => (o.position.x = 3.2 + (((t * 0.22 + i / 3) % 1) * 3.45)));
  },
  // 产品陈列
  market(p, m) {
    box(p, white, 5, 1.05, -5.1, 4.5, 2.1, 0.2, 0.03);
    for (let r = 0; r < 3; r++) {
      box(p, 0xe8b27d, 5, 0.36 + r * 0.62, -4.84, 4.3, 0.06, 0.5, 0.02);
      for (let i = 0; i < 10; i++) {
        const c = [0xee6c72, 0x58a9ee, 0x4fc98d, 0xf4c04d][(i + r) % 4];
        box(p, white, 3.1 + i * 0.42, 0.56 + r * 0.62, -4.82, 0.3, 0.34, 0.22, 0.01);
        box(p, c, 3.1 + i * 0.42, 0.54 + r * 0.62, -4.705, 0.3, 0.12, 0.01);
      }
    }
    cyl(p, white, 5, 0.42, -3.1, 0.62, 0.84, 0.72);
    const pill = group(m, 5, 1.32, -3.1);
    pill.rotation.z = 0.6;
    cyl(pill, 0xee6c72, 0, 0.18, 0, 0.2, 0.36);
    ball(pill, 0xee6c72, 0, 0.36, 0, 0.2);
    cyl(pill, white, 0, -0.18, 0, 0.2, 0.36);
    ball(pill, white, 0, -0.36, 0, 0.2);
    return (t) => (pill.rotation.y = t * 0.6);
  },
};

function floorPlan(dept) {
  return canvas(2048, 1536, (g) => {
    g.fillStyle = '#e3eceb';
    g.fillRect(0, 0, 2048, 1536);
    g.strokeStyle = '#d0dddd';
    g.lineWidth = 2;
    for (let i = 0; i <= 16; i++) g.strokeRect(i * 128, -2, 128, 1540);
    for (let i = 0; i <= 12; i++) g.strokeRect(-2, i * 128, 2052, 128);
    const X = (x) => (x + 8) * 128,
      Z = (z) => (z + 6) * 128;
    // 流程线：第一排从左到右，再转到第二排。
    g.strokeStyle = dept.color;
    g.lineWidth = 13;
    g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(X(seatX(0)), Z(1.18));
    g.lineTo(X(7.35), Z(1.18));
    g.lineTo(X(7.35), Z(2.05));
    g.lineTo(X(-7.35), Z(2.05));
    g.lineTo(X(-7.35), Z(4.94));
    g.lineTo(X(seatX(5) + 1.6), Z(4.94));
    g.stroke();
    dept.steps.forEach((s, i) => {
      const x = X(seatX(i)),
        z = Z(i < 3 ? 1.18 : 4.94);
      g.fillStyle = dept.color;
      g.beginPath();
      g.roundRect(x - 168, z - 38, 336, 76, 22);
      g.fill();
      text(g, i + 1 + '  ' + s.name, x - 138, z + 17, 47, '#ffffff', 750);
    });
  });
}

function wallScreen(dept) {
  const m = canvas(1120, 540, () => {});
  return {
    m,
    draw(title, info, rows = []) {
      const g = m.map.image.getContext('2d');
      g.fillStyle = '#10303a';
      g.fillRect(0, 0, 1120, 540);
      g.fillStyle = dept.color;
      g.fillRect(0, 0, 1120, 14);
      text(g, dept.name, 48, 92, 58, '#ffffff', 750);
      text(g, title.slice(0, 16), 330, 88, 32, '#a9c8cf');
      rows.forEach((r, i) => {
        const x = 48 + (i % 2) * 526,
          y = 134 + (i >> 1) * 126;
        g.fillStyle = '#1b4550';
        g.beginPath();
        g.roundRect(x, y, 498, 104, 16);
        g.fill();
        g.fillStyle = stateColors[r.status] || '#4b6771';
        g.beginPath();
        g.arc(x + 38, y + 52, 13, 0, tau);
        g.fill();
        text(g, dept.steps[i].name, x + 70, y + 66, 39, '#f1fbfa', 650);
        text(g, String(r.count), x + 430, y + 68, 44, r.count ? '#ffffff' : '#5f7f88', 700);
      });
      m.map.needsUpdate = true;
    },
  };
}

export function lab(p, m, dept, blocks) {
  const accent = new T.Color(dept.color).getHex();
  const floor = new T.MeshStandardMaterial({ map: floorPlan(dept).map, roughness: 0.6 });
  panel(p, floor, 0, 0, 0, 16, 12).rotation.x = -PI / 2;
  box(p, steel, 0, -0.24, 0, 16.26, 0.47, 12.26, 0.105);
  box(p, ink, 0, -0.5, 0, 16.12, 0.19, 12.12, 0.085);
  // 背墙与流程大屏
  box(p, white, 0, 2.4, -6, 16.18, 4.8, 0.2);
  box(p, accent, 0, 0.5, -5.88, 16.18, 0.12, 0.05);
  box(p, accent, 0, 4.62, -5.88, 16.18, 0.2, 0.05);
  for (let i = -7; i <= 7; i += 2) box(p, pale, i, 2.5, -5.885, 0.035, 4, 0.02);
  box(p, ink, 4.96, 2.86, -5.8, 5.1, 2.5, 0.14, 0.06);
  const wall = wallScreen(dept);
  panel(p, wall.m, 4.96, 2.86, -5.72, 4.94, 2.38);
  // 评审会议室：玻璃隔断朝工位一侧
  box(p, white, -3.66, 0.733, -3.8, 4.363, 0.12, 1.494, 0.06);
  for (const s of [-1, 1]) box(p, steel, -3.66 + s * 1.51, 0.36, -3.8, 0.12, 0.7, 1.09, 0.03);
  const seats = Array.from({ length: 6 }, (_, i) => {
    const z = i < 3 ? -4.87 : -2.73,
      x = -5.063 + (i % 3) * 1.406,
      yaw = i < 3 ? 0 : PI;
    chair(p, x, z, yaw, accent);
    box(p, i % 2 ? pale : accent, x, 0.805, z + (i < 3 ? 0.68 : -0.68), 0.34, 0.02, 0.24, 0.01);
    return { x, z, yaw };
  });
  const pane = new T.MeshStandardMaterial({ color: 0xbfe3ea, transparent: true, opacity: 0.2, depthWrite: false });
  box(p, pane, -0.72, 1.2, -4.1, 0.05, 2.4, 3.5).castShadow = false;
  box(p, steel, -0.72, 2.42, -4.1, 0.08, 0.06, 3.5);
  box(p, steel, -0.72, 0.03, -4.1, 0.08, 0.06, 3.5);
  const board = canvas(900, 360, (g) => {
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, 900, 360);
    text(g, '项目评审会', 46, 88, 52, dept.color, 750);
    ['进展', '证据', '风险', '决定'].forEach((s, i) => {
      g.fillStyle = '#edf4f4';
      g.fillRect(46 + i * 208, 130, 184, 180);
      text(g, s, 72 + i * 208, 190, 38, '#325261', 650);
    });
  });
  panel(p, board, -3.66, 2.75, -5.86, 3.6, 1.44);
  plant(p, -7.25, 0, -5.19, 1.4, accent);
  blocks.push([-3.66, -3.8, 2.22, 0.778], [-7.25, -5.19, 0.43, 0.43], [-0.72, -4.1, 0.03, 1.75]);
  for (const { x, z } of seats) blocks.push([x, z, 0.34, 0.34]);
  for (const s of [-1, 1]) {
    box(p, pale, s * 8, 0.56, 0, 0.18, 1.13, 12);
    box(p, accent, s * 8, 1.15, 0, 0.22, 0.06, 12.05);
  }
  const show = showcase[dept.id](p, m);
  blocks.push(...(dept.id === 'discovery' ? [[1.2, -4.3, 0.95, 0.95], [4, -5, 0.4, 0.4], [6.6, -5, 0.4, 0.4]] : [[5, -4.2, 2.35, 1.35]]));

  const desks = [],
    machines = [];
  dept.steps.forEach((s, i) => {
    const x = seatX(i),
      z = seatZ(i);
    desks.push(station(p, i, x, z, 0, { top: white, frame: steel, body: pale, color: dept.color }));
    const at = [x + 2.32, 0, z + 0.78];
    shade(p, at[0], at[2], 2, 1.8);
    machines.push(machine(group(p, ...at), group(m, ...at), s.machine));
    blocks.push([at[0], at[2], 0.66, 0.52]);
    const plate = canvas(512, 190, (g) => {
      g.fillStyle = '#143642';
      g.fillRect(0, 0, 512, 190);
      g.fillStyle = dept.color;
      g.fillRect(0, 0, 16, 190);
      text(g, i + 1 + '  ' + s.name, 44, 88, 60, '#ffffff', 750);
      text(g, s.device, 46, 152, 38, '#a9d3d8', 550);
    });
    const front = at[2] - 0.47;
    box(p, ink, at[0], 2.42, front, 1.62, 0.64, 0.05, 0.02);
    for (const side of [0, 1]) panel(p, plate, at[0], 2.42, front + (side ? -0.03 : 0.03), 1.56, 0.58, side * PI);
  });
  return {
    seats,
    desks,
    machines,
    sign: wall.draw,
    update(dt, time, team) {
      show?.(time);
      machines.forEach((run, i) => run(dt, team[i]?.status, time));
    },
  };
}
