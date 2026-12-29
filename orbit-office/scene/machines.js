// 各环节的专用设备。原点在地面中心，正面朝 +Z，占地约 1.3 × 1.1。
// s 放静态外壳（会合并绘制），m 放会动或发光的部件。
// 返回值 (t, k)：t 为设备累计运转时间，k 为 0 到 1 的运转强度。
import * as T from 'three';
import { PI, sin, cos, tau, ink, box, ball, cyl, canvas, panel, group, mesh, text } from './kit.js';

const white = 0xf2f6f6,
  steel = 0xa9b8be,
  grey = 0xd3dddf,
  dark = 0x3b4d5a,
  blue = 0x58a9ee,
  red = 0xe8655f,
  green = 0x4fc98d,
  yellow = 0xf4c04d,
  pink = 0xf08fb0;
const lit = (c) => new T.MeshBasicMaterial({ color: c });
const glass = (c = 0xbfe6ee, opacity = 0.32) =>
  new T.MeshStandardMaterial({ color: c, transparent: true, opacity, roughness: 0.15, depthWrite: false });
const torus = (p, c, x, y, z, r, w) => mesh(p, new T.TorusGeometry(r, w, 8, 36), c, x, y, z);
function display(p, x, y, z, w, h, paint, bg = '#122a36') {
  return panel(
    p,
    canvas(384, Math.round((384 * h) / w), (g) => {
      g.fillStyle = bg;
      g.fillRect(0, 0, 384, 600);
      paint(g, 384, Math.round((384 * h) / w));
    }),
    x,
    y,
    z,
    w,
    h,
  );
}
function curve(g, w, h, color, fn, width = 5) {
  g.strokeStyle = color;
  g.lineWidth = width;
  g.beginPath();
  for (let x = 0; x <= w; x += 4) g.lineTo(x, fn(x / w) * h);
  g.stroke();
}
const peak = (x, at, w) => Math.exp(-(((x - at) / w) ** 2));
function base(s, h = 0.8, c = white) {
  box(s, c, 0, h / 2 + 0.05, 0, 1.28, h, 0.92, 0.05);
  box(s, dark, 0, 0.05, 0, 1.2, 0.1, 0.84);
  box(s, steel, 0, h + 0.06, 0, 1.34, 0.05, 0.98, 0.02);
  return h + 0.085;
}
function flask(s, c, x, y, z, k = 1) {
  cyl(s, c, x, y + 0.08 * k, z, 0.035 * k, 0.16 * k, 0.1 * k);
  cyl(s, white, x, y + 0.2 * k, z, 0.032 * k, 0.1 * k);
}

