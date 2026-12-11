// 场景工具箱：材质/几何体缓存、合并烘焙（降低绘制调用）、文字贴图、可复现随机数。
// 每个场景实例一个 Kit，dispose 时统一释放。
import * as THREE from "./vendor/three";

export type MatOpts = THREE.MeshStandardMaterialParameters;

/** 由字符串得到可复现的随机数序列（同一会话每次重建外观一致）。 */
export function seeded(str: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const hex = (c: number) => "#" + c.toString(16).padStart(6, "0");
export const shade = (c: number, k = 0.78) => new THREE.Color(c).multiplyScalar(k).getHex();

/** 合并若干非索引几何体（只含 position/normal/color）。 */
function mergeFlat(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let n = 0;
  for (const g of geos) n += g.getAttribute("position").count;
  const out = new THREE.BufferGeometry();
  for (const name of ["position", "normal", "color"]) {
    const arr = new Float32Array(n * 3);
    let off = 0;
    for (const g of geos) {
      const a = g.getAttribute(name) as THREE.BufferAttribute;
      arr.set(a.array as Float32Array, off);
      off += a.count * 3;
    }
    out.setAttribute(name, new THREE.BufferAttribute(arr, 3));
  }
  out.computeBoundingSphere();
  out.computeBoundingBox();
  return out;
}

export class Kit {
  private mats = new Map<string, THREE.MeshStandardMaterial>();
  private vcMats = new Map<string, THREE.MeshStandardMaterial>();
  private geos = new Map<string, THREE.BufferGeometry>();
  private sharedGeos = new Set<THREE.BufferGeometry>();
  /** 长期共享、只在 dispose 时释放的资源（模板几何体、共享贴图和材质）。 */
  private owned = new Set<{dispose(): void}>();

  mat(color: number, opts: MatOpts = {}): THREE.MeshStandardMaterial {
    const key = color + JSON.stringify(opts);
    let m = this.mats.get(key);
    if (!m) { m = new THREE.MeshStandardMaterial({color, roughness: 0.85, ...opts}); this.mats.set(key, m); }
    return m;
  }

  geo<T extends THREE.BufferGeometry>(key: string, make: () => T): T {
    let g = this.geos.get(key);
    if (!g) { g = make(); this.geos.set(key, g); this.sharedGeos.add(g); }
    return g as T;
  }

  own<T extends {dispose(): void}>(x: T): T { this.owned.add(x); return x; }

  /** 顶点色材质：同一组粗糙度/金属度/自发光参数共用一个材质。 */
  private vcMat(src: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
    const key = [src.roughness, src.metalness, src.emissive.getHex(), src.emissiveIntensity, src.transparent, src.opacity, src.side].join("|");
    let m = this.vcMats.get(key);
    if (!m) {
      m = new THREE.MeshStandardMaterial({
        vertexColors: true, roughness: src.roughness, metalness: src.metalness,
        emissive: src.emissive, emissiveIntensity: src.emissiveIntensity,
        transparent: src.transparent, opacity: src.opacity, side: src.side,
      });
      this.vcMats.set(key, m);
    }
    return m;
  }

  /**
   * 烘焙：把 node 子树里的网格（跳过 stop 中的子树、userData.keep 的网格）按材质参数合并，
   * 颜色写进顶点色。原网格从父节点摘除，非缓存几何体随即释放。返回的新网格坐标相对 node，已挂到 node 上。
   */
  bake(node: THREE.Object3D, stop: Set<THREE.Object3D> = new Set()): THREE.Mesh[] {
    node.updateMatrixWorld(true);
    const inv = node.matrixWorld.clone().invert();
    const victims: THREE.Mesh[] = [];
    const walk = (o: THREE.Object3D) => {
      for (const c of o.children) {
        if (stop.has(c)) continue;
        if ((c as THREE.Mesh).isMesh && !c.userData.keep) victims.push(c as THREE.Mesh);
        walk(c);
      }
    };
    walk(node);
    const buckets = new Map<THREE.MeshStandardMaterial, THREE.BufferGeometry[]>();
    const tmp = new THREE.Matrix4();
    for (const m of victims) {
      const src = m.material as THREE.MeshStandardMaterial;
      const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
      for (const name of Object.keys(g.attributes)) if (name !== "position" && name !== "normal") g.deleteAttribute(name);
      g.applyMatrix4(tmp.multiplyMatrices(inv, m.matrixWorld));
      const n = g.getAttribute("position").count;
      const col = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { col[i * 3] = src.color.r; col[i * 3 + 1] = src.color.g; col[i * 3 + 2] = src.color.b; }
      g.setAttribute("color", new THREE.BufferAttribute(col, 3));
      const vm = this.vcMat(src);
      let list = buckets.get(vm);
      if (!list) { list = []; buckets.set(vm, list); }
      list.push(g);
      m.removeFromParent();
      if (!this.sharedGeos.has(m.geometry)) m.geometry.dispose();
    }
    const out: THREE.Mesh[] = [];
    for (const [vm, list] of buckets) {
      const merged = mergeFlat(list);
      for (const g of list) g.dispose();
      const mesh = new THREE.Mesh(merged, vm);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      node.add(mesh);
      out.push(mesh);
    }
    return out;
  }

  dispose() {
    for (const m of this.mats.values()) m.dispose();
    for (const m of this.vcMats.values()) m.dispose();
    for (const g of this.geos.values()) g.dispose();
    for (const x of this.owned) x.dispose();
    this.mats.clear(); this.vcMats.clear(); this.geos.clear(); this.sharedGeos.clear(); this.owned.clear();
  }
}

/** 画一块带色条的文字牌。可传入已有 canvas 复用（重画后需 texture.needsUpdate）。 */
export function drawSign(c: HTMLCanvasElement, lines: {text: string; size: number; color?: string}[], bar: string) {
  const g = c.getContext("2d")!;
  const w = c.width, h = c.height;
  g.fillStyle = "#fffaf2"; g.fillRect(0, 0, w, h);
  g.fillStyle = bar; g.fillRect(0, 0, Math.round(h * 0.17), h);
  g.textBaseline = "middle";
  const total = lines.reduce((a, l) => a + l.size * 1.15, 0);
  let y = (h - total) / 2;
  for (const l of lines) {
    g.fillStyle = l.color ?? "#2b2620";
    g.font = `700 ${l.size}px -apple-system, "PingFang SC", sans-serif`;
    const x0 = Math.round(h * 0.17) + 20;
    let t = l.text;
    // 超宽就截断加省略号
    if (g.measureText(t).width > w - x0 - 12) {
      while (t.length > 1 && g.measureText(t + "…").width > w - x0 - 12) t = t.slice(0, -1);
      t += "…";
    }
    g.fillText(t, x0, y + (l.size * 1.15) / 2 + 2);
    y += l.size * 1.15;
  }
}

export function canvasTexture(c: HTMLCanvasElement): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function newCanvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  return c;
}
