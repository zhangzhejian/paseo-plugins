import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeCrew } from './crew.js';
const { PI, sin, cos } = Math,
  V = (...a) => new T.Vector3(...a),
  tau = PI * 2;
const cream = 0xfff3d7,
  oak = 0xe8b27d,
  wood = 0xae6644,
  ink = 0x253445,
  sea = 0x226c68,
  amber = 0xff7138;
const colors = ['#ff773f', '#588df5', '#22b89d', '#ffbb46', '#ae83ee', '#ee6687'];
const mats = new Map(),
  geos = new Map();
function geom(id, create) {
  if (!geos.has(id)) geos.set(id, create());
  return geos.get(id);
}
function mat(c) {
  if (c.isMaterial) return c;
  if (!mats.has(c)) mats.set(c, new T.MeshStandardMaterial({ color: c, roughness: 0.84 }));
  return mats.get(c);
}
function put(p, m, x, y, z) {
  p.add(m);
  m.position.set(x, y, z);
  return m;
}
const group = (p, x = 0, y = 0, z = 0) => put(p, new T.Group(), x, y, z);
function mesh(p, g, c, x, y, z) {
  const o = put(p, new T.Mesh(g, mat(c)), x, y, z);
  o.castShadow = o.receiveShadow = !c.isMeshBasicMaterial;
  return o;
}
function box(p, c, x, y, z, a, b, d, r = 0) {
  const geo = geom([a, b, d, r].join(), () =>
    r ? new RoundedBoxGeometry(a, b, d, 1, r) : new T.BoxGeometry(a, b, d),
  );
  return mesh(p, geo, c, x, y, z);
}
function ball(p, c, x, y, z, a, b = a, d = a) {
  const o = mesh(
    p,
    geom('sphere', () => new T.SphereGeometry(1, 14, 10)),
    c,
    x,
    y,
    z,
  );
  o.scale.set(a, b, d);
  return o;
}
function cyl(p, c, x, y, z, r, h, rb = r) {
  return mesh(
    p,
    geom('c' + [r, h, rb], () => new T.CylinderGeometry(r, rb, h, 24)),
    c,
    x,
    y,
    z,
  );
}
function canvas(w, h, paint) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  paint(ctx);
  const map = new T.CanvasTexture(c);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return new T.MeshBasicMaterial({ map });
}
function panel(p, m, x, y, z, w, h, ry = 0) {
  const o = mesh(p, new T.PlaneGeometry(w, h), m, x, y, z);
  o.rotation.y = ry;
  return o;
}
// Bake static furniture into one vertex-coloured draw per group.
function bake(p) {
  p.updateWorldMatrix(true, true);
  const inv = p.matrixWorld.clone().invert(),
    parts = [],
    old = [];
  p.traverse((o) => {
    if (
      !o.isMesh ||
      !o.material.isMeshStandardMaterial ||
      o.material.map ||
      o.material.vertexColors ||
      o.material.transparent
    )
      return;
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    g.applyMatrix4(new T.Matrix4().multiplyMatrices(inv, o.matrixWorld));
    g.deleteAttribute('uv');
    const arr = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < arr.length; i += 3) o.material.color.toArray(arr, i);
    g.setAttribute('color', new T.BufferAttribute(arr, 3));
    parts.push(g);
    old.push(o);
  });
  if (!parts.length) return;
  const g = mergeGeometries(parts);
  old.forEach((o) => o.removeFromParent());
  parts.forEach((o) => o.dispose());
  mesh(p, g, new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.88 }), 0, 0, 0);
}
function plant(p, x, y, z, s = 1, c = cream) {
  const pot = group(p, x, y, z);
  pot.scale.setScalar(s);
  cyl(pot, c, 0, 0.25, 0, 0.32, 0.5, 0.245);
  cyl(pot, c, 0, 0.47, 0, 0.337, 0.085);
  cyl(pot, 0x644331, 0, 0.515, 0, 0.3, 0.01);
  for (let i = 0; i < 12; i++) {
    const a = i * 2.4,
      b = 0.2 + (i % 4) * 0.26,
      l = 0.42 + (i % 3) * 0.074;
    const branch = group(pot);
    branch.rotation.y = a;
    ball(
      branch,
      [0x318369, 0x6da653, 0x2c6655, 0xa0be5b][i % 4],
      0,
      0.48 + cos(b) * l,
      sin(b) * l,
      0.139,
      l,
      0.075,
    ).rotation.x = b;
  }
}
function chair(p, x, z, yaw, color) {
  const q = group(p, x, 0, z);
  q.rotation.y = yaw;
  cyl(q, ink, 0, 0.275, 0, 0.06, 0.35);
  for (let i = 0; i < 5; i++) {
    const leg = group(q);
    leg.rotation.y = (i * tau) / 5;
    box(leg, ink, 0, 0.13, 0.17, 0.064, 0.052, 0.39, 0.02);
    ball(leg, ink, 0, 0.065, 0.33, 0.057, 0.063, 0.048);
  }
  box(q, ink, 0, 0.416, 0, 0.69, 0.109, 0.65, 0.05);
  box(q, color, 0, 0.47, 0, 0.69, 0.1, 0.64, 0.05);
  box(q, ink, 0, 0.734, -0.328, 0.58, 0.62, 0.126, 0.061).rotation.x = -0.09;
  box(q, color, 0, 0.94, -0.342, 0.704, 0.63, 0.16, 0.077).rotation.x = -0.09;
  for (const a of [-1, 1]) {
    box(q, ink, a * 0.345, 0.58, 0, 0.048, 0.3, 0.067);
    box(q, ink, a * 0.345, 0.727, 0, 0.09, 0.05, 0.36, 0.024);
  }
}
function shade(p, x, z, w, h) {
  const m = new T.MeshBasicMaterial({ map: shade.tex, transparent: true, depthWrite: false, opacity: 0.46 });
  panel(p, m, x, 0.011, z, w, h).rotation.x = -PI / 2;
}
shade.tex = canvas(128, 128, (g) => {
  const a = g.createRadialGradient(64, 64, 2, 64, 64, 64);
  a.addColorStop(0, '#542210bb');
  a.addColorStop(1, '#54221000');
  g.fillStyle = a;
  g.fillRect(0, 0, 128, 128);
}).map;
function text(ctx, str, x, y, size, color, weight = 600) {
  ctx.font = weight + ' ' + size + 'px -apple-system, "PingFang SC",sans-serif';
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}
function lines(ctx, str, x, y, n, w, h, sz, col) {
  let row = '',
    r = 0;
  for (const ch of (str || '').slice(0, 350)) {
    ctx.font = '500 ' + sz + 'px -apple-system,"PingFang SC",sans-serif';
    if (ctx.measureText(row + ch).width > w || ch === '\n') {
      text(ctx, row, x, y + r * h, sz, col, 500);
      r++;
      row = '';
      if (r === n) return;
    }
    if (ch !== '\n') row += ch;
  }
  text(ctx, row, x, y + r * h, sz, col, 500);
}
function screen(p, i) {
  const m = canvas(720, 420, () => {}),
    c = colors[i];
  const pivot = group(p, 0.44, 1.195, 0.956);
  pivot.rotation.y = 0.39;
  box(pivot, ink, 0, 0, 0, 1.134, 0.677, 0.088, 0.039);
  panel(pivot, m, 0, 0, -0.046, 1.074, 0.615, PI);
  // A second readout faces visitors on the aisle.
  panel(pivot, m, 0, 0, 0.046, 1.074, 0.615);
  box(p, ink, 0.44, 0.91, 1, 0.087, 0.28, 0.069, 0.018);
  box(p, ink, 0.44, 0.813, 1, 0.46, 0.042, 0.267, 0.02);
  return (a, msg) => {
    const g = m.map.image.getContext('2d');
    g.fillStyle = '#182434';
    g.fillRect(0, 0, 720, 420);
    g.fillStyle = c;
    g.fillRect(0, 0, 720, 10);
    text(g, '0' + (i + 1) + '   /   ' + (a?.provider || 'ORBIT').toUpperCase(), 34, 68, 30, c, 700);
    text(g, a?.name?.slice(0, 15) || '空闲工位', 34, 143, 42, '#faf8ee');
    lines(g, msg || a?.project || 'STANDBY', 34, 205, 4, 652, 46, 29, '#c7d9eb');
    g.fillStyle = c;
    g.fillRect(35, 385, 86, 7);
    m.map.needsUpdate = true;
  };
}
function station(p, i, x, z, yaw) {
  const q = group(p, x, 0, z);
  q.rotation.y = yaw;
  const c = colors[i];
  shade(q, 0, 0.62, 4, 2.62);
  box(q, oak, 0, 0.736, 0.826, 2.75, 0.117, 1.05, 0.05);
  box(q, wood, 0, 0.681, 0.826, 2.69, 0.038, 1.02, 0.015);
  for (const s of [-1, 1]) {
    box(q, cream, 1.18 * s, 0.344, 0.8, 0.103, 0.688, 0.844, 0.037);
    box(q, ink, 1.18 * s, 0.045, 0.8, 0.142, 0.09, 0.923, 0.034);
  }
  box(q, cream, -0.903, 0.352, 0.818, 0.462, 0.61, 0.76, 0.038);
  for (let k = 0; k < 3; k++) {
    box(q, 0xe3e4d9, -0.903, 0.16 + k * 0.193, 1.204, 0.43, 0.177, 0.036, 0.015);
    box(q, ink, -0.903, 0.171 + k * 0.193, 1.23, 0.139, 0.026, 0.024, 0.009);
  }
  box(q, ink, 0, 0.8, 0.565, 1.375, 0.017, 0.445, 0.008);
  box(q, 0xdfe7e4, 0, 0.82, 0.55, 0.61, 0.032, 0.22, 0.014);
  for (let j = 0; j < 3; j++) box(q, 0x86949a, 0, 0.84, 0.49 + 0.06 * j, 0.548, 0.008, 0.024);
  ball(q, cream, -0.48, 0.835, 0.515, 0.057, 0.037, 0.087);
  cyl(q, c, -0.86, 0.902, 0.74, 0.09, 0.216);
  cyl(q, 0x523028, -0.86, 1.013, 0.74, 0.074, 0.005);
  ball(q, c, -0.949, 0.91, 0.74, 0.059, 0.07, 0.03);
  if (i % 2 === 0) plant(q, 1.2, 0.796, 0.784, 0.317);
  else
    for (let j = 0; j < 3; j++)
      box(q, [sea, cream, c][j], 1.145, 0.831 + j * 0.069, 0.965, 0.31, 0.064, 0.412, 0.014).rotation.y =
        j * 0.12;
  // articulated task lamp
  cyl(q, ink, -1.087, 0.82, 1.123, 0.14, 0.048);
  box(q, ink, -1.087, 1.084, 1.123, 0.038, 0.498, 0.038).rotation.z = -0.18;
  box(q, ink, -0.91, 1.405, 1.123, 0.356, 0.038, 0.043).rotation.z = 0.48;
  cyl(q, c, -0.716, 1.452, 1.123, 0.078, 0.187, 0.161).rotation.z = 0.456;
  ball(q, cream, -0.684, 1.37, 1.123, 0.109, 0.056, 0.109);
  chair(q, 0, 0, 0, c);
  const draw = screen(q, i);
  return { x, z, yaw, draw, desk: q };
}
function office(p, blocks) {
  const floor = canvas(1536, 1152, (g) => {
    for (let i = 0; i < 36; i++) {
      for (let j = -1; j < 6; j++) {
        g.fillStyle = ['#eac198', '#edcba3', '#e6bc92', '#e8c29b', '#efc69e'][(i * 7 + j + 6) % 5];
        const x = j * 288 + (i % 3) * 96;
        g.fillRect(x, i * 32, 288, 32);
        g.fillStyle = '#b573492b';
        g.fillRect(x, i * 32, 287, 1.5);
        g.fillRect(x, i * 32, 1, 32);
        for (let k = 0; k < 4; k++) {
          g.fillStyle = '#ce885415';
          g.fillRect(x + 17 * k, i * 32 + k * 7, 130 + 18 * k, 1.4);
        }
      }
    }
  });
  const floorMat = new T.MeshStandardMaterial({ map: floor.map, roughness: 0.95, color: 0xfff7e9 });
  panel(p, floorMat, 0, 0, 0, 16, 12).rotation.x = -PI / 2;
  box(p, wood, 0, -0.24, 0, 16.26, 0.47, 12.26, 0.105);
  box(p, ink, 0, -0.5, 0, 16.12, 0.19, 12.12, 0.085);
  // floor-to-ceiling windows looking out on a coastal city
  const sky = canvas(2048, 512, (g) => {
    const grad = g.createLinearGradient(0, 0, 0, 512);
    grad.addColorStop(0, '#74c5e8');
    grad.addColorStop(0.66, '#ffe4b9');
    grad.addColorStop(1, '#fff2cb');
    g.fillStyle = grad;
    g.fillRect(0, 0, 2048, 512);
    g.fillStyle = '#fffcdd';
    g.beginPath();
    g.arc(349, 160, 79, 0, tau);
    g.fill();
    for (let i = 0; i < 11; i++) {
      g.fillStyle = '#fffef0bb';
      g.beginPath();
      g.roundRect(i * 209 - 120, 60 + ((i * 73) % 145), 90 + ((i * 53) % 142), 8 + (i % 3) * 6, 16);
      g.fill();
    }
    for (let j = 0; j < 3; j++)
      for (let i = 0; i < 65; i++) {
        const x = i * 41 - 38,
          y = 312 + j * 61 + sin(i * 3.1 + j * 66) * 74 + cos(i * 7) * 43;
        g.fillStyle = ['#a1bdc7', '#719aa9', '#567e8b'][j];
        g.fillRect(x, y, 62, 445);
        for (let w = 0; w < 4; w++)
          for (let k = 0; k < 11; k++) {
            g.fillStyle = (i + k * w) % 4 ? '#fff2c973' : '#fffcde';
            g.fillRect(x + w * 11 + 5, y + 9 + 15 * k, 6, 7);
          }
      }
  });
  panel(p, sky, 0, 2.425, -6.08, 16, 4.84);
  for (let i = -8; i <= 8; i += 2) box(p, ink, i, 2.39, -5.96, 0.109, 4.78, 0.105);
  for (const y of [0.54, 3.81, 4.78]) box(p, ink, 0, y, -5.95, 16.15, 0.093, 0.147);
  box(p, cream, 0, 0.256, -5.94, 16.18, 0.513, 0.23);
  box(p, oak, 0, 0.56, -5.9, 16.18, 0.092, 0.4);
  box(p, sea, 4.41, 2.307, -5.769, 7.23, 4.635, 0.28, 0.049);
  for (let k = 0; k < 7; k++) box(p, 0x429187, 1 + k * 0.129, 2.3, -5.61, 0.061, 4.58, 0.075);
  box(p, ink, 4.96, 2.8, -5.556, 5.05, 2.53, 0.154, 0.067);
  const wall = canvas(1120, 540, () => {});
  panel(p, wall, 4.96, 2.8, -5.471, 4.89, 2.37);
  box(p, oak, 5.01, 0.58, -5.077, 5.25, 1.15, 0.866, 0.07);
  for (let i = 0; i < 5; i++) {
    box(p, cream, 2.947 + i * 1.03, 0.59, -4.636, 0.993, 1, 0.056, 0.019);
    ball(p, wood, 3.29 + i * 1.03, 0.82, -4.59, 0.047);
  }
  for (let k = 0; k < 7; k++)
    box(
      p,
      [amber, ink, sea, cream][k % 4],
      2.75 + k * 0.135,
      1.39,
      -5,
      0.114,
      0.4 + (k % 3) * 0.07,
      0.33,
      0.013,
    );
  plant(p, 7.11, 1.158, -5.01, 0.713, 0xffaa51);
  plant(p, 1.56, 0, -4.62, 1.46);
  blocks.push([5, -5.07, 2.68, 0.51], [1.56, -4.62, 0.46, 0.46]);
  // low acoustic panels on the sides keep the overview unobstructed
  for (let s of [-1, 1]) {
    box(p, 0x8abdb3, s * 8, 0.56, 0, 0.18, 1.13, 12);
    box(p, oak, s * 8, 1.15, 0, 0.22, 0.074, 12.05);
    for (const z of [-1.18, 1.55, 5.04]) {
      plant(p, s * 7.42, 0, z, z === -1.18 ? 1.43 : 1.064, z === 1.55 ? sea : cream);
      shade(p, s * 7.42, z, 1.63, 1.38);
      blocks.push([s * 7.42, z, 0.34, 0.34]);
    }
  }
  // breakout nook
  box(p, 0x26726e, 4.87, 0.008, -3.148, 5.36, 0.014, 2.67, 0.007);
  for (let i = 0; i < 8; i++) box(p, 0x4b9080, 2.47 + i * 0.086, 0.017, -3.14, 0.033, 0.005, 2.43);
  box(p, 0xb76132, 5.11, 0.263, -3.69, 3.48, 0.425, 1.064, 0.139);
  box(p, 0xf18b51, 5.11, 0.773, -4.065, 3.5, 1.01, 0.347, 0.158);
  for (let s of [-1, 1]) {
    box(p, 0xf18b51, 5.11 + s * 1.58, 0.592, -3.68, 0.368, 0.718, 1.05, 0.135);
    box(p, 0xffab69, 5.11 + s * 0.693, 0.529, -3.56, 1.36, 0.247, 0.803, 0.117);
    box(p, s < 0 ? cream : sea, 5.11 + s * 1.04, 0.907, -3.71, 0.55, 0.568, 0.223, 0.106).rotation.z =
      0.23 * s;
  }
  cyl(p, oak, 5.07, 0.487, -2.38, 0.553, 0.087);
  cyl(p, ink, 5.07, 0.239, -2.38, 0.112, 0.469, 0.259);
  plant(p, 5.07, 0.532, -2.38, 0.318);
  blocks.push([5.11, -3.69, 1.76, 0.55], [5.07, -2.38, 0.54, 0.54]);
  // meeting
  box(p, 0x658caa, -3.64, 0.013, -3.801, 6.34, 0.021, 3.48, 0.01);
  for (let i = 0; i < 5; i++) box(p, 0x91b8ca, -6.62 + i * 0.09, 0.026, -3.8, 0.035, 0.005, 3.16);
  box(p, oak, -3.66, 0.733, -3.8, 4.363, 0.143, 1.494, 0.07);
  for (let s of [-1, 1]) box(p, ink, -3.66 + s * 1.51, 0.372, -3.8, 0.136, 0.695, 1.09, 0.039);
  const seats = [];
  for (let i = 0; i < 6; i++) {
    const z = i < 3 ? -4.87 : -2.73,
      x = -5.063 + (i % 3) * 1.406,
      yaw = i < 3 ? 0 : PI;
    chair(p, x, z, yaw, 0x365872);
    seats.push({ x, z, yaw });
    box(p, i % 2 ? cream : sea, x, 0.819, z + (i < 3 ? 0.68 : -0.68), 0.368, 0.024, 0.255, 0.01).rotation.y =
      i * 0.237;
  }
  plant(p, -3.66, 0.809, -3.8, 0.337, amber);
  plant(p, -7.25, 0, -5.19, 1.59);
  blocks.push([-3.66, -3.8, 2.22, 0.778], [-7.25, -5.19, 0.43, 0.43]);
  for (const { x, z } of seats) blocks.push([x, z, 0.34, 0.34]);
  for (let i = 0; i < 3; i++) {
    const x = -5.26 + i * 1.635,
      y = i === 1 ? 3.78 : 3.52;
    cyl(p, ink, x, (y + 4.81) * 0.5, -3.8, 0.019, 4.81 - y);
    cyl(p, amber, x, y, -3.8, 0.122, 0.382, 0.401);
    ball(p, new T.MeshBasicMaterial({ color: 0xfffcd2 }), x, y - 0.187, -3.8, 0.336, 0.098, 0.336);
  }
  return {
    seats,
    sign: (name, count) => {
      const g = wall.map.image.getContext('2d');
      g.fillStyle = '#122c37';
      g.fillRect(0, 0, 1120, 540);
      text(g, 'O R B I T    /    S T U D I O', 67, 95, 32, '#ff9961');
      text(g, name.slice(0, 13), 62, 287, 76, '#fff4d8', 750);
      text(g, count, 70, 451, 39, '#97e6d2');
      g.strokeStyle = '#ec9e68';
      g.lineWidth = 8;
      for (let i = 0; i < 3; i++) {
        g.beginPath();
        g.ellipse(993, 248, 181 + i * 46, 75 + i * 31, -0.83, 0, tau);
        g.stroke();
      }
      g.fillStyle = '#ff864a';
      g.beginPath();
      g.arc(993, 248, 80, 0, tau);
      g.fill();
      wall.map.needsUpdate = true;
    },
  };
}
// The overview is a cutaway. At eye level the missing walls and ceiling return.
function interior(scene) {
  const p = group(scene);
  const glow = new T.MeshBasicMaterial({ color: 0xfffce5 });
  box(p, cream, 0, 4.93, 0, 16.36, 0.2, 12.3);
  for (let i = -3; i <= 3; i++) {
    box(p, 0xcad2cb, i * 2.37, 4.805, 0, 0.035, 0.036, 12);
    box(p, 0xcad2cb, 0, 4.805, i * 1.86, 16, 0.034, 0.031);
  }
  for (let x = -1; x <= 1; x++)
    for (let j = 0; j < 3; j++) {
      box(p, ink, x * 4.72, 4.775, j * 3.67 - 3.68, 1.92, 0.074, 0.408, 0.032);
      box(p, glow, x * 4.72, 4.722, j * 3.67 - 3.68, 1.866, 0.044, 0.366);
    }
  const back = group(p, 0, 0, 6.09);
  back.rotation.y = PI;
  box(back, 0xfff1d5, 0, 2.414, 0, 16, 0.2 + 4.66, 0.175);
  box(back, sea, 0, 0.632, 0.097, 16, 1.264, 0.062);
  box(back, oak, 0, 1.29, 0.132, 16, 0.07, 0.119);
  for (const x of [-2.31, 2.31]) {
    box(back, ink, x, 1.609, 0.115, 1.97, 3.22, 0.078, 0.039);
    box(back, oak, x, 1.565, 0.169, 1.8, 3.13, 0.072);
    box(back, ink, x + 0.63, 1.31, 0.246, 0.083, 0.47, 0.113, 0.041);
    box(back, sea, x, 2.2, 0.22, 1.23, 0.88, 0.02);
    for (let k = 0; k < 5; k++) box(back, 0x4b8f88, x, 1.886 + 0.127 * k, 0.245, 1.11, 0.067, 0.015);
  }
  const logo = canvas(1024, 384, (g) => {
    g.fillStyle = '#1d544f';
    g.fillRect(0, 0, 1024, 384);
    text(g, 'ORBIT', 200, 227, 171, '#fff1de', 850);
    text(g, 'S T U D I O    •    0 1', 327, 310, 37, '#ffb86b');
    g.fillStyle = '#ff763b';
    g.beginPath();
    g.arc(861, 104, 58, 0, tau);
    g.fill();
  });
  panel(back, logo, 0, 2.51, 0.182, 2.26, 0.86);
  for (const s of [-1, 1]) {
    const side = group(p, 8.115 * s, 0, 0);
    side.rotation.y = (-PI / 2) * s;
    box(side, 0xf9eed8, 0, 2.9, 0, 12.3, 4.088, 0.18);
    box(side, sea, 0, 4.55, 0.144, 12.21, 0.291, 0.182);
    for (let j = 0; j < 3; j++) {
      const poster = canvas(480, 560, (g) => {
        const palettes = [
          ['#fbd69d', '#ee7040', '#913d44'],
          ['#fcedcc', '#499783', '#135269'],
          ['#dee3fd', '#a586d9', '#283652'],
        ];
        const [paper, front, base] = palettes[(j + (s > 0 ? 1 : 0)) % 3];
        g.fillStyle = paper;
        g.fillRect(0, 0, 480, 560);
        g.fillStyle = front;
        g.beginPath();
        g.arc(309, 194, 99, 0, tau);
        g.fill();
        for (let k = 0; k < 3; k++) {
          g.fillStyle = [base, front, base][k];
          g.beginPath();
          g.moveTo(0, 159 + k * 80);
          g.quadraticCurveTo(250, 432 + k * 52, 480, 253 + k * 63);
          g.lineTo(480, 560);
          g.lineTo(0, 560);
          g.fill();
        }
        text(g, ['EXPLORE', 'FOCUS', 'CREATE'][j], 29, 520, 57, paper, 800);
      });
      box(side, wood, (j - 1) * 3.68, 2.74, 0.135, 1.89, 2.224, 0.099, 0.032);
      panel(side, poster, (j - 1) * 3.68, 2.74, 0.19, 1.76, 2.08);
    }
  }
  bake(p);
  p.traverse((m) => (m.castShadow = false));
  p.visible = false;
  return p;
}