const builders = {
  sequencer(s, m) {
    const y = base(s, 0.62);
    box(s, white, 0, y + 0.42, -0.02, 1.2, 0.84, 0.8, 0.09);
    box(s, dark, -0.2, y + 0.5, 0.385, 0.66, 0.46, 0.04, 0.03);
    display(m, -0.2, y + 0.5, 0.412, 0.6, 0.4, (g, w, h) => {
      for (let i = 0; i < 9; i++)
        for (let j = 0; j < 14; j++) {
          g.fillStyle = ['#5be38a', '#5aa8ff', '#ffd84a', '#ff6b6b'][(i * 7 + j * j + i * j) % 4];
          g.fillRect(10 + j * 26, 12 + i * (h / 9.6), 20, h / 14);
        }
    });
    const lanes = [0, 1, 2, 3].map((i) =>
      box(m, lit([0x5be38a, 0x5aa8ff, 0xffd84a, 0xff6b6b][i]), 0.4, y + 0.3 + i * 0.12, 0.39, 0.28, 0.05, 0.02),
    );
    return (t, k) => lanes.forEach((l, i) => (l.scale.x = 1 - k * 0.7 * (0.5 + 0.5 * sin(t * 4 + i * 1.4))));
  },
  hologram(s, m) {
    cyl(s, white, 0, 0.36, 0, 0.5, 0.72, 0.58);
    cyl(s, dark, 0, 0.76, 0, 0.6, 0.09);
    torus(m, lit(0x51efd5), 0, 0.815, 0, 0.48, 0.022).rotation.x = PI / 2;
    const beam = cyl(
      m,
      new T.MeshBasicMaterial({ color: 0x63f0da, transparent: true, opacity: 0.13, depthWrite: false }),
      0,
      1.28,
      0,
      0.62,
      0.95,
      0.44,
    );
    const mol = group(m, 0, 1.42, 0);
    const pts = Array.from({ length: 6 }, (_, i) => [0.3 * cos((i * tau) / 6), 0.3 * sin((i * tau) / 6), 0]);
    pts.push([0.52, 0.28, 0.1], [-0.52, -0.26, -0.12], [0, 0.55, 0.13]);
    const link = (a, b) => {
      const A = new T.Vector3(...a),
        d = new T.Vector3(...b).sub(A);
      const o = cyl(mol, grey, ...A.clone().addScaledVector(d, 0.5).toArray(), 0.025, 1);
      o.scale.y = d.length();
      o.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize());
    };
    pts.forEach((p, i) => ball(mol, [0x35c9b2, blue, 0x35c9b2, yellow, 0x35c9b2, 0x35c9b2, red, pink, blue][i], ...p, 0.105));
    for (let i = 0; i < 6; i++) link(pts[i], pts[(i + 1) % 6]);
    link(pts[0], pts[6]);
    link(pts[3], pts[7]);
    link(pts[1], pts[8]);
    return (t, k) => {
      mol.rotation.y = t * 1.1;
      mol.position.y = 1.42 + 0.04 * sin(t * 2);
      beam.visible = k > 0.1;
    };
  },
  hood(s, m) {
    const y = base(s, 0.72);
    box(s, white, 0, y + 0.55, -0.42, 1.28, 1.1, 0.08);
    for (const i of [-1, 1]) box(s, white, i * 0.61, y + 0.55, 0, 0.07, 1.1, 0.9);
    box(s, white, 0, y + 1.14, 0, 1.3, 0.16, 0.94, 0.03);
    cyl(s, steel, 0, y + 1.38, -0.16, 0.14, 0.36);
    box(m, glass(), 0, y + 0.86, 0.43, 1.14, 0.46, 0.02);
    box(s, dark, -0.24, y + 0.05, 0.02, 0.42, 0.1, 0.4, 0.03);
    const liquid = ball(m, lit(0xff8e4c), -0.24, y + 0.27, 0.02, 0.15);
    ball(m, glass(0xffffff, 0.3), -0.24, y + 0.28, 0.02, 0.18);
    cyl(s, steel, -0.24, y + 0.6, 0.02, 0.04, 0.34);
    flask(s, blue, 0.2, y, 0.1);
    flask(s, green, 0.42, y, -0.08, 1.2);
    const bubbles = [0, 1, 2].map((i) => ball(m, lit(0xffe0b0), -0.24, y, 0.02 + i * 0.03, 0.026));
    return (t, k) => {
      liquid.scale.setScalar(0.145 + 0.012 * k * sin(t * 9));
      bubbles.forEach((b, i) => {
        const u = (t * 0.7 + i / 3) % 1;
        b.visible = k > 0.1;
        b.position.set(-0.24 + 0.03 * sin(i * 3 + t * 5), y + 0.3 + u * 0.42, 0.04);
      });
    };
  },
  arm(s, m) {
    const y = base(s, 0.6);
    for (let i = 0; i < 4; i++) {
      const x = -0.42 + (i % 2) * 0.84,
        z = i < 2 ? -0.22 : 0.26;
      box(s, dark, x, y + 0.025, z, 0.36, 0.05, 0.27, 0.01);
      for (let a = 0; a < 4; a++)
        for (let b = 0; b < 3; b++)
          cyl(s, [pink, yellow, blue, green][(a + b * i) % 4], x - 0.12 + a * 0.08, y + 0.055, z - 0.075 + b * 0.075, 0.027, 0.02);
    }
    cyl(s, dark, 0, y + 0.05, -0.02, 0.15, 0.12, 0.18);
    const turn = group(m, 0, y + 0.1, -0.02);
    cyl(turn, white, 0, 0.12, 0, 0.1, 0.26);
    const upper = group(turn, 0, 0.26, 0);
    ball(upper, 0xff8a3d, 0, 0, 0, 0.11);
    box(upper, white, 0, 0.23, 0, 0.12, 0.46, 0.13, 0.04);
    const fore = group(upper, 0, 0.46, 0);
    ball(fore, 0xff8a3d, 0, 0, 0, 0.1);
    box(fore, white, 0, 0.18, 0, 0.1, 0.36, 0.11, 0.03);
    cyl(fore, dark, 0, 0.42, 0, 0.025, 0.16);
    return (t) => {
      turn.rotation.y = 1.55 * sin(t * 0.9);
      const dip = 0.5 + 0.5 * cos(t * 3.6);
      upper.rotation.x = 0.28 + 0.16 * dip;
      fore.rotation.x = 1.75 + 0.2 * dip;
    };
  },
  cryoem(s, m) {
    box(s, dark, 0, 0.09, 0, 1.2, 0.18, 1, 0.04);
    cyl(s, white, 0, 0.55, 0, 0.36, 0.8, 0.42);
    cyl(s, steel, 0, 1, 0, 0.39, 0.1);
    cyl(s, white, 0, 1.32, 0, 0.29, 0.56);
    cyl(s, steel, 0, 1.62, 0, 0.32, 0.08);
    cyl(s, white, 0, 1.84, 0, 0.2, 0.36, 0.25);
    cyl(s, blue, 0.47, 0.98, 0.02, 0.13, 0.48);
    box(s, steel, 0.33, 1.16, 0.02, 0.24, 0.07, 0.09);
    display(m, 0, 0.6, 0.425, 0.46, 0.36, (g, w, h) => {
      for (let i = 0; i < 70; i++) {
        g.fillStyle = `rgba(150,235,255,${0.2 + (i % 5) * 0.13})`;
        g.beginPath();
        g.arc((i * 83) % w, (i * 47) % h, 5 + (i % 4) * 3, 0, tau);
        g.fill();
      }
    });
    const rings = [0, 1, 2].map((i) => torus(m, lit(0x62dfff), 0, 1.14 + i * 0.17, 0, 0.305, 0.014));
    rings.forEach((r) => (r.rotation.x = PI / 2));
    return (t, k) => rings.forEach((r, i) => (r.position.y = 1.14 + ((i / 3 + t * 0.4 * (k > 0.1)) % 1) * 0.42));
  },
  rack(s, m) {
    for (const x of [-0.34, 0.34]) {
      box(s, 0x243744, x, 0.98, -0.04, 0.63, 1.9, 0.8, 0.04);
      for (let i = 0; i < 8; i++) box(s, 0x3a5261, x, 0.24 + i * 0.21, 0.37, 0.53, 0.15, 0.03, 0.01);
    }
    const leds = Array.from({ length: 16 }, (_, i) =>
      box(m, lit(i % 5 === 3 ? 0xffc34f : 0x49e6bd), (i % 2 ? 0.34 : -0.34) + 0.1, 0.24 + (i >> 1) * 0.21, 0.392, 0.24, 0.035, 0.01),
    );
    return (t, k) => leds.forEach((l, i) => (l.visible = k < 0.1 ? i % 4 === 0 : sin(t * (5 + (i % 4)) + i * 2) > -0.45));
  },
  cabinet(s, m) {
    const y = base(s, 0.7);
    box(s, white, 0, y + 0.42, -0.42, 1.28, 0.84, 0.08);
    for (const i of [-1, 1]) box(s, steel, i * 0.61, y + 0.42, 0, 0.06, 0.84, 0.88);
    box(s, white, 0, y + 1, 0, 1.3, 0.36, 0.94, 0.05);
    const uv = box(m, lit(0x9f86ff), 0, y + 0.79, -0.05, 1.06, 0.04, 0.09);
    const sash = box(m, glass(0xc9e4ff, 0.3), 0, y + 0.6, 0.42, 1.14, 0.4, 0.02);
    const dishes = [0, 1, 2].map((i) => {
      cyl(s, white, -0.36 + i * 0.36, y + 0.02, 0.08, 0.14, 0.035);
      return cyl(m, lit(pink), -0.36 + i * 0.36, y + 0.043, 0.08, 0.12, 0.015);
    });
    return (t, k) => {
      uv.scale.y = 1 + k * 0.5 * sin(t * 5);
      sash.position.y = y + 0.6 + 0.06 * k * sin(t);
      dishes.forEach((d, i) => d.scale.set(1 - 0.18 * k * (0.5 + 0.5 * sin(t * 2 + i)), 1, 1 - 0.18 * k * (0.5 + 0.5 * sin(t * 2 + i))));
    };
  },
  cytometer(s, m) {
    const y = base(s, 0.68);
    box(s, white, 0, y + 0.3, -0.05, 1.16, 0.6, 0.72, 0.08);
    display(m, -0.24, y + 0.33, 0.318, 0.52, 0.4, (g, w, h) => {
      for (let i = 0; i < 230; i++) {
        const b = i % 3 === 0;
        g.fillStyle = b ? '#ff8dad' : '#62e2cf';
        g.fillRect((b ? 270 : 125) + 55 * sin(i * 12.9) * cos(i * 3.1), h * (b ? 0.3 : 0.65) + 45 * sin(i * 7.3), 6, 6);
      }
    });
    const beam = box(m, lit(0x6cff9d), 0.34, y + 0.38, 0.33, 0.36, 0.016, 0.016);
    const drops = [0, 1, 2, 3].map((i) => ball(m, lit([pink, blue][i % 2]), 0.34, y, 0.34, 0.028));
    cyl(s, dark, 0.34, y + 0.64, 0.15, 0.13, 0.08);
    return (t, k) => {
      beam.visible = k > 0.1;
      drops.forEach((d, i) => (d.position.y = y + 0.56 - ((t * 0.9 + i / 4) % 1) * 0.42));
    };
  },
  microscope(s, m) {
    const y = base(s, 0.7);
    box(s, white, -0.18, y + 0.05, 0, 0.56, 0.1, 0.62, 0.04);
    box(s, white, -0.18, y + 0.38, -0.23, 0.2, 0.66, 0.16, 0.05);
    box(s, white, -0.18, y + 0.66, -0.04, 0.22, 0.15, 0.5, 0.05);
    for (const i of [-1, 1]) cyl(s, dark, -0.18 + i * 0.065, y + 0.8, -0.26, 0.04, 0.2).rotation.x = -0.6;
    cyl(s, dark, -0.18, y + 0.5, 0.1, 0.045, 0.2, 0.03);
    const stage = group(m, -0.18, y + 0.28, 0.06);
    box(stage, dark, 0, 0, 0, 0.42, 0.035, 0.34, 0.01);
    box(stage, glass(0xffffff, 0.6), 0, 0.025, 0.04, 0.24, 0.015, 0.09);
    const spot = cyl(m, lit(0x6dff9b), -0.18, y + 0.34, 0.1, 0.022, 0.1, 0.05);
    display(m, 0.36, y + 0.42, 0.12, 0.48, 0.48, (g, w, h) => {
      for (let i = 0; i < 26; i++) {
        const x = (i * 137) % w,
          v = (i * 89) % h;
        g.fillStyle = i % 3 ? '#38d982aa' : '#4d9cffaa';
        g.beginPath();
        g.ellipse(x, v, 30, 21, i, 0, tau);
        g.fill();
        g.fillStyle = '#d6f3ff';
        g.beginPath();
        g.arc(x, v, 7, 0, tau);
        g.fill();
      }
    }, '#071a18');
    box(s, dark, 0.36, y + 0.42, 0.08, 0.54, 0.54, 0.05, 0.02);
    box(s, dark, 0.36, y + 0.08, 0.06, 0.08, 0.18, 0.06);
    return (t, k) => {
      stage.position.x = -0.18 + 0.07 * sin(t * 1.3);
      spot.visible = k > 0.1;
    };
  },
  hplc(s, m) {
    const y = base(s, 0.6);
    for (let i = 0; i < 3; i++) {
      box(s, i % 2 ? grey : white, -0.26, y + 0.14 + i * 0.27, -0.02, 0.68, 0.25, 0.76, 0.03);
      box(m, lit(0x59dca9), -0.48, y + 0.14 + i * 0.27, 0.365, 0.1, 0.03, 0.01);
    }
    for (let i = 0; i < 4; i++) {
      cyl(s, [blue, yellow, green, white][i], -0.5 + i * 0.16, y + 0.94, -0.05, 0.06, 0.2);
      cyl(s, dark, -0.5 + i * 0.16, y + 1.06, -0.05, 0.035, 0.05);
    }
    box(s, dark, 0.38, y + 0.38, 0.06, 0.5, 0.56, 0.06, 0.02);
    display(m, 0.38, y + 0.38, 0.094, 0.45, 0.5, (g, w, h) =>
      curve(g, w, h, '#ffd05c', (x) => 0.86 - 0.62 * peak(x, 0.3, 0.035) - 0.35 * peak(x, 0.55, 0.04) - 0.18 * peak(x, 0.78, 0.03), 8),
    );
    const scan = box(m, lit(0xffffff), 0.38, y + 0.38, 0.1, 0.01, 0.48, 0.004);
    return (t, k) => {
      scan.visible = k > 0.1;
      scan.position.x = 0.17 + ((t * 0.35) % 1) * 0.42;
    };
  },
  centrifuge(s, m) {
    const y = base(s, 0.5);
    cyl(s, white, -0.22, y + 0.2, 0.02, 0.38, 0.4, 0.41);
    cyl(s, dark, -0.22, y + 0.41, 0.02, 0.34, 0.03);
    const rotor = group(m, -0.22, y + 0.46, 0.02);
    cyl(rotor, steel, 0, 0, 0, 0.12, 0.09);
    for (let i = 0; i < 6; i++) {
      const a = (i * tau) / 6;
      cyl(rotor, [red, yellow, blue][i % 3], 0.22 * cos(a), 0.01, 0.22 * sin(a), 0.045, 0.12);
    }
    const lid = cyl(m, glass(0xd7f4ff, 0.28), -0.22, y + 0.56, 0.02, 0.33, 0.05);
    box(s, white, 0.42, y + 0.5, -0.03, 0.4, 1, 0.74, 0.05);
    display(m, 0.42, y + 0.68, 0.345, 0.32, 0.36, (g, w, h) => {
      for (let i = 0; i < 17; i++) {
        const v = 24 + ((i * 97) % 220);
        g.fillStyle = '#73d4ff';
        g.fillRect(14 + i * 22, h - v - 15, 7, v);
      }
    });
    return (t, k) => {
      rotor.rotation.y = t * 16;
      lid.position.x = -0.22 + 0.004 * k * sin(t * 50);
    };
  },
  freezer(s, m) {
    for (const x of [-0.33, 0.33]) {
      box(s, white, x, 1, -0.04, 0.64, 1.86, 0.86, 0.05);
      box(s, grey, x, 0.96, 0.4, 0.56, 1.4, 0.03, 0.02);
      box(s, dark, x + 0.18, 1, 0.45, 0.045, 0.42, 0.05, 0.015);
      display(m, x, 1.78, 0.395, 0.36, 0.13, (g, w, h) => text(g, '-80 °C', 62, h * 0.72, 78, '#9ce3ff', 700), '#0c2338');
    }
    const fog = Array.from({ length: 6 }, (_, i) =>
      ball(m, new T.MeshBasicMaterial({ color: 0xd9f4ff, transparent: true, opacity: 0.35, depthWrite: false }), 0, 0, 0.5, 0.12, 0.05, 0.09),
    );
    return (t, k) =>
      fog.forEach((f, i) => {
        const u = (t * 0.25 + i / 6) % 1;
        f.visible = k > 0.1;
        f.position.set(-0.5 + i * 0.2 + 0.05 * sin(t + i), 0.32 - u * 0.24, 0.5 + u * 0.22);
        f.material.opacity = 0.42 * (1 - u);
      });
  },
  board(s, m) {
    for (const x of [-0.56, 0.56]) box(s, steel, x, 0.85, 0, 0.05, 1.7, 0.05);
    for (const x of [-0.56, 0.56]) box(s, dark, x, 0.05, 0, 0.09, 0.08, 0.6, 0.02);
    box(s, white, 0, 1.2, 0, 1.3, 1.14, 0.06, 0.02);
    for (let i = 0; i < 3; i++) box(s, [blue, yellow, green][i], -0.41 + i * 0.41, 1.69, 0.036, 0.36, 0.08, 0.012);
    const notes = Array.from({ length: 7 }, (_, i) =>
      box(m, [0xffe08a, 0xaadcff, 0xffb9c6, 0xb9efcf][i % 4], -0.41 + (i % 3) * 0.41, 1.47 - Math.floor(i / 3) * 0.29, 0.045, 0.32, 0.22, 0.015),
    );
    return (t) => {
      const u = (t * 0.22) % 2;
      notes[6].position.x = -0.41 + 0.82 * T.MathUtils.smoothstep(u < 1 ? u : 2 - u, 0.2, 0.8);
      notes[6].position.z = 0.06;
    };
  },
  bed(s, m) {
    for (const x of [-0.5, 0.5]) for (const z of [-0.32, 0.32]) cyl(s, dark, x, 0.18, z, 0.035, 0.36);
    box(s, steel, 0, 0.42, 0, 1.26, 0.1, 0.82, 0.03);
    box(s, white, 0, 0.55, 0, 1.22, 0.2, 0.78, 0.08);
    box(s, 0x79c4d8, 0.18, 0.62, 0, 0.88, 0.14, 0.82, 0.05);
    box(s, white, -0.44, 0.71, 0, 0.28, 0.13, 0.52, 0.06);
    box(s, steel, -0.64, 0.72, 0, 0.05, 0.66, 0.84, 0.02);
    cyl(s, steel, 0.5, 0.95, -0.46, 0.018, 1.7);
    box(m, glass(0xbfe9ff, 0.7), 0.5, 1.66, -0.46, 0.15, 0.24, 0.07);
    cyl(s, steel, -0.38, 0.95, -0.46, 0.022, 1.2);
    box(s, dark, -0.38, 1.48, -0.44, 0.56, 0.42, 0.06, 0.02);
    display(m, -0.38, 1.48, -0.405, 0.5, 0.36, (g, w, h) => {
      const beat = (x, a) => peak(x, a, 0.012) * 0.42 - peak(x, a + 0.03, 0.012) * 0.2;
      curve(g, w, h, '#57ed99', (x) => 0.4 - beat(x, 0.25) - beat(x, 0.7), 6);
      curve(g, w, h, '#62c9ff', (x) => 0.8 - 0.08 * sin(x * 25), 5);
    });
    const dot = ball(m, lit(0xffffff), 0, 1.51, -0.4, 0.022);
    const drip = ball(m, lit(0x7ed0ff), 0.5, 1.5, -0.46, 0.022);
    return (t) => {
      dot.position.x = -0.62 + ((t * 0.5) % 1) * 0.48;
      drip.position.y = 1.53 - ((t * 0.9) % 1) * 0.4;
    };
  },
  map(s, m) {
    for (const x of [-0.56, 0.56]) box(s, steel, x, 0.85, -0.05, 0.05, 1.7, 0.05);
    for (const x of [-0.56, 0.56]) box(s, dark, x, 0.05, -0.05, 0.09, 0.08, 0.6, 0.02);
    box(s, dark, 0, 1.22, -0.03, 1.34, 1.1, 0.06, 0.03);
    // 示意网络，不代表真实地理位置。
    const nodes = [[0.2, 0.3], [0.45, 0.2], [0.75, 0.34], [0.33, 0.6], [0.6, 0.55], [0.82, 0.72], [0.48, 0.83]];
    display(m, 0, 1.22, 0.006, 1.26, 1.02, (g, w, h) => {
      g.strokeStyle = '#2f6f86';
      g.lineWidth = 4;
      for (const [a, b] of [[0, 1], [1, 2], [0, 3], [1, 4], [3, 4], [4, 5], [3, 6], [4, 6], [2, 5]]) {
        g.beginPath();
        g.moveTo(nodes[a][0] * w, nodes[a][1] * h);
        g.lineTo(nodes[b][0] * w, nodes[b][1] * h);
        g.stroke();
      }
    });
    const pins = nodes.map(([x, y], i) =>
      ball(m, lit([0x5be0c1, 0xffc658, 0x6db7ff][i % 3]), -0.63 + x * 1.26, 1.73 - y * 1.02, 0.03, 0.045, 0.045, 0.02),
    );
    return (t, k) => pins.forEach((p, i) => p.scale.set(...Array(2).fill(0.045 * (1 + 0.4 * k * Math.max(0, sin(t * 2.4 - i)))), 0.02));
  },
  beacon(s, m) {
    const y = base(s, 0.66);
    display(m, 0, 0.42, 0.468, 1, 0.44, (g, w, h) => {
      for (let i = 0; i < 4; i++) {
        g.fillStyle = ['#ff7b72', '#ffc857', '#65d9a5', '#65d9a5'][i];
        g.fillRect(20, 18 + i * 38, 22, 22);
        g.fillStyle = '#a8c4d0';
        g.fillRect(58, 23 + i * 38, 290 - i * 43, 12);
      }
    });
    cyl(s, dark, 0, y + 0.06, 0, 0.24, 0.12, 0.3);
    cyl(s, steel, 0, y + 0.25, 0, 0.06, 0.3);
    cyl(m, glass(0xffb0a0, 0.42), 0, y + 0.61, 0, 0.21, 0.42);
    ball(m, lit(0xff6a55), 0, y + 0.61, 0, 0.1);
    cyl(s, dark, 0, y + 0.85, 0, 0.23, 0.07);
    const sweep = group(m, 0, y + 0.61, 0);
    for (const i of [-1, 1])
      box(sweep, new T.MeshBasicMaterial({ color: 0xffa38c, transparent: true, opacity: 0.35, depthWrite: false }), i * 0.36, 0, 0, 0.5, 0.13, 0.04);
    return (t, k) => {
      sweep.visible = k > 0.1;
      sweep.rotation.y = t * 2.6;
    };
  },
  chart(s, m) {
    box(s, dark, 0, 0.06, 0, 1.2, 0.12, 0.7, 0.04);
    for (const x of [-0.4, 0.4]) box(s, steel, x, 0.45, -0.1, 0.07, 0.8, 0.07);
    box(s, dark, 0, 1.27, -0.1, 1.36, 0.98, 0.08, 0.03);
    display(m, 0, 1.27, -0.055, 1.28, 0.9, (g, w, h) => {
      g.fillStyle = '#23475a';
      for (let i = 1; i < 5; i++) g.fillRect(15, (h * i) / 5, w - 30, 2);
    });
    const bars = Array.from({ length: 7 }, (_, i) => {
      const pivot = group(m, -0.48 + i * 0.16, 0.89, -0.03);
      box(pivot, lit([0x4fd6b8, 0x5aa8ff, 0xffc44f][i % 3]), 0, 0.5, 0, 0.1, 1, 0.02);
      return pivot;
    });
    return (t, k) => bars.forEach((b, i) => (b.scale.y = 0.18 + 0.065 * i + 0.08 * k * sin(t * 1.8 + i)));
  },
  archive(s, m) {
    box(s, 0xc4cfd4, 0, 0.95, -0.1, 1.28, 1.86, 0.62, 0.03);
    for (let r = 0; r < 4; r++) {
      box(s, dark, 0, 0.32 + r * 0.44, 0.2, 1.18, 0.38, 0.05);
      for (let i = 0; i < 9; i++)
        if (r !== 2 || i !== 4)
          box(s, [blue, white, green, yellow, red][(i + r * 2) % 5], -0.5 + i * 0.125, 0.31 + r * 0.44, 0.24, 0.1, 0.31 - (i % 3) * 0.02, 0.14, 0.01);
    }
    const file = box(m, red, 0, 1.19, 0.24, 0.1, 0.32, 0.2, 0.01);
    return (t, k) => (file.position.z = 0.24 + 0.24 * k * (0.5 - 0.5 * cos(t * 1.5)));
  },
  bioreactor(s, m) {
    for (let i = 0; i < 3; i++) {
      const a = (i * tau) / 3 + 0.5;
      cyl(s, steel, 0.36 * cos(a), 0.2, 0.36 * sin(a), 0.04, 0.4);
    }
    cyl(s, steel, 0, 0.42, 0, 0.46, 0.14, 0.3);
    cyl(m, glass(0xd8f3f5, 0.3), 0, 0.98, 0, 0.45, 0.98);
    const broth = cyl(m, new T.MeshStandardMaterial({ color: 0xf3b154, transparent: true, opacity: 0.72 }), 0, 0.84, 0, 0.41, 0.68);
    cyl(s, steel, 0, 1.52, 0, 0.48, 0.1);
    cyl(s, dark, 0, 1.72, 0, 0.13, 0.32);
    for (const x of [-0.28, 0.28]) cyl(s, [blue, red][+(x > 0)], x, 1.67, 0, 0.04, 0.22);
    const mix = group(m, 0, 0.8, 0);
    cyl(mix, steel, 0, 0.32, 0, 0.022, 0.8);
    for (const y of [-0.1, 0.2]) for (let i = 0; i < 2; i++) box(mix, steel, 0, y, 0, 0.56, 0.08, 0.03).rotation.y = (i * PI) / 2;
    const bubbles = Array.from({ length: 6 }, (_, i) => ball(m, lit(0xfff0c8), 0, 0, 0, 0.026));
    box(s, white, 0.56, 0.78, 0.18, 0.2, 0.36, 0.26, 0.03);
    return (t, k) => {
      mix.rotation.y = t * 5;
      broth.scale.y = 1 + 0.02 * k * sin(t * 4);
      bubbles.forEach((b, i) => {
        const u = (t * 0.6 + i / 6) % 1;
        b.visible = k > 0.1;
        b.position.set(0.36 * cos(i * 2.2 + t * 0.6), 0.52 + u * 0.63, 0.36 * sin(i * 2.2 + t * 0.6));
      });
    };
  },
  column(s, m) {
    box(s, dark, 0, 0.1, 0, 1.28, 0.2, 0.8, 0.04);
    const cols = [0, 1, 2].map((i) => {
      const x = -0.42 + i * 0.42;
      cyl(s, steel, x, 0.28, 0, 0.17, 0.12);
      cyl(s, steel, x, 1.6, 0, 0.17, 0.12);
      cyl(m, glass(), x, 0.94, 0, 0.145, 1.2);
      const pivot = group(m, x, 0.34, 0);
      cyl(pivot, lit([0xb28cf2, 0x55b8f5, 0x54d6a3][i]), 0, 0.5, 0, 0.125, 1);
      if (i < 2) box(s, steel, x + 0.21, 1.75 - i * 1.6 + (i ? 0.1 : 0), 0, 0.46, 0.05, 0.05);
      return pivot;
    });
    cyl(s, steel, -0.42, 1.8, 0, 0.03, 0.3);
    return (t, k) => cols.forEach((c, i) => (c.scale.y = 0.62 + 0.38 * k * sin(t * 0.9 - i * 0.9)));
  },
  filler(s, m) {
    const y = base(s, 0.62);
    box(s, dark, 0, y + 0.03, 0.12, 1.3, 0.06, 0.32);
    for (const x of [-0.24, 0.24]) box(s, steel, x, y + 0.42, -0.22, 0.08, 0.82, 0.08);
    box(s, white, 0, y + 0.84, -0.05, 0.72, 0.24, 0.5, 0.04);
    const needle = group(m, 0, y + 0.6, 0.12);
    for (const x of [-0.17, 0, 0.17]) cyl(needle, steel, x, 0, 0, 0.018, 0.24);
    const vials = Array.from({ length: 8 }, (_, i) => {
      const v = group(m, 0, y + 0.06, 0.12);
      cyl(v, glass(0xe5fbff, 0.65), 0, 0.09, 0, 0.055, 0.18);
      const fluid = cyl(v, lit(0x62c8ff), 0, 0.06, 0, 0.045, 0.1);
      cyl(v, blue, 0, 0.2, 0, 0.04, 0.04);
      return { v, fluid };
    });
    return (t) => {
      const beat = t * 0.9,
        move = Math.floor(beat) + T.MathUtils.smoothstep(beat % 1, 0.55, 1);
      needle.position.y = y + 0.6 - 0.16 * (beat % 1 < 0.5 ? sin((beat % 1) * tau) : 0);
      vials.forEach(({ v, fluid }, i) => {
        const x = ((i + move) % 8) * 0.17 - 0.6;
        v.position.x = x;
        fluid.visible = x > -0.05;
      });
    };
  },
  packer(s, m) {
    const y = base(s, 0.56);
    box(s, dark, 0, y + 0.03, 0.08, 1.3, 0.06, 0.46);
    for (const x of [-0.24, 0.24]) box(s, yellow, x, y + 0.36, -0.02, 0.1, 0.7, 0.72, 0.03);
    box(s, yellow, 0, y + 0.72, -0.02, 0.58, 0.16, 0.72, 0.03);
    const press = box(m, steel, 0, y + 0.52, 0.08, 0.34, 0.12, 0.34, 0.02);
    const packs = [0, 1, 2, 3].map(() => {
      const p = group(m, 0, y + 0.17, 0.08);
      box(p, white, 0, 0, 0, 0.24, 0.2, 0.28, 0.01);
      box(p, red, 0, 0.02, 0.143, 0.24, 0.06, 0.008);
      return p;
    });
    return (t, k) => {
      packs.forEach((p, i) => (p.position.x = -0.55 + (((t * 0.3 + i / 4) % 1) * 1.1)));
      press.position.y = y + 0.52 - 0.13 * k * Math.max(0, sin(t * 0.3 * 4 * tau));
    };
  },
  inspector(s, m) {
    const y = base(s, 0.6);
    box(s, white, 0, y + 0.45, -0.3, 1.2, 0.9, 0.2, 0.04);
    box(m, lit(0xf5fbff), 0, y + 0.42, -0.19, 0.98, 0.54, 0.02);
    box(s, dark, 0, y + 0.84, 0.05, 1.2, 0.1, 0.7, 0.03);
    const wheel = group(m, 0, y + 0.2, 0.12);
    cyl(wheel, steel, 0, -0.13, 0, 0.42, 0.04);
    for (let i = 0; i < 8; i++) {
      const a = (i * tau) / 8;
      cyl(wheel, i === 3 ? red : blue, 0.33 * cos(a), 0, 0.33 * sin(a), 0.055, 0.2);
      cyl(wheel, white, 0.33 * cos(a), 0.13, 0.33 * sin(a), 0.035, 0.06);
    }
    const line = box(m, lit(0xff5a52), 0, y + 0.3, 0.5, 0.9, 0.014, 0.014);
    return (t, k) => {
      wheel.rotation.y = t * 0.8;
      line.visible = k > 0.1;
      line.position.y = y + 0.24 + 0.14 * sin(t * 3);
    };
  },
  shelf(s, m) {
    for (const x of [-0.6, 0.6]) for (const z of [-0.36, 0.36]) box(s, steel, x, 0.98, z, 0.05, 1.9, 0.05);
    for (let r = 0; r < 4; r++) {
      box(s, steel, 0, 0.18 + r * 0.5, 0, 1.24, 0.05, 0.78);
      if (r < 3)
        for (let i = 0; i < 4; i++)
          if (r !== 1 || i !== 2) {
            box(s, [white, 0xd6ecf7, white, 0xf7e3ba][(i + r) % 4], -0.44 + i * 0.29, 0.36 + r * 0.5, 0.02, 0.25, 0.3, 0.6, 0.02);
            box(s, [blue, green][(i + r) % 2], -0.44 + i * 0.29, 0.38 + r * 0.5, 0.325, 0.14, 0.08, 0.01);
          }
    }
    const crate = box(m, yellow, 0.14, 0.86, 0.02, 0.25, 0.3, 0.6, 0.02);
    return (t, k) => (crate.position.z = 0.02 + 0.34 * k * (0.5 - 0.5 * cos(t * 1.1)));
  },
  podium(s, m) {
    for (const x of [-0.52, 0.52]) box(s, steel, x, 0.95, -0.38, 0.05, 1.8, 0.05);
    box(s, white, 0, 1.34, -0.36, 1.3, 0.94, 0.05, 0.02);
    const slides = ['#eaf7f4', '#eef2ff'].map((bg, n) =>
      display(m, 0, 1.34, -0.33, 1.2, 0.84, (g, w, h) => {
        g.fillStyle = '#24505f';
        g.fillRect(28, 28, 200, 20);
        g.fillStyle = ['#36bca3', '#6d83e8'][n];
        if (n) for (let i = 0; i < 5; i++) g.fillRect(40 + i * 62, h - 40 - i * 28, 38, 20 + i * 28);
        else curve(g, w, h, '#36bca3', (x) => 0.85 - 0.5 * x * x, 10);
      }, bg),
    );
    box(s, 0xc98a5c, 0.28, 0.52, 0.26, 0.5, 1.02, 0.36, 0.04);
    box(s, 0xe0a878, 0.28, 1.06, 0.26, 0.58, 0.06, 0.44, 0.02);
    cyl(s, dark, 0.28, 1.2, 0.3, 0.014, 0.24);
    ball(s, dark, 0.28, 1.33, 0.3, 0.036);
    return (t) => slides.forEach((p, i) => (p.visible = Math.floor(t / 3) % 2 === i));
  },
  truck(s, m) {
    const v = group(m);
    box(v, white, -0.15, 0.82, 0, 0.88, 0.98, 0.76, 0.05);
    box(v, 0x3c9fd8, 0.47, 0.6, 0, 0.36, 0.56, 0.7, 0.07);
    box(v, dark, 0.56, 0.74, 0, 0.2, 0.22, 0.72, 0.03);
    box(v, dark, 0, 0.29, 0, 1.24, 0.1, 0.62);
    box(v, blue, -0.15, 0.62, 0.385, 0.88, 0.1, 0.01);
    panel(v, canvas(256, 128, (g) => {
      g.fillStyle = '#f2f6f6';
      g.fillRect(0, 0, 256, 128);
      text(g, '2–8 °C', 24, 82, 58, '#2387bf', 750);
    }), -0.15, 0.94, 0.388, 0.62, 0.31);
    box(v, steel, 0.24, 1.2, 0, 0.12, 0.26, 0.5, 0.03);
    const wheels = [-0.36, 0.42].flatMap((x) =>
      [-0.36, 0.36].map((z) => {
        const w = group(v, x, 0.2, z);
        cyl(w, dark, 0, 0, 0, 0.19, 0.12).rotation.x = PI / 2;
        box(w, steel, 0, 0, z > 0 ? 0.065 : -0.065, 0.24, 0.05, 0.01);
        return w;
      }),
    );
    return (t, k) => {
      wheels.forEach((w) => (w.rotation.z = -t * 6));
      v.position.y = 0.012 * k * sin(t * 18);
    };
  },
  hotline(s, m) {
    const y = base(s, 0.72);
    box(s, 0xf4b3a2, 0, 0.45, 0.47, 1.1, 0.5, 0.02);
    for (const x of [-0.34, 0.34]) {
      box(s, dark, x, y + 0.05, 0.08, 0.36, 0.1, 0.34, 0.04);
      cyl(s, white, x, y + 0.11, 0.12, 0.09, 0.02);
    }
    const phones = [-0.34, 0.34].map((x) => {
      const h = group(m, x, y + 0.16, -0.02);
      box(h, red, 0, 0, 0, 0.36, 0.06, 0.09, 0.03);
      for (const i of [-1, 1]) ball(h, red, i * 0.15, -0.02, 0, 0.06);
      return h;
    });
    const bubbles = [0xffffff, 0xbfeee2, 0xffe2aa].map((c, i) => box(m, c, 0, 0, 0, 0.36, 0.22, 0.05, 0.05));
    return (t, k) => {
      phones.forEach((p, i) => (p.rotation.z = 0.12 * k * sin(t * 26) * (sin(t * 1.7 + i * 2.5) > 0.3)));
      bubbles.forEach((b, i) => {
        const u = (t * 0.28 + i / 3) % 1;
        b.visible = k > 0.1;
        b.position.set(-0.34 + i * 0.34, y + 0.36 + u * 0.6, -0.1);
        b.scale.setScalar(Math.min(1, u * 5, (1 - u) * 5) + 0.01);
      });
    };
  },
};
export const machineNames = Object.keys(builders);

const lampColors = { running: 0x2fe3a0, waiting: 0xffb02e, error: 0xff4d55, idle: 0x9fb2bd, closed: 0x6d7d87 };
// 状态灯柱和设备一起更新。没有会话的环节熄灯停机。
export function machine(s, m, name) {
  const run = builders[name](s, m);
  cyl(s, dark, -0.56, 1.55, -0.5, 0.022, 2.5);
  const lamp = cyl(m, lit(0xffffff), -0.56, 2.86, -0.5, 0.085, 0.2);
  let clock = 0,
    power = 0;
  run(0, 0);
  return (dt, status, time) => {
    power += (Number(status === 'running') - power) * (1 - Math.exp(-3 * dt));
    clock += dt * power;
    run(clock, power);
    lamp.material.color.setHex(lampColors[status] ?? 0x51616b);
    if (status === 'waiting' || status === 'error')
      lamp.material.color.multiplyScalar(0.62 + 0.38 * sin(time * (status === 'error' ? 9 : 4)));
  };
}
