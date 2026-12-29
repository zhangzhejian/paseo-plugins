// 模型：角色、产品、叉车、流水线和厂区的静态部分。造型代码基本照搬原型 demos/session-factory/index.html，
// 区别是每个模型建好后都“烘焙”成少量合并网格（见 Kit.bake），并用模板克隆共享几何体，以降低绘制调用。
import * as THREE from "./vendor/three";
import {RoundedBoxGeometry} from "./vendor/three";
import type {ProductKind} from "../shared/model";
import {Kit, seeded, shade} from "./scene-kit";

// ---------- 布局常量（区内局部坐标） ----------
export const ZW = 9.6;                       // 一个项目区的宽度
export const D = 15;                         // 车间纵深
export const SLOT_X = [-3.45, -1.15, 1.15, 3.45];
export const HEAD_Z = -5.6;                  // 线头机器
export const BELT_START = -4.9, BELT_END = 0.9;
export const TABLE_Z = 2.2, TABLE_W = 8.4, TABLE_SLOTS = 6, TABLE_TOP = 0.545;
export const SHELF_Z = 5.0, SHELF_W = 8.6, SHELF_COLS = 8, SHELF_ROWS = 2;
export const LANE_Z = 3.4;
export const WORKER_POS: [number, number][] = [[-0.8, -3.4], [0.8, -2.1], [-0.8, -0.8], [0.8, 0.5]];

export function tableSlot(i: number) {
  return new THREE.Vector3(-TABLE_W / 2 + (TABLE_W / TABLE_SLOTS) * (i + 0.5), TABLE_TOP, TABLE_Z);
}
export function shelfSlot(i: number) {
  const col = i % SHELF_COLS, row = Math.floor(i / SHELF_COLS) % SHELF_ROWS;
  return new THREE.Vector3(-SHELF_W / 2 + (SHELF_W / SHELF_COLS) * (col + 0.5), row ? 0.55 : 0.15, row ? SHELF_Z - 0.35 : SHELF_Z + 0.35);
}

export type Mode = "wip" | "final" | "half";
export interface ProductSpec {
  seed: string;
  kind: ProductKind;
  color: number;
  subagents: number;
  reworks: number;
  gold: boolean;
  rust: number;     // 0..1
}

export interface Char {
  root: THREE.Object3D;
  body: THREE.Object3D;
  head: THREE.Object3D;
  arms: THREE.Object3D[];
  eyes: THREE.Object3D;
  phase: number;
  blink: number;
}

export interface Forklift {
  g: THREE.Group;
  forks: THREE.Group;
  home: THREE.Vector3;
}

const HIP = 0.34, SHOULDER = 0.64, NECK = 0.7;
const SKINS = [0xf6d2b5, 0xe0ac84, 0xc98e66, 0x8d5a3b, 0xf1c9a5];
const HAIRS = [0x3b2a20, 0x1d1a18, 0x5a3a22, 0x111111, 0x8c3b22];

export function providerColor(p: string) {
  const s = p.toLowerCase();
  if (s.includes("claude")) return 0xd97757;
  if (s.includes("codex") || s.includes("openai")) return 0x1f2328;
  return 0x8a7f72;
}