export function createWorld(view, labels, onSelect, onNear) {
  const renderer = new T.WebGLRenderer({
    canvas: view,
    antialias: true,
    alpha: true,
    powerPreference: 'high-performance',
  });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(42, 1, 0.05, 110);
  const room = group(scene),
    blocks = [],
    { seats, sign } = office(room, blocks);
  const desks = Array.from({ length: 6 }, (_, i) =>
    station(room, i, ((i % 3) - 1) * 4.68, i < 3 ? -0.72 : 2.96, (1 - (i % 3)) * 0.22 - 0.09),
  );
  for (const { x, z, yaw } of desks)
    blocks.push([x, z, 0.37, 0.37], [x + sin(yaw) * 0.83, z + cos(yaw) * 0.83, 1.4, 0.53, yaw]);
  bake(room);
  const shell = interior(scene);
  const staff = desks.map(({ x, z, yaw }, i) => {
    const actor = makeCrew(i);
    scene.add(actor.root);
    actor.root.position.set(x, 0, z);
    actor.root.rotation.y = yaw;
    return actor;
  });
  const light = new T.DirectionalLight(0xffebcf, 2.22);
  light.position.set(-7, 12, -4);
  light.castShadow = true;
  Object.assign(light.shadow.camera, { left: -11, right: 11, top: 11, bottom: -11, near: 0.15, far: 34 });
  light.shadow.mapSize.set(2048, 2048);
  light.shadow.bias = -0.00028;
  light.shadow.normalBias = 0.022;
  scene.add(light, new T.HemisphereLight(0xfffbf3, 0xffebef, 1.69));
  const fill = new T.DirectionalLight(0xe0f2ff, 1.02);
  fill.position.set(3, 7, 8);
  scene.add(fill);
  const hammer = group(scene);
  cyl(hammer, wood, 0, 0.494, 0, 0.052, 1);
  cyl(hammer, ink, 0, 0.14, 0, 0.064, 0.28);
  cyl(hammer, 0xff503b, 0, 1, 0, 0.212, 0.67).rotation.z = PI / 2;
  for (let i = -1; i <= 1; i += 2) cyl(hammer, 0xffb538, 0.345 * i, 1, 0, 0.241, 0.118).rotation.z = PI / 2;
  bake(hammer);
  hammer.visible = false;
  const ring = mesh(
    scene,
    new T.RingGeometry(0.61, 0.662, 48),
    new T.MeshBasicMaterial({ color: 0xff8f45, side: T.DoubleSide }),
    0,
    0.045,
    0,
  );
  ring.rotation.x = -PI / 2;
  ring.visible = false;
  const spark = Array.from({ length: 17 }, (_, i) => {
    const s = box(scene, colors[i % 6], 0, 0, 0, 0.078, 0.16, 0.037);
    s.visible = false;
    return s;
  });
  let team = [],
    mode = 'overview',
    focus = -1,
    attending = [],
    yaw = 0.16,
    pitch = 0.58,
    zoom = 1,
    dir = -0.48,
    look = -0.081;
  let time = 0,
    hit = -1,
    started = -10,
    kind = '',
    near = -1,
    drag,
    hover = -1,
    moving = false;
  const pos = V(1.49, 1.65, 5.62),
    keys = new Set(),
    clock = new T.Clock(),
    target = V(0, 1, 0);
  const ray = new T.Raycaster(),
    pointer = new T.Vector2(),
    upright = V(0, 1, 0);
  const updateSize = () => {
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.65));
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
  };
  updateSize();
  window.addEventListener('resize', updateSize);
  function aim(dt, first) {
    const aspect = camera.aspect,
      compact = innerWidth < 760;
    let at = V(0, 1.01, 0.37),
      eye,
      fov = 42;
    if (focus >= 0) {
      const s = staff[focus].root.position;
      const theta = staff[focus].root.rotation.y - (mode === 'meeting' ? 0.66 : 0.975);
      const d = compact ? 3.17 : mode === 'meeting' ? 1.94 : 2.3;
      eye = V(s.x + d * sin(theta), mode === 'meeting' ? 2.24 : 1.915, s.z + d * cos(theta));
      at = V(s.x, 1.19, s.z).addScaledVector(V(cos(theta), 0, -sin(theta)), compact ? 0 : 0.327 * aspect);
      if (compact) at.y -= 0.68;
    } else if (mode === 'walk') {
      move(dt);
      fov = 71;
      eye = pos.clone();
      at = eye.clone().add(V(sin(dir) * cos(look), sin(look), -cos(dir) * cos(look)));
    } else if (mode === 'meeting') {
      at = V(-3.66, 1.03, -3.8);
      const dist = Math.max(6.2, 9.31 / aspect) * zoom;
      eye = at.clone().addScaledVector(V(0.28, 0.67, 0.767).normalize(), dist);
    } else {
      const d = Math.max(17.38, 25.21 / aspect) * zoom;
      eye = at.clone().addScaledVector(V(sin(yaw) * cos(pitch), sin(pitch), cos(yaw) * cos(pitch)), d);
    }
    const k =
      first || (mode === 'walk' && focus < 0 && camera.position.y > 4)
        ? 1
        : 1 - Math.exp(-dt * (mode === 'walk' && focus < 0 ? 24 : 7));
    camera.position.lerp(eye, k);
    target.lerp(at, k);
    camera.fov += (fov - camera.fov) * k;
    camera.updateProjectionMatrix();
    camera.lookAt(target);
    camera.updateMatrixWorld();
  }
  function free(x, z) {
    if (Math.abs(x) > 7.72 || Math.abs(z) > 5.74) return false;
    return !blocks.some(([u, v, w, l, angle = 0]) => {
      const ax = x - u,
        az = z - v;
      return (
        Math.abs(ax * cos(angle) - az * sin(angle)) < w + 0.175 &&
        Math.abs(az * cos(angle) + ax * sin(angle)) < l + 0.175
      );
    });
  }
  function move(dt) {
    if (!moving) return;
    dir += (keys.has('ArrowRight') - keys.has('ArrowLeft')) * dt * 1.9;
    let f = +(keys.has('KeyW') || keys.has('ArrowUp')) - (keys.has('KeyS') || keys.has('ArrowDown')),
      r = keys.has('KeyD') - keys.has('KeyA');
    const d = (dt * (keys.has('ShiftLeft') ? 5.6 : 3.15)) / Math.max(1, Math.hypot(f, r));
    const x = pos.x + (sin(dir) * f + cos(dir) * r) * d,
      z = pos.z + (-cos(dir) * f + sin(dir) * r) * d;
    if (free(x, pos.z)) pos.x = x;
    if (free(pos.x, z)) pos.z = z;
  }
  function pick(e) {
    if (focus >= 0) return -1;
    pointer.set((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2);
    ray.setFromCamera(pointer, camera);
    let d = Infinity,
      select = -1;
    for (let i = 0; i < team.length; i++) {
      if (mode === 'meeting' && !attending.includes(i)) continue;
      const s = staff[i].root.position;
      const pt = ray.ray.intersectBox(
        new T.Box3(
          V(s.x - 0.78, 0.12, s.z - 0.41),
          V(s.x + 0.78, 1.78, s.z + (mode === 'meeting' ? 0.42 : 1.23)),
        ),
        V(),
      );
      if (pt && pt.distanceTo(camera.position) < d) {
        select = i;
        d = pt.distanceTo(camera.position);
      }
    }
    return select;
  }
  view.onpointerdown = (e) => {
    drag = { x: e.clientX, y: e.clientY, total: 0 };
    view.setPointerCapture(e.pointerId);
  };
  view.onpointermove = (e) => {
    if (!drag) {
      hover = pick(e);
      view.style.cursor = hover >= 0 ? 'pointer' : 'grab';
      return;
    }
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    drag.x = e.clientX;
    drag.y = e.clientY;
    drag.total += Math.abs(dx) + Math.abs(dy);
    if (drag.total < 4 || focus !== -1) return;
    if (mode === 'walk') {
      dir += dx * 0.005;
      look = T.MathUtils.clamp(look - dy * 0.004, -1.15, 1.15);
    }
    if (mode === 'overview') {
      yaw -= dx * 0.005;
      pitch = T.MathUtils.clamp(pitch + dy * 0.004, 0.28, 1.31);
    }
  };
  view.onpointercancel = () => (drag = null);
  view.onpointerup = (e) => {
    if (drag && drag.total < 5) {
      const i = pick(e);
      if (i >= 0) onSelect(i);
    }
    drag = null;
  };
  view.onpointerleave = () => (hover = -1);
  view.onwheel = (e) => {
    if (focus < 0 && mode !== 'walk') zoom = T.MathUtils.clamp(zoom * Math.exp(e.deltaY * 0.001), 0.48, 1.53);
  };
  function effects() {
    const t = time - started;
    hammer.visible = kind === 'bonk' && t < 0.69;
    if (hammer.visible) {
      const s = staff[hit].root;
      hammer.position.copy(s.position).add(V(-0.87, 1.43, 0.16).applyAxisAngle(upright, s.rotation.y));
      hammer.rotation.order = 'YXZ';
      hammer.rotation.y = s.rotation.y;
      hammer.rotation.z = 0.45 - 1.61 * sin((t / 0.69) * PI);
    }
    const a = t - (kind === 'bonk' ? 0.274 : 0);
    spark.forEach((m, i) => {
      m.visible = a > 0 && a < 1.09;
      if (!m.visible) return;
      const s = staff[hit].root.position;
      m.position.set(
        s.x + cos(i * 2.4) * a * 1.7,
        1.63 + a * (2.65 + (i % 4) * 0.6) - a * a * 4,
        s.z + sin(i * 2.4) * a * 1.7,
      );
      m.rotation.set(i + a * 8, a * 13, i + a * 3);
    });
  }
  function draw(first = false) {
    const dt = Math.min(clock.getDelta(), 0.086);
    time += dt;
    for (let i = 0; i < 6; i++) {
      const o = staff[i],
        r = o.root,
        a = team[i];
      r.visible = !!a;
      if (!a) continue;
      const meet = mode === 'meeting' && attending.includes(i),
        place = meet ? seats[attending.indexOf(i)] : desks[i];
      r.position.set(place.x, 0, place.z);
      r.rotation.y = place.yaw;
      o.update(time, i === focus ? 'talk' : meet ? 'meeting' : a.status === 'running' ? 'work' : 'idle');
    }
    aim(dt, first);
    let closest = -1,
      distance = 3.07;
    const tagged = [];
    for (let i = 0; i < 6; i++) {
      const tag = labels[i],
        s = staff[i].root.position;
      const v = V(s.x, 1.93, s.z),
        dist = v.distanceTo(camera.position);
      v.project(camera);
      if (
        team[i] &&
        mode === 'walk' &&
        focus < 0 &&
        v.z < 1 &&
        dist < distance &&
        Math.abs(v.x) < 0.59 &&
        Math.abs(v.y) < 0.6
      ) {
        closest = i;
        distance = dist;
      }
      tag.hidden =
        !team[i] ||
        focus >= 0 ||
        v.z > 1 ||
        v.z < 0 ||
        Math.abs(v.x) > 1 ||
        Math.abs(v.y) > 1 ||
        (mode === 'meeting' && !attending.includes(i)) ||
        (mode === 'walk' && dist > 5.9);
      if (!tag.hidden)
        tagged.push({ tag, dist, x: (innerWidth * (v.x + 1)) / 2, y: (innerHeight * (1 - v.y)) / 2 });
    }
    const boxes = [];
    for (const t of tagged.sort((a, b) => a.dist - b.dist)) {
      const { x, y, tag } = t;
      tag.hidden = boxes.some(
        (p) =>
          Math.abs(x - p.x) < (innerWidth > 760 ? 164 : 72) &&
          Math.abs(y - p.y) < (innerWidth > 760 ? 40 : 27),
      );
      if (!tag.hidden) {
        tag.style.transform =
          'translate3d(' + Math.round(x) + 'px,' + Math.round(y) + 'px,0) translate(-50%,-100%)';
        boxes.push(t);
      }
    }
    if (near !== closest) {
      near = closest;
      onNear(near);
    }
    const idx = focus >= 0 ? focus : near >= 0 ? near : hover;
    ring.visible = idx >= 0 && !!team[idx];
    if (ring.visible) ring.position.copy(staff[idx].root.position).setY(0.048);
    effects();
    renderer.render(scene, camera);
  }
  draw(true);
  let prev = 0;
  function animate(t) {
    requestAnimationFrame(animate);
    if (document.hidden || t - prev < 1000 / 50) return;
    prev = t;
    draw();
  }
  requestAnimationFrame(animate);
  return {
    populate(rows, title, info) {
      team = rows;
      if (near >= 0) onNear(near);
      desks.forEach((d, i) => d.draw(rows[i], rows[i]?.preview));
      sign(title, info);
    },
    preview(i, msg) {
      desks[i].draw(team[i], msg);
    },
    setView(type, index = -1, invited = []) {
      if (type !== mode) {
        zoom = 1;
        hover = -1;
      }
      const snap = type === 'walk' && index < 0 && (type !== mode || focus !== -1);
      mode = type;
      focus = index;
      shell.visible = type === 'walk' && index < 0;
      attending = invited;
      keys.clear();
      moving = false;
      if (snap) aim(0, true);
    },
    reset() {
      yaw = 0.16;
      pitch = 0.58;
      zoom = 1;
      pos.set(1.49, 1.65, 5.62);
      dir = -0.48;
      look = -0.081;
    },
    key(code, down) {
      if (down) keys.add(code);
      else keys.delete(code);
      moving = keys.size > 0;
    },
    stop() {
      keys.clear();
      moving = false;
    },
    react(i, action) {
      hit = i;
      kind = action;
      started = time;
      setTimeout(() => staff[i].react(action), action === 'bonk' ? 277 : 0);
    },
  };
}
