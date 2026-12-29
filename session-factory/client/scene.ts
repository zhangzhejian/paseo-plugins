// 会话工厂 3D 场景：把 Snapshot 画成车间。每个项目一个区，运行中的会话是流水线，
// 交付的产品摆在区出口验收台，今天归档的进仓库展台。update() 做增量 diff，不整场景重建。
import * as THREE from "./vendor/three";
import {OrbitControls} from "./vendor/three";
import {reworksOf, type FactorySession, type Snapshot} from "../shared/model";
import {Kit, canvasTexture, clamp, drawSign, hex, newCanvas, seeded} from "./scene-kit";
import {
  BELT_END, BELT_START, D, HEAD_Z, LANE_Z, SHELF_COLS, SHELF_ROWS, SLOT_X, TABLE_SLOTS, TABLE_W, TABLE_Z,
  WORKER_POS, ZW, activityMode, animChar, createModels, shelfSlot, tableSlot,
  type Char, type Forklift, type Mode, type Models, type ProductSpec,
} from "./scene-models";

export interface FactoryScene {
  update(snapshot: Snapshot): void;
  focus(id: string): void;
  resize(): void;
  dispose(): void;
}

// ---------- 规则常量 ----------
const MAX_ZONES = 4;            // 独立项目区上限；其余合并进“其他”
const MAX_LINES = 4;            // 每区流水线上限
const COLD_MIN = 60;            // 等待超过 60 分钟：线放凉、产品生锈
const GOLD_TOKENS = 400_000;    // 金边阈值
const OTHER = "\u0000other";
const FRAME_MS = 33;            // 30fps 上限
const PALETTE = [0xe07a5f, 0x3a86ff, 0x2a9d8f, 0x9b5de5, 0xf2a541, 0xe63973, 0x588157, 0x4361ee];
const OTHER_COLOR = 0x8a7f72;
const LINE_STATES = new Set(["running", "decision", "blocked"]);
const STATE_COLOR: Record<string, string> = {running: "#22c55e", decision: "#f59e0b", blocked: "#ef4444", cold: "#94a3b8"};

const minutes = (from: string | null, to: number) => (from ? Math.max(0, (to - Date.parse(from)) / 60000) : 0);

// ---------- 视图对象 ----------
interface ProductView {
  id: string;
  obj: THREE.Group;
  key: string;
  place: "line" | "table" | "lift" | "shelf";
  tween: {from: THREE.Vector3; t: number; dur: number; arc: number; s0: number} | null;
  pop: number | null;      // 出现动画进度
  maxRust: number;
  job: boolean;            // 等叉车运进仓库
  order: number;           // 展台排序（归档时间）
}
interface LineView {
  g: THREE.Group;
  zone: ZoneView;
  slot: number;
  beltTex: THREE.Texture;
  beltMat: THREE.MeshStandardMaterial;
  lights: THREE.MeshStandardMaterial[];
  foreman: Char;
  workers: Char[];
  sign: THREE.Group;
  signBoard: THREE.Mesh;
  smoke: THREE.Mesh[];
  dust: THREE.Mesh;
  title: {canvas: HTMLCanvasElement; tex: THREE.CanvasTexture; mat: THREE.MeshBasicMaterial; text: string};
  grow: number | null;
  shrink: number | null;
  seed: () => number;
}
interface ZoneView {
  key: string;
  label: string;
  color: number;
  g: THREE.Group;
  targetX: number;
  grow: number | null;
  slots: (SessionView | null)[];
  overflow: number;
  table: ProductView[];
  shelf: ProductView[];
  lift: Forklift & {path: {p: THREE.Vector3; act?: "load" | "drop"; item?: ProductView}[]; cargo: ProductView | null};
  lamp: THREE.MeshStandardMaterial;
  sign: {canvas: HTMLCanvasElement; tex: THREE.CanvasTexture; mat: THREE.MeshBasicMaterial; text: string};
  plus: {canvas: HTMLCanvasElement; tex: THREE.CanvasTexture; mat: THREE.MeshBasicMaterial; text: string; mesh: THREE.Mesh; n: number};
}
interface SessionView {
  s: FactorySession;
  zone: ZoneView;
  line: LineView | null;
  product: ProductView | null;
  abandoned: boolean;      // 没交付就归档：半成品
}