export function createModels(k: Kit) {
  const mat = (c: number, o?: THREE.MeshStandardMaterialParameters) => k.mat(c, o);
  const cached = <T extends THREE.BufferGeometry>(key: string, make: () => T) => k.geo(key, make);

  function box(w: number, h: number, d: number, color: number | THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D) {
    const m = new THREE.Mesh(cached(`box${w},${h},${d}`, () => new THREE.BoxGeometry(w, h, d)), typeof color === "object" ? color : mat(color));
    m.position.set(x, y, z);
    m.castShadow = true; m.receiveShadow = true;
    parent.add(m);
    return m;
  }
  function mesh(geo: THREE.BufferGeometry, color: number | THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D) {
    const m = new THREE.Mesh(geo, typeof color === "object" ? color : mat(color, {roughness: 0.72}));
    m.position.set(x, y, z);
    m.castShadow = true; m.receiveShadow = true;
    parent.add(m);
    return m;
  }
  const rbox = (w: number, h: number, d: number, r: number, c: number | THREE.Material, x: number, y: number, z: number, p: THREE.Object3D) =>
    mesh(cached(`rb${w},${h},${d},${r}`, () => new RoundedBoxGeometry(w, h, d, 3, r)), c, x, y, z, p);
  const ball = (r: number, c: number | THREE.Material, x: number, y: number, z: number, p: THREE.Object3D) =>
    mesh(cached(`s${r}`, () => new THREE.SphereGeometry(r, 18, 12)), c, x, y, z, p);
  const capsule = (r: number, len: number, c: number, x: number, y: number, z: number, p: THREE.Object3D) =>
    mesh(cached(`c${r},${len}`, () => new THREE.CapsuleGeometry(r, len, 4, 14)), c, x, y, z, p);
  const cyl = (rt: number, rb: number, h: number, c: number | THREE.Material, x: number, y: number, z: number, p: THREE.Object3D, seg = 18) =>
    mesh(cached(`y${rt},${rb},${h},${seg}`, () => new THREE.CylinderGeometry(rt, rb, h, seg)), c, x, y, z, p);

  /** 模板的烘焙几何体由 kit 统一释放（实例克隆共享它们）。 */
  const ownTree = (o: THREE.Object3D) => o.traverse((c) => { if ((c as THREE.Mesh).isMesh) k.own((c as THREE.Mesh).geometry); });

  // ---------- 角色（工人：短发 + 安全帽 + 马甲/反光背心） ----------
  interface Look { skin: number; hair: number; hatColor: number; top: number; foreman: boolean; vest: number; pants: number; shoes: number; badge: number }

  function hairShort(h: THREE.Object3D, c: number) {
    rbox(0.53, 0.2, 0.48, 0.09, c, 0, 0.37, -0.01, h);
    rbox(0.53, 0.3, 0.14, 0.06, c, 0, 0.25, -0.18, h);
    for (const s of [-1, 1]) rbox(0.05, 0.18, 0.2, 0.025, c, 0.255 * s, 0.3, -0.04, h);
    rbox(0.46, 0.09, 0.1, 0.04, c, 0, 0.41, 0.18, h).rotation.z = -0.06;
  }
  function helmet(h: THREE.Object3D, c: number) {
    mesh(cached("dome", () => new THREE.SphereGeometry(0.29, 22, 10, 0, Math.PI * 2, 0, Math.PI / 2)), c, 0, 0.35, -0.01, h).scale.set(1, 0.78, 1.02);
    cyl(0.335, 0.335, 0.025, c, 0, 0.355, 0.02, h, 28);
    rbox(0.07, 0.07, 0.5, 0.03, shade(c, 0.9), 0, 0.57, -0.01, h);
  }
  function vestOutfit(b: THREE.Object3D, L: Look) {
    for (const s of [-1, 1]) rbox(0.15, 0.31, 0.06, 0.025, L.vest, 0.092 * s, 0.53, 0.1, b);
    rbox(0.37, 0.31, 0.1, 0.04, L.vest, 0, 0.53, -0.08, b);
    if (L.foreman) { cyl(0.01, 0.01, 0.08, 0x1d3557, 0.1, 0.6, 0.135, b, 6); return; }
    const stripe = mat(0xe8edf2, {emissive: 0xb8c4d0, emissiveIntensity: 0.35, roughness: 0.3});
    for (const y of [0.47, 0.57]) rbox(0.38, 0.03, 0.27, 0.012, stripe, 0, y, 0, b);
  }

  /** 原型的 makeCharacter，建好后按活动部位（身体、两臂、头、眼睛）烘焙。腿在原型里不动，并进身体。 */
  function buildCharacter(L: Look): THREE.Group {
    const root = new THREE.Group();
    const body = new THREE.Group(); body.name = "body"; root.add(body);
    for (const s of [-1, 1]) {
      const p = new THREE.Group();
      p.position.set(0.085 * s, HIP, 0);
      body.add(p);
      capsule(0.068, 0.17, L.pants, 0, -0.14, 0, p);
      rbox(0.135, 0.09, 0.2, 0.04, L.shoes, 0, -0.295, 0.03, p);
    }
    rbox(0.34, 0.12, 0.24, 0.05, L.pants, 0, 0.38, 0, body);
    rbox(0.36, 0.32, 0.25, 0.09, L.top, 0, 0.54, 0, body);
    vestOutfit(body, L);
    rbox(0.06, 0.08, 0.012, 0.01, L.badge, -0.1, 0.6, 0.128, body);   // 工牌：Claude 橙 / Codex 黑
    const arms: THREE.Group[] = [];
    for (const s of [-1, 1]) {
      const p = new THREE.Group();
      p.name = s < 0 ? "armL" : "armR";
      p.position.set(0.225 * s, SHOULDER, 0);
      p.rotation.z = 0.08 * s;
      body.add(p);
      capsule(0.058, 0.14, L.top, 0, -0.11, 0, p);
      ball(0.058, L.skin, 0, -0.25, 0, p);
      arms.push(p);
    }
    const head = new THREE.Group(); head.name = "head";
    head.position.set(0, NECK, 0);
    body.add(head);
    rbox(0.5, 0.45, 0.45, 0.17, L.skin, 0, 0.22, 0, head);
    for (const s of [-1, 1]) ball(0.05, L.skin, 0.25 * s, 0.2, 0, head);
    const face = new THREE.Group();
    face.position.set(0, 0.2, 0.225);
    head.add(face);
    const eyes = new THREE.Group(); eyes.name = "eyes";
    face.add(eyes);
    for (const s of [-1, 1]) {
      ball(0.042, 0x2a211c, 0.1 * s, 0, 0, eyes).scale.set(0.9, 1.2, 0.45);
      ball(0.013, 0xffffff, 0.1 * s + 0.014, 0.022, 0.019, eyes);
      rbox(0.08, 0.022, 0.02, 0.01, shade(L.hair, 0.9), 0.1 * s, 0.085, 0, face).rotation.z = -0.12 * s;
      ball(0.035, 0xf2a0a0, 0.165 * s, -0.06, -0.02, face).scale.set(1, 0.7, 0.5);
    }
    rbox(0.06, 0.02, 0.02, 0.009, 0x8a3b2e, 0, -0.1, 0.002, face);
    hairShort(head, L.hair);
    helmet(head, L.hatColor);
    k.bake(body, new Set<THREE.Object3D>([...arms, head]));
    for (const a of arms) k.bake(a);
    k.bake(head, new Set([eyes]));
    k.bake(eyes);
    root.scale.setScalar(0.82);
    ownTree(root);
    return root;
  }

  const charTemplates = new Map<string, THREE.Group>();
  /** 同外观的工人共用一份烘焙几何体，实例只是克隆。 */
  function worker(seed: () => number, color: number, foreman: boolean, provider: string): Char {
    const skin = SKINS[Math.floor(seed() * SKINS.length)], hair = HAIRS[Math.floor(seed() * HAIRS.length)];
    const badge = providerColor(provider);
    const key = [skin, hair, color, foreman, badge].join("|");
    let tpl = charTemplates.get(key);
    if (!tpl) {
      tpl = buildCharacter({skin, hair, hatColor: color, top: foreman ? 0xf4efe6 : 0x3d4a5c, foreman,
        vest: foreman ? color : 0xff7a1a, pants: 0x2f3e5c, shoes: 0x5a3d28, badge});
      charTemplates.set(key, tpl);
    }
    const root = tpl.clone();
    return {
      root,
      body: root.getObjectByName("body")!,
      head: root.getObjectByName("head")!,
      arms: [root.getObjectByName("armL")!, root.getObjectByName("armR")!],
      eyes: root.getObjectByName("eyes")!,
      phase: seed() * 10,
      blink: 1 + seed() * 3,
    };
  }

  // ---------- 产品：外观由会话经历决定 ----------
  const goldMat = mat(0xd4a62a, {metalness: 0.85, roughness: 0.28});
  const darkMat = mat(0x2f3136, {roughness: 0.6});
  const tapeMat = mat(0xd9d2c3, {roughness: 0.9});
  const rustMat = mat(0x9c4f24, {roughness: 1});
  const starGeo = cached("star", () => {
    const sh = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? 0.035 : 0.08, a = (i / 10) * Math.PI * 2 + Math.PI / 2;
      if (i) sh.lineTo(Math.cos(a) * r, Math.sin(a) * r); else sh.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    return new THREE.ExtrudeGeometry(sh, {depth: 0.025, bevelEnabled: false});
  });
  function pm(geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D) {
    const o = new THREE.Mesh(geo, m);
    o.position.set(x, y, z); parent.add(o);
    return o;
  }
  const G = <T extends THREE.BufferGeometry>(key: string, f: () => T) => cached("p" + key, f);
  // fix→齿轮 feat→家电 research→望远镜 docs→书册 deploy→火箭 refactor→管件（与原型 TYPES 一致）
  const SHAPES: Record<ProductKind, (g: THREE.Object3D, m: THREE.Material) => void> = {
    fix(g, m) {
      const gear = new THREE.Group(); gear.position.y = 0.32; gear.rotation.y = Math.PI / 4; g.add(gear);
      pm(G("gd", () => new THREE.CylinderGeometry(0.24, 0.24, 0.1, 24)), m, 0, 0, 0, gear).rotation.x = Math.PI / 2;
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        pm(G("gt", () => new THREE.BoxGeometry(0.09, 0.1, 0.1)), m, Math.cos(a) * 0.27, Math.sin(a) * 0.27, 0, gear).rotation.z = a;
      }
      pm(G("gh", () => new THREE.CylinderGeometry(0.07, 0.07, 0.14, 16)), darkMat, 0, 0, 0, gear).rotation.x = Math.PI / 2;
      pm(G("gs", () => new THREE.BoxGeometry(0.1, 0.06, 0.1)), darkMat, 0, 0.03, 0, g);
    },
    feat(g, m) {
      pm(G("fb", () => new RoundedBoxGeometry(0.46, 0.4, 0.4, 3, 0.06)), m, 0, 0.22, 0, g);
      const front = new THREE.Group(); front.position.set(0, 0.22, 0); front.rotation.y = Math.PI / 4; g.add(front);
      pm(G("fs", () => new THREE.BoxGeometry(0.22, 0.14, 0.02)), darkMat, -0.05, 0.04, 0.29, front);
      pm(G("fk", () => new THREE.SphereGeometry(0.035, 12, 8)), goldMat, 0.12, 0.05, 0.29, front);
      pm(G("fk", () => new THREE.SphereGeometry(0.035, 12, 8)), darkMat, 0.12, -0.06, 0.29, front);
      pm(G("fa", () => new THREE.CylinderGeometry(0.01, 0.01, 0.18, 6)), darkMat, 0.12, 0.5, -0.05, g).rotation.z = -0.3;
      pm(G("fab", () => new THREE.SphereGeometry(0.025, 10, 8)), m, 0.15, 0.59, -0.05, g);
    },
    research(g, m) {
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        pm(G("rl", () => new THREE.CylinderGeometry(0.015, 0.015, 0.36, 6)), darkMat, Math.cos(a) * 0.08, 0.16, Math.sin(a) * 0.08, g)
          .rotation.set(Math.sin(a) * 0.35, 0, -Math.cos(a) * 0.35);
      }
      const tube = new THREE.Group(); tube.position.set(0, 0.38, 0); tube.rotation.y = Math.PI / 4; g.add(tube);
      const inner = new THREE.Group(); inner.rotation.x = -0.55; tube.add(inner);
      pm(G("rt", () => new THREE.CylinderGeometry(0.07, 0.09, 0.5, 18)), m, 0, 0, 0, inner).rotation.x = Math.PI / 2;
      pm(G("rr", () => new THREE.TorusGeometry(0.095, 0.02, 8, 20)), goldMat, 0, 0, 0.25, inner);
      pm(G("re", () => new THREE.CylinderGeometry(0.035, 0.035, 0.1, 10)), darkMat, 0, 0, -0.28, inner).rotation.x = Math.PI / 2;
    },
    docs(g, m) {
      const covers = [m, darkMat, m];
      for (let i = 0; i < 3; i++) {
        pm(G("db", () => new RoundedBoxGeometry(0.42, 0.08, 0.32, 2, 0.02)), covers[i], 0, 0.05 + i * 0.085, 0, g).rotation.y = (i - 1) * 0.18;
        pm(G("dp", () => new THREE.BoxGeometry(0.38, 0.06, 0.29)), mat(0xfbf7ee), 0.015, 0.05 + i * 0.085, 0, g).rotation.y = (i - 1) * 0.18;
      }
      pm(G("dm", () => new THREE.BoxGeometry(0.04, 0.16, 0.01)), mat(0xc8102e), 0.12, 0.25, 0.165, g);
    },
    deploy(g, m) {
      pm(G("kb", () => new THREE.CylinderGeometry(0.12, 0.13, 0.42, 20)), m, 0, 0.3, 0, g);
      pm(G("kn", () => new THREE.ConeGeometry(0.12, 0.2, 20)), mat(0xf4efe6), 0, 0.61, 0, g);
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + 0.4;
        pm(G("kf", () => new THREE.BoxGeometry(0.02, 0.16, 0.12)), darkMat, Math.cos(a) * 0.14, 0.14, Math.sin(a) * 0.14, g).rotation.y = -a;
      }
      pm(G("kw", () => new THREE.SphereGeometry(0.045, 14, 10)), mat(0x9fd0ff, {roughness: 0.2}), 0.08, 0.38, 0.08, g);
      pm(G("ke", () => new THREE.CylinderGeometry(0.07, 0.05, 0.06, 14)), darkMat, 0, 0.06, 0, g);
    },
    refactor(g, m) {
      const pipe = G("fp", () => new THREE.CylinderGeometry(0.055, 0.055, 0.3, 14));
      const elbow = G("fe", () => new THREE.TorusGeometry(0.1, 0.055, 10, 14, Math.PI / 2));
      pm(pipe, m, -0.12, 0.2, 0, g);
      pm(elbow, m, -0.02, 0.35, 0, g).rotation.z = Math.PI / 2;
      pm(pipe, m, 0.08, 0.45, 0, g).rotation.z = Math.PI / 2;
      pm(pipe, m, 0.12, 0.2, 0.12, g);
      pm(G("fv", () => new THREE.TorusGeometry(0.08, 0.018, 8, 18)), mat(0xc8102e), 0.08, 0.58, 0, g).rotation.x = Math.PI / 2;
      pm(G("fn", () => new THREE.CylinderGeometry(0.075, 0.075, 0.04, 14)), darkMat, -0.12, 0.05, 0, g);
      pm(G("fn", () => new THREE.CylinderGeometry(0.075, 0.075, 0.04, 14)), darkMat, 0.12, 0.05, 0.12, g);
    },
  };

  /**
   * 原型的 buildProduct。mode：wip = 灰色底漆在制品；final = 交付成品；half = 受阻/放弃的半成品（脚手架）。
   * 返回的 Group 只含烘焙后的网格，几何体归调用方所有（移除时调用 disposeProduct）。
   */
  function buildProduct(s: ProductSpec, mode: Mode): THREE.Group {
    const r = seeded(s.seed);
    const rand = (a: number, b: number) => a + r() * (b - a);
    const g = new THREE.Group();
    const inner = new THREE.Group();
    g.add(inner);
    const color = new THREE.Color(mode === "final" ? s.color : 0x9d998f);
    const rust = mode === "final" ? s.rust : 0;
    if (rust) color.lerp(new THREE.Color(0x8b5a3c), 0.55 * rust);
    const m = mat(color.getHex(), {roughness: rust ? 0.95 : 0.55, metalness: mode === "final" ? 0.15 : 0});
    const sub = Math.min(4, s.subagents);
    const tiers = mode === "wip" ? 0 : Math.min(3, Math.ceil(sub / 1.5));
    for (let i = 0; i < tiers; i++) pm(G("tier" + i, () => new RoundedBoxGeometry(0.62 - i * 0.08, 0.07, 0.62 - i * 0.08, 2, 0.02)), mat(0x9aa3b2, {metalness: 0.4, roughness: 0.45}), 0, 0.035 + i * 0.07, 0, inner);
    const body = new THREE.Group(); body.position.y = tiers * 0.07; inner.add(body);
    SHAPES[s.kind](body, m);
    inner.scale.setScalar(0.85 + 0.12 * sub);
    if (mode === "half") {
      body.scale.y = 0.55;
      const sc = mat(0xf2b705);
      for (const [x, z] of [[-0.25, -0.25], [0.25, -0.25], [-0.25, 0.25], [0.25, 0.25]]) pm(G("sc", () => new THREE.BoxGeometry(0.025, 0.62, 0.025)), sc, x, 0.31, z, inner);
      pm(G("scb", () => new THREE.BoxGeometry(0.54, 0.025, 0.025)), sc, 0, 0.6, 0.25, inner);
      pm(G("scb", () => new THREE.BoxGeometry(0.54, 0.025, 0.025)), sc, 0, 0.6, -0.25, inner);
    }
    if (mode === "final") {
      const front = new THREE.Group(); front.rotation.y = Math.PI / 4; front.position.y = tiers * 0.07; inner.add(front);
      if (s.gold) {
        pm(G("gring", () => new THREE.TorusGeometry(0.3, 0.025, 8, 32)), goldMat, 0, 0.02 + tiers * 0.07, 0, inner).rotation.x = Math.PI / 2;
        pm(G("gtop", () => new THREE.OctahedronGeometry(0.05)), goldMat, 0, 0.78, 0, body);
      }
      if (s.reworks === 0) {
        pm(starGeo, mat(0xf2c14e, {metalness: 0.4, roughness: 0.3, emissive: 0x6b4a00, emissiveIntensity: 0.4}), 0, 0.12, 0.33, front);
        pm(G("ribbon", () => new THREE.BoxGeometry(0.05, 0.1, 0.01)), mat(0x3a86ff), 0, 0.03, 0.32, front);
      }
      if (s.reworks >= 2) {
        const n = Math.min(4, s.reworks + 1);
        for (let i = 0; i < n; i++) {
          const t = pm(G("tape", () => new THREE.BoxGeometry(0.22, 0.045, 0.012)), tapeMat, rand(-0.08, 0.08), 0.16 + i * 0.1, 0.27, front);
          t.rotation.z = (i % 2 ? 1 : -1) * rand(0.4, 0.8);
          pm(G("rivet", () => new THREE.SphereGeometry(0.014, 8, 6)), darkMat, t.position.x + 0.08, t.position.y, 0.285, front);
        }
      }
      if (rust) {
        const n = Math.round(3 + rust * 6);
        for (let i = 0; i < n; i++) {
          const a = rand(-1.2, 1.2);
          pm(G("rust", () => new THREE.SphereGeometry(0.05, 8, 6)), rustMat, Math.sin(a) * 0.24, rand(0.08, 0.5), Math.cos(a) * 0.24, front)
            .scale.set(rand(0.6, 1.3), rand(0.5, 1), 0.35);
        }
      }
    }
    k.bake(g);
    g.remove(inner);
    return g;
  }

  // ---------- 叉车（车身、货叉各烘焙成一块） ----------
  let forkTpl: THREE.Group | null = null;
  function forklift(): Forklift {
    if (!forkTpl) {
      const g = new THREE.Group();
      box(0.7, 0.35, 0.9, 0xf2b705, 0, 0.32, 0.05, g);
      box(0.6, 0.4, 0.35, 0xf2b705, 0, 0.62, 0.25, g);
      box(0.6, 0.04, 0.5, 0x2f3136, 0, 1.05, 0.15, g);
      for (const sx of [-0.27, 0.27]) box(0.04, 0.6, 0.04, 0x2f3136, sx, 0.75, -0.05, g);
      for (const sx of [-0.22, 0.22]) box(0.05, 1.1, 0.05, 0x55595f, sx, 0.6, -0.42, g);
      const forks = new THREE.Group(); forks.name = "forks";
      forks.position.set(0, 0.12, -0.5);
      g.add(forks);
      for (const sx of [-0.15, 0.15]) box(0.07, 0.03, 0.55, 0x55595f, sx, 0, -0.25, forks);
      for (const [wx, wz] of [[-0.36, -0.25], [0.36, -0.25], [-0.36, 0.35], [0.36, 0.35]]) {
        cyl(0.13, 0.13, 0.1, mat(0x22252a), wx, 0.13, wz, g, 14).rotation.z = Math.PI / 2;
      }
      k.bake(g, new Set([forks]));
      k.bake(forks);
      ownTree(g);
      forkTpl = g;
    }
    const g = forkTpl.clone();
    return {g, forks: g.getObjectByName("forks") as THREE.Group, home: new THREE.Vector3()};
  }

  // ---------- 流水线静态部分（按区颜色缓存模板） ----------
  const lineTemplates = new Map<number, THREE.Group>();
  function lineStatic(color: number): THREE.Object3D {
    let tpl = lineTemplates.get(color);
    if (!tpl) {
      const g = new THREE.Group();
      box(1.1, 1.0, 1.0, 0xcfd4da, 0, 0.5, HEAD_Z, g);
      box(1.12, 0.12, 1.02, color, 0, 0.95, HEAD_Z, g);
      const hop = cyl(0.42, 0.22, 0.45, mat(0x9aa3b2, {metalness: 0.3, roughness: 0.5}), 0, 1.25, HEAD_Z, g, 4);
      hop.rotation.y = Math.PI / 4;
      box(0.4, 0.25, 0.02, 0x2f3136, 0, 0.55, HEAD_Z + 0.51, g);
      box(0.04, 1.0, 0.04, 0x55595f, 0.42, 1.0, -5.25, g);
      const mid = (BELT_START + BELT_END) / 2 - 0.15, len = BELT_END - BELT_START + 0.6;
      box(0.9, 0.3, len, 0x7b8594, 0, 0.35, mid, g);
      for (const z of [BELT_START + 0.3, mid, BELT_END - 0.1]) for (const sx of [-0.38, 0.38]) box(0.08, 0.3, 0.08, 0x55595f, sx, 0.1, z, g);
      // 线尾挡板
      box(0.9, 0.16, 0.08, color, 0, 0.58, BELT_END + 0.12, g);
      k.bake(g);
      ownTree(g);
      tpl = g;
      lineTemplates.set(color, tpl);
    }
    return tpl.clone();
  }

  /** 原型里“放凉”时落在传送带上的灰尘：14 块合成一个网格，用 drawRange 控制显示几块。每条线一份几何体副本（drawRange 不能共享），拆线时释放。 */
  function dust(): THREE.Mesh {
    const geo = cached("dustMerged", () => {
      const g = new THREE.Group();
      const r = seeded("dust");
      const R = (a: number, b: number) => a + r() * (b - a);
      for (let i = 0; i < 14; i++) box(R(0.08, 0.18), 0.012, R(0.06, 0.14), 0xb9b2a6, R(-0.32, 0.32), 0.512, R(BELT_START, BELT_END), g);
      const [m] = k.bake(g);
      m.removeFromParent();
      return m.geometry;
    });
    const m = new THREE.Mesh(geo.clone(), k.mat(0xffffff, {vertexColors: true}));
    m.castShadow = false;
    m.receiveShadow = true;
    return m;
  }

  // ---------- 厂区静态部分：底色、黄线、验收台、仓库展台（按颜色缓存） ----------
  const zoneTemplates = new Map<number, THREE.Group>();
  function zoneStatic(color: number): THREE.Object3D {
    let tpl = zoneTemplates.get(color);
    if (!tpl) {
      const g = new THREE.Group();
      for (const s of [-1, 1]) box(0.06, 0.01, 13.6, 0xf2c14e, (ZW / 2 - 0.2) * s, 0.006, 0, g);
      box(ZW - 0.4, 0.01, 0.06, 0xf2c14e, 0, 0.006, TABLE_Z + 0.75, g);
      // 验收台
      box(TABLE_W + 0.3, 0.5, 0.95, 0xe9e2d4, 0, 0.25, TABLE_Z, g);
      box(TABLE_W + 0.34, 0.05, 0.99, 0x8c6f5a, 0, 0.52, TABLE_Z, g);
      box(TABLE_W + 0.36, 0.03, 0.06, color, 0, 0.47, TABLE_Z + 0.49, g);
      box(0.035, 0.5, 0.035, 0x55595f, TABLE_W / 2 + 0.35, 0.72, TABLE_Z, g);
      // 仓库：两级阶梯展台，前低后高
      box(SHELF_W + 0.1, 0.55, 0.7, 0x8c6f5a, 0, 0.275, SHELF_Z - 0.35, g);
      box(SHELF_W + 0.1, 0.15, 0.7, 0x9c7d66, 0, 0.075, SHELF_Z + 0.35, g);
      box(SHELF_W + 0.14, 0.03, 0.06, color, 0, 0.565, SHELF_Z - 0.02, g);
      box(SHELF_W + 0.14, 0.03, 0.06, color, 0, 0.165, SHELF_Z + 0.68, g);
      k.bake(g);
      ownTree(g);
      tpl = g;
      zoneTemplates.set(color, tpl);
    }
    return tpl.clone();
  }

  /** 车间外壳：地板之外的底座、墙、踢脚线、管道、角落杂物。宽度变化时整体重建。 */
  function room(x0: number, x1: number): THREE.Group {
    const W = x1 - x0, cx = (x0 + x1) / 2;
    const g = new THREE.Group();
    box(W + 0.3, 0.35, D + 0.3, 0xb7a487, cx, -0.185, 0, g);
    const wall = 0xeee7dc;
    box(W + 0.2, 2.8, 0.2, wall, cx - 0.1, 1.4, -D / 2 - 0.1, g);
    box(0.2, 2.8, D, wall, x0 - 0.1, 1.4, 0, g);
    box(W + 0.2, 0.4, 0.06, 0xd4c3a8, cx - 0.1, 0.2, -D / 2 + 0.03, g);
    box(0.06, 0.4, D, 0xd4c3a8, x0 + 0.03, 0.2, 0, g);
    for (const [y, col] of [[2.62, 0x9aa3b2], [2.42, 0xc96f53]]) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, W, 12), mat(col, {roughness: 0.5, metalness: 0.3}));
      p.rotation.z = Math.PI / 2; p.position.set(cx, y, -D / 2 + 0.12); g.add(p);
    }
    for (const [x, z, col] of [[0.5, -6.8, 0x3a86ff], [1.2, -6.9, 0xe07a5f], [0.5, -6.1, 0x2a9d8f]]) {
      cyl(0.28, 0.28, 0.75, mat(col, {roughness: 0.5}), x0 + x, 0.375, z, g, 16);
    }
    box(0.7, 0.7, 0.7, 0xc9a06a, x0 + 0.5, 0.35, 6.8, g);
    box(0.55, 0.55, 0.55, 0xc9a06a, x0 + 1.3, 0.275, 6.9, g);
    box(0.5, 0.5, 0.5, 0xd6b07a, x0 + 0.55, 0.95, 6.8, g);
    k.bake(g);
    return g;
  }

  return {worker, buildProduct, forklift, lineStatic, dust, zoneStatic, room, box, cyl};
}

