import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
export const { PI, sin, cos } = Math,
  V = (...a) => new T.Vector3(...a),
  tau = PI * 2;
export const cream = 0xfff3d7,
  oak = 0xe8b27d,
  wood = 0xae6644,
  ink = 0x253445,
  sea = 0x226c68,
  amber = 0xff7138;
export const colors = ['#ff773f', '#588df5', '#22b89d', '#ffbb46', '#ae83ee', '#ee6687'];
const mats = new Map(),
  geos = new Map();
export function geom(id, create) {
  if (!geos.has(id)) geos.set(id, create());
  return geos.get(id);
}
export function mat(c) {
  if (c.isMaterial) return c;
  if (!mats.has(c)) mats.set(c, new T.MeshStandardMaterial({ color: c, roughness: 0.84 }));
  return mats.get(c);
}
export function put(p, m, x, y, z) {
  p.add(m);
  m.position.set(x, y, z);
  return m;
}
export const group = (p, x = 0, y = 0, z = 0) => put(p, new T.Group(), x, y, z);
export function mesh(p, g, c, x, y, z) {
  const o = put(p, new T.Mesh(g, mat(c)), x, y, z);
  o.castShadow = o.receiveShadow = !c.isMeshBasicMaterial;
  return o;
}
export function box(p, c, x, y, z, a, b, d, r = 0) {
  const geo = geom([a, b, d, r].join(), () =>
    r ? new RoundedBoxGeometry(a, b, d, 1, r) : new T.BoxGeometry(a, b, d),
  );
  return mesh(p, geo, c, x, y, z);
}
export function ball(p, c, x, y, z, a, b = a, d = a) {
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
export function cyl(p, c, x, y, z, r, h, rb = r) {
  return mesh(
    p,
    geom('c' + [r, h, rb], () => new T.CylinderGeometry(r, rb, h, 24)),
    c,
    x,
    y,
    z,
  );
}
export function canvas(w, h, paint) {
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
export function panel(p, m, x, y, z, w, h, ry = 0) {
  const o = mesh(p, new T.PlaneGeometry(w, h), m, x, y, z);
  o.rotation.y = ry;
  return o;
}
// Bake static furniture into one vertex-coloured draw per group.
export function bake(p) {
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
export function plant(p, x, y, z, s = 1, c = cream) {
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
export function chair(p, x, z, yaw, color) {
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
export function shade(p, x, z, w, h) {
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
export function text(ctx, str, x, y, size, color, weight = 600) {
  ctx.font = weight + ' ' + size + 'px -apple-system, "PingFang SC",sans-serif';
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}
export function lines(ctx, str, x, y, n, w, h, sz, col) {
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
export function screen(p, i, c = colors[i]) {
  const m = canvas(720, 420, () => {});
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
export function station(p, i, x, z, yaw, look = {}) {
  const { top = oak, frame = wood, body = cream, color: c = colors[i] } = look;
  const q = group(p, x, 0, z);
  q.rotation.y = yaw;
  shade(q, 0, 0.62, 4, 2.62);
  box(q, top, 0, 0.736, 0.826, 2.75, 0.117, 1.05, 0.05);
  box(q, frame, 0, 0.681, 0.826, 2.69, 0.038, 1.02, 0.015);
  for (const s of [-1, 1]) {
    box(q, body, 1.18 * s, 0.344, 0.8, 0.103, 0.688, 0.844, 0.037);
    box(q, ink, 1.18 * s, 0.045, 0.8, 0.142, 0.09, 0.923, 0.034);
  }
  box(q, body, -0.903, 0.352, 0.818, 0.462, 0.61, 0.76, 0.038);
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
  const draw = screen(q, i, c);
  return { x, z, yaw, draw, desk: q };
}