export function createFactoryScene(container: HTMLElement, opts: {onSelect(id: string): void; debug?: boolean}): FactoryScene {
  const kit = new Kit();
  const M: Models = createModels(kit);

  // ---------- 渲染器、相机、控制（省电：30fps、像素比 ≤1.5、阴影 1024 PCF 每 0.2 秒更新） ----------
  const renderer = new THREE.WebGLRenderer({antialias: true, alpha: true, powerPreference: "low-power"});
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  const canvas = renderer.domElement;
  canvas.style.display = "block";
  canvas.style.width = "100%";
  canvas.style.height = "100%";
  canvas.style.touchAction = "none";
  container.appendChild(canvas);

  const scene = new THREE.Scene();
  const VIEW = 25;
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 400);
  const HOME_DIR = new THREE.Vector3(17.4, 19, 21.6);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.minPolarAngle = 0.5;
  controls.maxPolarAngle = 1.15;
  controls.minAzimuthAngle = 0.12;
  controls.maxAzimuthAngle = Math.PI / 2 - 0.12;
  controls.minZoom = 0.3;
  controls.maxZoom = 4;
  camera.position.copy(HOME_DIR);
  controls.target.set(0, 0, 0);
  let userMoved = false;
  controls.addEventListener("start", () => { userMoved = true; camTween = null; });

  scene.add(new THREE.HemisphereLight(0xfffaf0, 0xc9b9a0, 1.5));
  const sun = new THREE.DirectionalLight(0xfff1dd, 1.9);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;
  scene.add(sun, sun.target);

  // ---------- 共享贴图 ----------
  const beltBase = kit.own((() => {
    const c = newCanvas(64, 64);
    const g = c.getContext("2d")!;
    g.fillStyle = "#3a3d42"; g.fillRect(0, 0, 64, 64);
    g.fillStyle = "#4b4f56"; g.fillRect(0, 0, 64, 10);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(1, 10);
    return t;
  })());
  const signMat = (text: string) => {
    const c = newCanvas(128, 96);
    const g = c.getContext("2d")!;
    g.fillStyle = "#fff4dd"; g.fillRect(0, 0, 128, 96); g.fillStyle = "#f59e0b"; g.fillRect(0, 0, 128, 12);
    g.fillStyle = "#8a4b00"; g.font = "700 40px -apple-system, \"PingFang SC\", sans-serif"; g.textAlign = "center"; g.fillText(text, 64, 68);
    return kit.own(new THREE.MeshBasicMaterial({map: kit.own(canvasTexture(c)), side: THREE.DoubleSide}));
  };
  const askMat = signMat("A / B ?");
  const permMat = signMat("批准？");
  const floorTex = kit.own((() => {
    const c = newCanvas(48, 48);
    const g = c.getContext("2d")!;
    g.fillStyle = "#dcd0bc"; g.fillRect(0, 0, 48, 48);
    g.fillStyle = "#e2d6c3"; g.fillRect(24, 0, 24, 24); g.fillRect(0, 24, 24, 24);
    const t = canvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.NearestFilter;
    return t;
  })());
  const floorMat = kit.own(new THREE.MeshStandardMaterial({map: floorTex, roughness: 0.95}));
  const floor = new THREE.Mesh(kit.own(new THREE.PlaneGeometry(1, 1)), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);
  const smokeGeo = kit.own(new THREE.SphereGeometry(0.16, 10, 8));
  const titleGeo = kit.own(new THREE.PlaneGeometry(2.0, 0.6));
  const boardGeo = kit.own(new THREE.PlaneGeometry(0.62, 0.46));
  const lightGeo = kit.own(new THREE.CylinderGeometry(0.08, 0.08, 0.14, 14));
  const beltGeo = kit.own(new THREE.PlaneGeometry(0.74, BELT_END - BELT_START + 0.6));
  const zoneSignGeo = kit.own(new THREE.PlaneGeometry(5.0, 1.0));
  const tintGeo = kit.own(new THREE.PlaneGeometry(ZW - 0.4, 13.6));
  const plusGeo = kit.own(new THREE.PlaneGeometry(0.9, 0.3));
  const wareGeo = kit.own(new THREE.PlaneGeometry(1.6, 0.4));
  const lampGeo = kit.own(new THREE.SphereGeometry(0.09, 14, 10));
  const wareMats = new Map<number, THREE.MeshBasicMaterial>();
  // 项目颜色：首次出现时依次分配调色板里没用过的颜色，之后保持不变
  const projectColors = new Map<string, number>();
  const colorOf = (key: string) => {
    let c = projectColors.get(key);
    if (c == null) {
      const used = new Set(projectColors.values());
      c = PALETTE.find((x) => !used.has(x)) ?? PALETTE[projectColors.size % PALETTE.length];
      projectColors.set(key, c);
    }
    return c;
  };
  const tintMats = new Map<number, THREE.MeshStandardMaterial>();

  let roomObj: THREE.Group | null = null;
  let roomZones = -1;
  const zones = new Map<string, ZoneView>();
  const views = new Map<string, SessionView>();
  const dying: LineView[] = [];       // 正在拆除的线
  let initialized = false;
  let zoneCount = 0;

  // ---------- 文字牌 ----------
  function makeSign(w: number, h: number) {
    const canvas = newCanvas(w, h);
    const tex = canvasTexture(canvas);
    return {canvas, tex, mat: new THREE.MeshBasicMaterial({map: tex}), text: ""};
  }
  function setSign(sg: {canvas: HTMLCanvasElement; tex: THREE.Texture; text: string}, lines: {text: string; size: number; color?: string}[], bar: string) {
    const key = bar + lines.map((l) => l.text).join("\n");
    if (sg.text === key) return;
    sg.text = key;
    drawSign(sg.canvas, lines, bar);
    sg.tex.needsUpdate = true;
  }

  // ---------- 区 ----------
  function createZone(key: string, label: string, color: number): ZoneView {
    const g = new THREE.Group();
    g.add(M.zoneStatic(color));
    let tm = tintMats.get(color);
    if (!tm) { tm = new THREE.MeshStandardMaterial({color, transparent: true, opacity: 0.08}); tintMats.set(color, tm); }
    const tint = new THREE.Mesh(tintGeo, tm);
    tint.rotation.x = -Math.PI / 2; tint.position.y = 0.004; tint.receiveShadow = true;
    g.add(tint);
    const sign = makeSign(640, 128);
    const sm = new THREE.Mesh(zoneSignGeo, sign.mat);
    sm.position.set(0, 1.6, -D / 2 + 0.02);
    g.add(sm);
    let wm = wareMats.get(color);
    if (!wm) {
      const c = newCanvas(256, 64);
      drawSign(c, [{text: "仓库", size: 34}], hex(color));
      wm = new THREE.MeshBasicMaterial({map: canvasTexture(c)});
      wareMats.set(color, wm);
    }
    const ware = new THREE.Mesh(wareGeo, wm);
    ware.position.set(-3.4, 0.33, 4.64);
    g.add(ware);
    const lamp = new THREE.MeshStandardMaterial({color: 0x10b981, emissive: 0x10b981, emissiveIntensity: 0.05});
    const lm = new THREE.Mesh(lampGeo, lamp);
    lm.position.set(TABLE_W / 2 + 0.35, 1.0, TABLE_Z);
    g.add(lm);
    const plusC = makeSign(256, 86);
    const plusMesh = new THREE.Mesh(plusGeo, plusC.mat);
    plusMesh.position.set(TABLE_W / 2 - 0.45, 0.3, TABLE_Z + 0.49);
    plusMesh.visible = false;
    g.add(plusMesh);
    const fl = M.forklift();
    fl.home.set(ZW / 2 - 0.75, 0, LANE_Z + 0.25);
    fl.g.position.copy(fl.home);
    g.add(fl.g);
    scene.add(g);
    const z: ZoneView = {
      key, label, color, g, targetX: 0, grow: null, slots: Array(MAX_LINES).fill(null), overflow: 0,
      table: [], shelf: [], lift: {...fl, path: [], cargo: null}, lamp,
      sign, plus: {...plusC, mesh: plusMesh, n: 0},
    };
    zones.set(key, z);
    return z;
  }
  function refreshZoneSign(z: ZoneView) {
    setSign(z.sign, [{text: z.label + (z.overflow ? `   +${z.overflow} 条线` : ""), size: 60}], hex(z.color));
    const n = Math.max(0, z.table.length - TABLE_SLOTS);
    z.plus.mesh.visible = n > 0;
    if (n && n !== z.plus.n) setSign(z.plus, [{text: `+${n}`, size: 52}], "#10b981");
    z.plus.n = n;
  }
  function disposeZone(z: ZoneView) {
    for (const p of [...z.table, ...z.shelf]) disposeProduct(p);
    if (z.lift.cargo) disposeProduct(z.lift.cargo);
    for (const sl of z.slots) if (sl?.line) disposeLine(sl.line);
    for (const L of dying.filter((l) => l.zone === z)) { dying.splice(dying.indexOf(L), 1); disposeLine(L); }
    z.g.removeFromParent();
    z.sign.tex.dispose(); z.sign.mat.dispose();
    z.plus.tex.dispose(); z.plus.mat.dispose();
    z.lamp.dispose();
    zones.delete(z.key);
  }

  // ---------- 流水线 ----------
  function createLine(sv: SessionView, zone: ZoneView, slot: number, instant: boolean): LineView {
    const s = sv.s;
    const g = new THREE.Group();
    g.position.set(SLOT_X[slot], 0, 0);
    g.userData.sid = s.id;
    g.add(M.lineStatic(zone.color));
    const beltTex = beltBase.clone();
    beltTex.needsUpdate = true;
    const beltMat = new THREE.MeshStandardMaterial({map: beltTex, roughness: 0.9});
    const belt = new THREE.Mesh(beltGeo, beltMat);
    belt.rotation.x = -Math.PI / 2; belt.position.set(0, 0.505, (BELT_START + BELT_END) / 2 - 0.15); belt.receiveShadow = true;
    g.add(belt);
    const lights = [0xef4444, 0xf59e0b, 0x22c55e].map((c, i) => {
      const m = new THREE.MeshStandardMaterial({color: c, emissive: c, emissiveIntensity: 0.1, roughness: 0.4});
      const o = new THREE.Mesh(lightGeo, m);
      o.position.set(0.42, 1.68 - i * 0.15, -5.25); g.add(o);
      return m;
    });
    const seed = seeded(s.id);
    const foreman = M.worker(seed, zone.color, true, s.provider);
    foreman.root.position.copy(FOREMAN_HOME);
    foreman.root.rotation.y = Math.PI / 4;
    g.add(foreman.root);
    const sign = new THREE.Group();
    sign.position.set(-1.05, 1.62, -4.7);
    const signBoard = new THREE.Mesh(boardGeo, askMat);
    signBoard.rotation.y = Math.PI / 4;
    sign.add(signBoard);
    M.box(0.03, 0.4, 0.03, 0x6b5a4a, 0, -0.35, 0, sign);
    sign.visible = false;
    g.add(sign);
    const dust = M.dust();
    dust.visible = false;
    g.add(dust);
    const title = makeSign(512, 150);
    const tm = new THREE.Mesh(titleGeo, title.mat);
    tm.position.set(0, 2.25, -5.3);
    tm.rotation.y = Math.PI / 4;
    g.add(tm);
    zone.g.add(g);
    const L: LineView = {
      g, zone, slot, beltTex, beltMat, lights, foreman, workers: [], sign, signBoard, smoke: [], dust, title,
      grow: instant ? null : 0, shrink: null, seed,
    };
    if (!instant) g.scale.set(1, 0.01, 1);
    zone.slots[slot] = sv;
    return L;
  }
  function syncLine(L: LineView, s: FactorySession, now: number) {
    // 工人：第 1 个是工头，其余按 workers 数（上限 4）增删
    const want = clamp(s.workers, 1, 4) - 1;
    while (L.workers.length < want) {
      const w = M.worker(L.seed, L.zone.color, false, s.provider);
      const [x, z] = WORKER_POS[L.workers.length];
      w.root.position.set(x, 0, z);
      w.root.rotation.y = x < 0 ? Math.PI / 2 : -Math.PI / 2;
      w.root.userData.pop = initialized ? 0 : null;
      if (initialized) w.root.scale.setScalar(0.01);
      L.g.add(w.root);
      L.workers.push(w);
    }
    while (L.workers.length > want) L.workers.pop()!.root.removeFromParent();
    L.signBoard.material = s.permission ? permMat : askMat;
    // 线头标题牌：标题 + 状态
    const wait = Math.round(minutes(s.waitingSince, now));
    const cold = wait >= COLD_MIN;
    let status = "生产中", col = STATE_COLOR.running;
    if (s.state === "decision") { status = `${cold ? "放凉了" : s.permission ? "等你批准" : "等你决定"} · ${wait} 分`; col = cold ? STATE_COLOR.cold : STATE_COLOR.decision; }
    else if (s.state === "blocked") { status = `受阻 · ${wait} 分`; col = STATE_COLOR.blocked; }
    setSign(L.title, [{text: s.title, size: 50}, {text: status, size: 38, color: col}], col);
  }
  function disposeLine(L: LineView) {
    L.g.removeFromParent();
    L.beltTex.dispose(); L.beltMat.dispose();
    for (const m of L.lights) m.dispose();
    for (const m of L.smoke) (m.material as THREE.Material).dispose();
    L.title.tex.dispose(); L.title.mat.dispose();
    L.dust.geometry.dispose();
  }
  function retireLine(sv: SessionView, instant = false) {
    const L = sv.line;
    if (!L) return;
    sv.line = null;
    if (L.zone.slots[L.slot] === sv) L.zone.slots[L.slot] = null;
    if (instant || !initialized) { disposeLine(L); return; }
    L.grow = null;
    L.shrink = 0;
    dying.push(L);
  }

  // ---------- 产品 ----------
  function specOf(sv: SessionView, now: number, prevRust: number): ProductSpec {
    const s = sv.s;
    const end = s.archivedAt ? Date.parse(s.archivedAt) : now;
    const w = minutes(s.waitingSince, end);
    let rust = w >= COLD_MIN ? clamp((w - COLD_MIN) / 200, 0.15, 1) : 0;
    rust = Math.round(Math.max(rust, prevRust) * 10) / 10;
    return {seed: s.id, kind: s.kind, color: colorOf(s.project), subagents: Math.min(4, s.subagents),
      reworks: Math.min(3, reworksOf(s)), gold: s.tokens >= GOLD_TOKENS, rust};
  }
  /** 确保会话有产品且外观与当前数据一致；外观键变了才重建几何体。 */
  function ensureProduct(sv: SessionView, mode: Mode, now: number): ProductView {
    const spec = specOf(sv, now, sv.product?.maxRust ?? 0);
    const key = `${mode}|${JSON.stringify(spec)}`;
    let p = sv.product;
    if (!p) {
      const obj = M.buildProduct(spec, mode);
      obj.userData.sid = sv.s.id;
      p = {id: sv.s.id, obj, key, place: "line", tween: null, pop: null, maxRust: spec.rust, job: false, order: 0};
      sv.product = p;
    } else if (p.key !== key) {
      const fresh = M.buildProduct(spec, mode);
      for (const c of [...p.obj.children]) { c.removeFromParent(); (c as THREE.Mesh).geometry?.dispose(); }
      for (const c of [...fresh.children]) p.obj.add(c);
      p.key = key;
      p.maxRust = spec.rust;
    }
    return p;
  }
  function disposeProduct(p: ProductView) {
    p.obj.removeFromParent();
    p.obj.traverse((o) => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).geometry.dispose(); });
  }
  function unlist(p: ProductView, z: ZoneView) {
    for (const arr of [z.table, z.shelf]) { const i = arr.indexOf(p); if (i >= 0) arr.splice(i, 1); }
    if (z.lift.cargo === p) { z.lift.cargo = null; z.lift.path = [{p: z.lift.home.clone()}]; }
    z.lift.path = z.lift.path.filter((w) => w.item !== p);
    p.job = false;
  }
  function dropProduct(sv: SessionView) {
    if (!sv.product) return;
    unlist(sv.product, sv.zone);
    disposeProduct(sv.product);
    sv.product = null;
  }
  /** 把产品挪到某个父节点并补间到目标位置（世界坐标连续）。 */
  function moveTo(p: ProductView, parent: THREE.Object3D, instant: boolean, arc = 0.8) {
    parent.attach(p.obj);
    if (instant) { p.tween = null; return; }
    p.tween = {from: p.obj.position.clone(), t: 0, dur: 1.1, arc, s0: p.obj.scale.x};
  }
  function toTable(sv: SessionView, instant: boolean, queue: boolean, now: number) {
    const z = sv.zone;
    const p = ensureProduct(sv, sv.abandoned ? "half" : "final", now);
    if (sv.line) {
      // 线尾产品挪上验收台，线拆除
      moveTo(p, z.g, instant);
      retireLine(sv, instant);
    } else if (p.place === "shelf" || !p.obj.parent) {
      unlist(p, z);
      if (!p.obj.parent) {
        z.g.add(p.obj);
        p.obj.position.copy(tableSlot(Math.min(z.table.length, TABLE_SLOTS - 1)));
        p.pop = instant ? null : 0;
        if (!instant) p.obj.scale.setScalar(0.001);
      }
      else moveTo(p, z.g, instant);
    }
    if (p.place !== "table" && p.place !== "lift") { p.place = "table"; z.table.push(p); }
    if (queue && !p.job && p.place === "table") p.job = true;
  }
  function toShelf(sv: SessionView, instant: boolean, now: number) {
    const z = sv.zone;
    const p = ensureProduct(sv, sv.abandoned ? "half" : "final", now);
    p.order = sv.s.archivedAt ? Date.parse(sv.s.archivedAt) : now;
    if (p.place === "shelf" && p.obj.parent) return;
    unlist(p, z);
    if (sv.line) retireLine(sv, true);
    z.g.attach(p.obj);
    p.place = "shelf";
    p.tween = null;
    p.pop = instant ? null : 0;
    if (!instant) p.obj.scale.setScalar(0.001);
    z.shelf.push(p);
    z.shelf.sort((a, b) => a.order - b.order);
    layoutShelf(z);
  }
  function layoutShelf(z: ZoneView) {
    const cap = SHELF_COLS * SHELF_ROWS;
    const hide = Math.max(0, z.shelf.length - cap);
    z.shelf.forEach((p, i) => {
      p.obj.visible = i >= hide;
      if (!p.obj.visible) return;
      p.obj.position.copy(shelfSlot(i - hide));
      p.obj.rotation.set(0, 0, 0);
      if (p.pop == null) p.obj.scale.setScalar(0.92);
    });
  }

  // ---------- diff ----------
  function update(snap: Snapshot) {
    if (disposed) return;
    const now = Date.now();
    const first = !initialized;
    // 1. 分区：有未归档会话的项目按未归档数排序，前 4 个独立成区，其余并入“其他”
    const open = new Map<string, number>();
    for (const s of snap.sessions) if (s.state !== "archived") open.set(s.project, (open.get(s.project) ?? 0) + 1);
    // 数量相同时已有的区排前面（按原顺序），避免同票项目来回换区
    const prevIdx = (k: string) => { const z = zones.get(k); return z ? z.targetX / ZW : Infinity; };
    const own = [...open].sort((a, b) => b[1] - a[1] || prevIdx(a[0]) - prevIdx(b[0]) || a[0].localeCompare(b[0]))
      .slice(0, MAX_ZONES).map(([k]) => k);
    for (const k of own) colorOf(k);   // 先给有区的项目分色，保证区与区颜色不同
    const zoneKeyOf = (s: FactorySession) => (own.includes(s.project) ? s.project : OTHER);
    const order = [...own];
    if (snap.sessions.some((s) => !own.includes(s.project))) order.push(OTHER);
    const labelOf = (key: string) => key === OTHER ? "其他"
      : snap.projects.find((p) => p.key === key)?.label ?? snap.sessions.find((s) => s.project === key)?.projectLabel ?? key;
    order.forEach((key, i) => {
      let z = zones.get(key);
      if (!z) {
        z = createZone(key, labelOf(key), key === OTHER ? OTHER_COLOR : colorOf(key));
        z.g.position.x = i * ZW;
        if (!first) { z.grow = 0; z.g.scale.set(1, 0.01, 1); }
      }
      z.label = labelOf(key);
      z.targetX = i * ZW;
    });

    // 2. 每区挑出要显示的流水线：已有线的保持不动，空位按 决定 > 受阻 > 运行、创建时间先后补上
    const shown = new Set<string>();
    const rank: Record<string, number> = {decision: 0, blocked: 1, running: 2};
    for (const key of order) {
      const z = zones.get(key)!;
      const cands = snap.sessions.filter((s) => zoneKeyOf(s) === key && LINE_STATES.has(s.state));
      const keep = cands.filter((s) => { const v = views.get(s.id); return v?.line && v.zone === z; });
      const rest = cands.filter((s) => !keep.includes(s)).sort((a, b) => rank[a.state] - rank[b.state] || a.createdAt.localeCompare(b.createdAt));
      const pick = [...keep, ...rest].slice(0, MAX_LINES);
      for (const s of pick) shown.add(s.id);
      z.overflow = cands.length - pick.length;
    }

    // 先腾出不再显示的线占的槽位（线本身稍后拆除）
    for (const z of zones.values()) z.slots.forEach((sv, i) => { if (sv && (!shown.has(sv.s.id) || zoneKeyOf(sv.s) !== z.key)) z.slots[i] = null; });

    // 3. 逐会话对齐
    const seen = new Set<string>();
    for (const s of snap.sessions) {
      seen.add(s.id);
      const zone = zones.get(zoneKeyOf(s))!;
      let sv = views.get(s.id);
      const prev = sv?.s.state;
      if (!sv) { sv = {s, zone, line: null, product: null, abandoned: false}; views.set(s.id, sv); }
      let instant = first;
      if (sv.zone !== zone) {
        // 换区（项目排名变化）：不播动画，直接搬
        retireLine(sv, true);
        dropProduct(sv);
        sv.zone = zone;
        instant = true;
      }
      sv.s = s;
      if (LINE_STATES.has(s.state)) {
        sv.abandoned = false;
        if (sv.product && sv.product.place !== "line") dropProduct(sv);   // 返工或取消归档：回到线上
        if (shown.has(s.id)) {
          if (!sv.line) {
            const slot = zone.slots.indexOf(null);
            sv.line = createLine(sv, zone, slot, instant);
          }
          syncLine(sv.line, s, now);
          const p = ensureProduct(sv, s.state === "blocked" ? "half" : "wip", now);
          if (p.obj.parent !== sv.line.g) { sv.line.g.add(p.obj); p.place = "line"; }
        } else if (sv.line) {
          dropProduct(sv);
          retireLine(sv);
        }
      } else if (s.state === "delivered") {
        toTable(sv, instant, false, now);
      } else {
        if (prev && LINE_STATES.has(prev)) sv.abandoned = true;
        if (instant || !prev || !sv.product) toShelf(sv, instant, now);
        else if (sv.product.place === "shelf") toShelf(sv, true, now);
        else toTable(sv, false, true, now);   // 叉车运进仓库
      }
    }
    // 4. 消失的会话
    for (const [id, sv] of views) {
      if (seen.has(id)) continue;
      retireLine(sv);
      dropProduct(sv);
      views.delete(id);
    }
    // 5. 不再需要的区
    for (const z of [...zones.values()]) if (!order.includes(z.key)) disposeZone(z);
    for (const z of zones.values()) refreshZoneSign(z);

    // 6. 车间外壳随区数变化
    zoneCount = order.length;
    if (zoneCount !== roomZones) {
      roomZones = zoneCount;
      const n = Math.max(1, zoneCount);
      const x0 = -ZW / 2 - 1.4, x1 = (n - 1) * ZW + ZW / 2 + 0.3;
      if (roomObj) {
        roomObj.removeFromParent();
        roomObj.traverse((o) => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).geometry.dispose(); });
      }
      roomObj = M.room(x0, x1);
      scene.add(roomObj);
      floor.scale.set(x1 - x0, D, 1);
      floor.position.set((x0 + x1) / 2, 0, 0);
      floorTex.repeat.set(x1 - x0, D);
      const cx = (x0 + x1) / 2, half = Math.max(x1 - x0, D) / 2 + 3;
      sun.target.position.set(cx, 0, 0);
      sun.position.set(cx + 8, 16, 11);
      Object.assign(sun.shadow.camera, {left: -half, right: half, top: half, bottom: -half, near: 1, far: 80});
      sun.shadow.camera.updateProjectionMatrix();
      bounds.set(new THREE.Vector3(x0, 0, -D / 2), new THREE.Vector3(x1, 2.8, D / 2));
      if (first || !userMoved) fitHome(!first);
    }
    initialized = true;
    renderer.shadowMap.needsUpdate = true;
  }

  // ---------- 相机 ----------
  const bounds = new THREE.Box3(new THREE.Vector3(-5, 0, -7.5), new THREE.Vector3(5, 2.8, 7.5));
  let camTween: {t: number; ft: THREE.Vector3; tt: THREE.Vector3; fp: THREE.Vector3; tp: THREE.Vector3; fz: number; tz: number} | null = null;
  function fitZoom(): number {
    const w = container.clientWidth || 1, h = container.clientHeight || 1;
    const dir = HOME_DIR.clone().normalize();
    const right = new THREE.Vector3(0, 1, 0).cross(dir).normalize();
    const up = dir.clone().cross(right).normalize();
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < 8; i++) {
      const p = new THREE.Vector3(i & 1 ? bounds.max.x : bounds.min.x, i & 2 ? bounds.max.y : bounds.min.y, i & 4 ? bounds.max.z : bounds.min.z);
      const x = p.dot(right), y = p.dot(up);
      minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
    }
    return Math.min((VIEW * (w / h)) / (maxX - minX), VIEW / (maxY - minY)) * 0.96;
  }
  function flyTo(target: THREE.Vector3, zoom: number, animate: boolean) {
    const pos = target.clone().add(HOME_DIR);
    if (!animate) {
      controls.target.copy(target); camera.position.copy(pos); camera.zoom = zoom; camera.updateProjectionMatrix();
      camTween = null;
      return;
    }
    camTween = {t: 0, ft: controls.target.clone(), tt: target, fp: camera.position.clone(), tp: pos, fz: camera.zoom, tz: zoom};
  }
  function fitHome(animate: boolean) {
    flyTo(bounds.getCenter(new THREE.Vector3()).setY(0), clamp(fitZoom(), controls.minZoom, controls.maxZoom), animate);
  }
  function focus(id: string) {
    const sv = views.get(id);
    if (!sv) return;
    const obj = sv.line?.g ?? sv.product?.obj;
    if (!obj) return;
    obj.updateWorldMatrix(true, false);
    const p = new THREE.Vector3().setFromMatrixPosition(obj.matrixWorld);
    if (sv.line) p.z = -2.2;      // 流水线：对准线中段
    p.y = 0;
    userMoved = true;
    flyTo(p, Math.max(camera.zoom, Math.min(controls.maxZoom, fitZoom() * 2.2, 2.2)), true);
    wake();
  }

  function resize() {
    const w = container.clientWidth, h = container.clientHeight;
    if (!w || !h) { stop(); return; }
    renderer.setSize(w, h, false);
    const a = w / h;
    camera.left = (-VIEW * a) / 2; camera.right = (VIEW * a) / 2;
    camera.top = VIEW / 2; camera.bottom = -VIEW / 2;
    camera.updateProjectionMatrix();
    if (initialized && !userMoved) fitHome(false);
    start();
  }

  // ---------- 点击选择 ----------
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  let downAt: [number, number] | null = null;
  const visibleChain = (o: THREE.Object3D | null) => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
  function pickAt(e: PointerEvent): string | null {
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    for (const hit of ray.intersectObjects(scene.children, true)) {
      if (!visibleChain(hit.object)) continue;
      for (let o: THREE.Object3D | null = hit.object; o; o = o.parent) if (o.userData.sid) return o.userData.sid as string;
      return null;   // 第一个可见物体不属于会话：视为点空地
    }
    return null;
  }
  const onDown = (e: PointerEvent) => { downAt = [e.clientX, e.clientY]; };
  const onUp = (e: PointerEvent) => {
    if (!downAt || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 5) return;
    downAt = null;
    const id = pickAt(e);
    if (id) opts.onSelect(id);
  };
  let hoverT = 0;
  const onMove = (e: PointerEvent) => {
    if (e.buttons || performance.now() - hoverT < 100) return;
    hoverT = performance.now();
    canvas.style.cursor = pickAt(e) ? "pointer" : "";
  };
  canvas.addEventListener("pointerdown", onDown);
  canvas.addEventListener("pointerup", onUp);
  canvas.addEventListener("pointermove", onMove);

  // ---------- 每帧 ----------
  const tmp = new THREE.Vector3();
  const FOREMAN_HOME = new THREE.Vector3(-1.05, 0, -4.7);
  /** 平滑转向，走最短的角度。 */
  function turnTo(o: THREE.Object3D, yaw: number, dt: number) {
    let d = yaw - o.rotation.y;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    o.rotation.y += d * (1 - Math.exp(-dt * 8));
  }
  function stepLine(sv: SessionView, L: LineView, dt: number, t: number, now: number) {
    const s = sv.s;
    if (L.grow != null) { L.grow = Math.min(1, L.grow + dt * 2.5); L.g.scale.y = 0.01 + 0.99 * (1 - Math.pow(1 - L.grow, 3)); if (L.grow >= 1) L.grow = null; }
    const wait = minutes(s.waitingSince, now);
    const cold = s.state === "decision" && wait >= COLD_MIN;
    if (s.state === "running") L.beltTex.offset.y -= dt * 0.12;
    const [red, yel, grn] = L.lights;
    red.emissiveIntensity = s.state === "decision" ? (cold ? 0.3 : 0.7 + Math.sin(t * 10) * 0.7) : 0.08;
    yel.emissiveIntensity = s.state === "blocked" ? 0.7 + Math.sin(t * 12) * 0.7 : 0.08;
    grn.emissiveIntensity = s.state === "running" ? 1.1 : 0.08;
    // 半成品沿传送带缓慢前进：真实进度未知，按开工时长渐近推进，停线时冻结
    const p = sv.product;
    if (p && p.place === "line") {
      const until = s.state === "running" || !s.waitingSince ? now : Date.parse(s.waitingSince);
      const prog = Math.min(0.92, 1 - Math.exp(-minutes(s.createdAt, until) / 30));
      p.obj.position.set(0, 0.51, BELT_START + prog * (BELT_END - BELT_START));
      p.obj.rotation.y = 0;
      p.obj.scale.setScalar(0.55 + 0.45 * prog);
    }
    const dustN = cold ? Math.round(clamp((wait - COLD_MIN) / 60, 0.25, 1) * 14) : 0;
    L.dust.visible = dustN > 0;
    L.dust.geometry.setDrawRange(0, dustN * 36);
    if (s.state === "blocked" && !L.smoke.length) {
      for (let i = 0; i < 7; i++) {
        const m = new THREE.Mesh(smokeGeo, new THREE.MeshStandardMaterial({color: 0x8b8b8b, transparent: true, opacity: 0.6, depthWrite: false}));
        m.userData.t = i / 7; L.g.add(m); L.smoke.push(m);
      }
    }
    for (const m of L.smoke) {
      m.visible = s.state === "blocked";
      if (!m.visible) continue;
      m.userData.t = (m.userData.t + dt * 0.45) % 1;
      const u = m.userData.t;
      m.position.set(Math.sin(u * 9 + m.id) * 0.15, 1.45 + u * 1.6, HEAD_Z + Math.cos(u * 7) * 0.1);
      m.scale.setScalar(0.6 + u * 1.6);
      (m.material as THREE.MeshStandardMaterial).opacity = 0.55 * (1 - u);
    }
    // 工头就是主 agent：运行中走到传送带边、面朝半成品，按解说字幕干活；
    // 等你决定、卡住时走回线头控制台举牌。
    const running = s.state === "running";
    const pz = p && p.place === "line" ? p.obj.position.z : BELT_START + 0.6;
    const fr = L.foreman.root;
    tmp.set(running ? -0.72 : FOREMAN_HOME.x, 0, running ? clamp(pz, BELT_START + 0.4, BELT_END - 0.3) : FOREMAN_HOME.z);
    const dx = tmp.x - fr.position.x, dz = tmp.z - fr.position.z, dist = Math.hypot(dx, dz);
    let fm: string;
    if (dist > 0.06) {
      const step = Math.min(dist, dt * 1.8);
      fr.position.x += (dx / dist) * step; fr.position.z += (dz / dist) * step;
      turnTo(fr, Math.atan2(dx, dz), dt);
      fm = "walk";
    } else {
      turnTo(fr, running ? Math.PI / 2 : Math.PI / 4, dt);
      fm = running ? activityMode(s.activity) : s.state === "decision" ? (cold ? "tired" : "wave") : s.state === "blocked" ? "panic" : "idle";
    }
    animChar(L.foreman, dt, t, fm);
    L.sign.visible = s.state === "decision";
    if (L.sign.visible) L.sign.position.y = cold ? 1.3 : 1.62 + Math.sin(t * 3) * 0.05;
    const wm = s.state === "running" ? "work" : s.state === "blocked" ? "panic" : cold ? "tired" : "idle";
    for (const w of L.workers) {
      if (w.root.userData.pop != null) {
        w.root.userData.pop = Math.min(1, w.root.userData.pop + dt * 3);
        w.root.scale.setScalar(0.82 * Math.max(0.01, w.root.userData.pop));
        if (w.root.userData.pop >= 1) w.root.userData.pop = null;
      }
      animChar(w, dt, t, wm);
    }
  }
  function stepProduct(p: ProductView, target: THREE.Vector3 | null, scale: number, dt: number) {
    if (p.tween && target) {
      const tw = p.tween;
      tw.t = Math.min(1, tw.t + dt / tw.dur);
      const u = tw.t * tw.t * (3 - 2 * tw.t);
      p.obj.position.lerpVectors(tw.from, target, u);
      p.obj.position.y += Math.sin(Math.PI * u) * tw.arc;
      p.obj.scale.setScalar(tw.s0 + (scale - tw.s0) * u);
      if (tw.t >= 1) p.tween = null;
    } else if (target) {
      p.obj.position.lerp(target, 1 - Math.exp(-dt * 6));
      if (p.pop == null) p.obj.scale.setScalar(scale);
    }
    if (p.pop != null) {
      p.pop = Math.min(1, p.pop + dt * 2.5);
      p.obj.scale.setScalar(scale * (1 - Math.pow(1 - p.pop, 3)) + 0.001);
      if (p.pop >= 1) p.pop = null;
    }
  }
  function stepZone(z: ZoneView, dt: number, t: number) {
    z.g.position.x += (z.targetX - z.g.position.x) * (1 - Math.exp(-dt * 5));
    if (z.grow != null) { z.grow = Math.min(1, z.grow + dt * 2.5); z.g.scale.y = 0.01 + 0.99 * z.grow; if (z.grow >= 1) z.grow = null; }
    let delivered = false;
    z.table.forEach((p, i) => {
      p.obj.visible = i < TABLE_SLOTS;
      if (!p.job) delivered = true;
      stepProduct(p, tableSlot(Math.min(i, TABLE_SLOTS - 1)), 1, dt);
      if (!p.tween) p.obj.rotation.y += dt * 0.6;
    });
    for (const p of z.shelf) if (p.pop != null) stepProduct(p, null, 0.92, dt);
    z.lamp.emissiveIntensity = delivered ? 1.3 + Math.sin(t * 4) * 0.3 : 0.05;
    stepLift(z, dt);
  }
  /** 原型的 forkliftStep：从验收台取货，运到展台空位。 */
  function stepLift(z: ZoneView, dt: number) {
    const f = z.lift;
    if (!f.path.length) {
      const job = z.table.find((p) => p.job && !p.tween);
      if (!job) return;
      const sx = tableSlot(Math.min(z.table.indexOf(job), TABLE_SLOTS - 1)).x;
      const cap = SHELF_COLS * SHELF_ROWS;
      const target = shelfSlot(Math.min(z.shelf.length, cap - 1));
      f.path = [
        {p: new THREE.Vector3(sx, 0, LANE_Z + 0.1)},
        {p: new THREE.Vector3(sx, 0, LANE_Z), act: "load", item: job},
        {p: new THREE.Vector3(target.x, 0, LANE_Z - 0.05)},
        {p: new THREE.Vector3(target.x, 0, LANE_Z + 0.1), act: "drop", item: job},
        {p: f.home.clone()},
      ];
    }
    const wp = f.path[0];
    const d = tmp.copy(wp.p).sub(f.g.position);
    const dist = d.length(), step = 3.2 * dt;
    if (dist > 0.02) {
      const ang = Math.atan2(-d.x, -d.z);
      const diff = Math.atan2(Math.sin(ang - f.g.rotation.y), Math.cos(ang - f.g.rotation.y));
      f.g.rotation.y += diff * Math.min(1, dt * 8);
      f.g.position.add(d.multiplyScalar(Math.min(1, step / dist)));
      return;
    }
    f.g.position.copy(wp.p);
    f.path.shift();
    const item = wp.item;
    if (!item) return;
    if (wp.act === "load") {
      const i = z.table.indexOf(item);
      if (i < 0) { f.path = [{p: f.home.clone()}]; return; }
      z.table.splice(i, 1);
      item.place = "lift";
      item.tween = null;
      f.cargo = item;
      f.forks.add(item.obj);
      item.obj.visible = true;
      item.obj.position.set(0, 0.03, -0.28); item.obj.scale.setScalar(0.8); item.obj.rotation.set(0, 0, 0);
      refreshZoneSign(z);
    } else if (wp.act === "drop" && f.cargo === item) {
      f.cargo = null;
      item.job = false;
      item.place = "shelf";
      z.g.attach(item.obj);
      z.shelf.push(item);
      layoutShelf(z);
    }
  }

  const clock = new THREE.Clock();
  let animT = 0, shadowT = 0, lastFrame = 0, raf = 0, running = false, disposed = false;
  function frame(nowMs: number) {
    if (!running) return;
    raf = requestAnimationFrame(frame);
    if (nowMs - lastFrame < FRAME_MS - 2) return;
    lastFrame = nowMs;
    const dt = Math.min(clock.getDelta(), 0.05);
    animT += dt;
    const now = Date.now();
    for (const sv of views.values()) if (sv.line) stepLine(sv, sv.line, dt, animT, now);
    for (let i = dying.length - 1; i >= 0; i--) {
      const L = dying[i];
      L.shrink! += dt * 1.8;
      L.g.scale.y = Math.max(0.01, 1 - L.shrink!);
      if (L.shrink! >= 1) { dying.splice(i, 1); disposeLine(L); }
    }
    for (const z of zones.values()) stepZone(z, dt, animT);
    if (camTween) {
      const c = camTween;
      c.t = Math.min(1, c.t + dt / 0.8);
      const u = c.t * c.t * (3 - 2 * c.t);
      controls.target.lerpVectors(c.ft, c.tt, u);
      camera.position.lerpVectors(c.fp, c.tp, u);
      camera.zoom = c.fz + (c.tz - c.fz) * u;
      camera.updateProjectionMatrix();
      if (c.t >= 1) camTween = null;
    }
    controls.update();
    shadowT -= dt;
    if (shadowT <= 0) { renderer.shadowMap.needsUpdate = true; shadowT = 0.2; }
    renderer.render(scene, camera);
  }
  function start() {
    if (running || disposed || document.hidden || !container.clientWidth || !container.clientHeight) return;
    running = true;
    clock.getDelta();
    raf = requestAnimationFrame(frame);
  }
  function stop() { running = false; cancelAnimationFrame(raf); }
  const wake = () => start();
  const onVis = () => (document.hidden ? stop() : start());
  document.addEventListener("visibilitychange", onVis);
  const ro = new ResizeObserver(() => resize());
  ro.observe(container);
  resize();

  if (opts.debug) (window as unknown as Record<string, unknown>).__factory = {renderer, scene, camera, views, zones};

  return {
    update,
    focus,
    resize,
    dispose() {
      if (disposed) return;
      disposed = true;
      stop();
      ro.disconnect();
      document.removeEventListener("visibilitychange", onVis);
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointermove", onMove);
      controls.dispose();
      for (const sv of views.values()) if (sv.product) disposeProduct(sv.product);
      for (const z of [...zones.values()]) disposeZone(z);
      for (const L of dying) disposeLine(L);
      dying.length = 0;
      views.clear();
      // 兜底：场景里剩下的几何体、材质、贴图一并释放
      const geos = new Set<THREE.BufferGeometry>(), mats = new Set<THREE.Material>();
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        geos.add(m.geometry);
        for (const mt of Array.isArray(m.material) ? m.material : [m.material]) mats.add(mt);
      });
      for (const g of geos) g.dispose();
      for (const m of mats) { (m as THREE.MeshBasicMaterial).map?.dispose(); m.dispose(); }
      for (const m of [...wareMats.values()]) { m.map?.dispose(); m.dispose(); }
      for (const m of tintMats.values()) m.dispose();
      kit.dispose();
      sun.dispose();   // 释放阴影贴图
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
      if (opts.debug) delete (window as unknown as Record<string, unknown>).__factory;
    },
  };
}