export type Models = ReturnType<typeof createModels>;

/** 由解说字幕推出主 agent 此刻的动作。 */
export function activityMode(activity: string): string {
  if (/^改|写回复/.test(activity)) return "hammer";
  if (/^跑命令/.test(activity)) return "lever";
  if (/^读|查网页/.test(activity)) return "read";
  if (/^搜索/.test(activity)) return "scan";
  if (/^派子 agent/.test(activity)) return "call";
  if (/思考|新指令/.test(activity)) return "think";
  return "work";
}

/**
 * 角色动作。干活类动作幅度要在全景缩放下也看得出来：手臂摆动约 ±40°，身体有起伏和前倾。
 * 嘴巴已并入头部网格，不再张嘴。
 */
export function animChar(c: Char, dt: number, t: number, mode: string) {
  const k = 1 - Math.exp(-dt * 12);
  const ph = t + c.phase;
  let aL = 0, aR = 0, hx = 0, hy = 0, bob = 0, lean = 0, turn = 0;
  switch (mode) {
    case "work": // 两手交替在台面上装配
      aL = -1.25 + Math.sin(ph * 7) * 0.7; aR = -1.25 + Math.sin(ph * 7 + Math.PI) * 0.7;
      hx = 0.35; bob = Math.abs(Math.sin(ph * 7)) * 0.05; lean = 0.18; break;
    case "hammer": { // 右手举高砸下，左手扶件
      const u = (ph * 2.2) % 1, hit = u < 0.75 ? u / 0.75 : 1 - (u - 0.75) / 0.25;
      aR = -0.9 - hit * 2.0; aL = -1.0; hx = 0.4; lean = 0.15 + (1 - hit) * 0.12; bob = (1 - hit) * 0.04; break;
    }
    case "lever": { // 双手拉操纵杆，身体后仰
      const u = (Math.sin(ph * 2.6) + 1) / 2;
      aL = aR = -2.2 + u * 1.3; lean = -0.12 + u * 0.3; bob = u * 0.04; hx = 0.1; break;
    }
    case "read": // 一手托着看，一手翻页，头缓慢左右
      aL = -1.5; aR = -1.1 + Math.max(0, Math.sin(ph * 1.6)) * 0.8; hx = 0.45; hy = Math.sin(ph * 0.9) * 0.25; lean = 0.1; break;
    case "scan": // 左右张望找东西，身体跟着转
      hy = Math.sin(ph * 1.8) * 0.8; turn = Math.sin(ph * 1.8) * 0.35; aL = -0.4; aR = -2.6 + Math.sin(ph * 1.8) * 0.15; hx = -0.1; break;
    case "call": // 举手招呼子 agent
      aR = -2.9 + Math.sin(ph * 9) * 0.45; aL = -0.3; hy = Math.sin(ph * 2) * 0.35; bob = Math.abs(Math.sin(ph * 4)) * 0.04; break;
    case "think": // 挠头，偶尔点头
      aR = -2.5 + Math.sin(ph * 10) * 0.15; aL = -0.2; hx = -0.15 + Math.max(0, Math.sin(ph * 1.2)) * 0.25; hy = 0.25; break;
    case "wave":
      aR = -2.8 + Math.sin(ph * 8) * 0.45; aL = -0.2; hy = Math.sin(ph * 2) * 0.35; break;
    case "tired":
      aR = -2.3 + Math.sin(ph * 2) * 0.08; aL = -0.1; hx = 0.35; lean = 0.08; break;
    case "panic":
      aL = -2.6 + Math.sin(ph * 6) * 0.3; aR = -2.6 + Math.sin(ph * 6 + 1) * 0.3; hy = Math.sin(ph * 4) * 0.5; bob = Math.abs(Math.sin(ph * 6)) * 0.05; break;
    case "walk": // 走路：手臂前后摆，身体起伏
      aL = Math.sin(ph * 9) * 0.6; aR = -Math.sin(ph * 9) * 0.6; bob = Math.abs(Math.sin(ph * 9)) * 0.05; hx = 0.05; break;
    case "idle":
      aL = aR = -0.15; hy = Math.sin(ph * 0.6) * 0.5; break;
    case "check":
      aL = -0.9; aR = -0.4 + Math.sin(ph * 1.5) * 0.3; hx = 0.3; hy = Math.sin(ph * 0.7) * 0.4; break;
  }
  c.arms[0].rotation.x += (aL - c.arms[0].rotation.x) * k;
  c.arms[1].rotation.x += (aR - c.arms[1].rotation.x) * k;
  c.head.rotation.x += (hx - c.head.rotation.x) * k;
  c.head.rotation.y += (hy - c.head.rotation.y) * k;
  c.body.rotation.x += (lean - c.body.rotation.x) * k;
  c.body.rotation.y += (turn - c.body.rotation.y) * k;
  c.body.position.y = bob;
  c.blink -= dt;
  if (c.blink < 0) c.blink = 2.5 + Math.random() * 2.5;
  c.eyes.scale.y = c.blink < 0.12 || mode === "tired" ? 0.2 : 1;
}
