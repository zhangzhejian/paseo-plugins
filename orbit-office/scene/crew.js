import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

// Each row defines fabric, skin, hair, highlights and an accessory colour.
const looks = [
  [0xfb773f, 0xffc099, 0x442b31, 0x603838, 0xffbd55],
  [0x5c93ed, 0xbb714d, 0x232137, 0x35283b, 0xffd269],
  [0x27baa2, 0xf8ba83, 0x283441, 0x364457, 0xffd67a],
  [0xffbe45, 0xf4a677, 0x8a4028, 0xab5130, 0x276670],
  [0xae8bf2, 0xb66f58, 0x412c56, 0x56396f, 0xffbb77],
  [0xf06b86, 0xffc69f, 0xe69851, 0xffbd74, 0xbb3559],
];
const ink = 0x231f30,
  white = 0xfff9e9,
  black = 0x2a3146;
const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.77 });
const ball = new THREE.SphereGeometry(1, 16, 12);
const up = new THREE.Vector3(0, 1, 0);
const { sin, cos, PI } = Math;
const v = (x, y, z) => new THREE.Vector3(x, y, z);

// Bake all rigid pieces belonging to one joint into one indexed mesh.
// The root stays available to the scene for seating and picking.
function joint(parent, x = 0, y = 0, z = 0) {
  const pos = [],
    norm = [],
    rgb = [],
    idx = [];
  const target = new THREE.Mesh(new THREE.BufferGeometry(), mat);
  target.castShadow = target.receiveShadow = true;
  parent.add(target);
  target.position.set(x, y, z);
  function add(g, color, xyz, sc, rot) {
    const q = rot?.isQuaternion ? rot : new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot));
    const m = new THREE.Matrix4().compose(v(...xyz), q, v(...sc));
    const n = new THREE.Matrix3().getNormalMatrix(m);
    const p = new THREE.Vector3(),
      c = new THREE.Color(color);
    const { position, normal } = g.attributes;
    const off = pos.length / 3;
    for (let i = 0; i < position.count; i++) {
      p.fromBufferAttribute(position, i).applyMatrix4(m);
      pos.push(p.x, p.y, p.z);
      p.fromBufferAttribute(normal, i).applyNormalMatrix(n);
      norm.push(p.x, p.y, p.z);
      rgb.push(c.r, c.g, c.b);
    }
    if (g.index) for (const i of g.index.array) idx.push(off + i);
    else for (let i = 0; i < position.count; i++) idx.push(off + i);
  }
  return {
    obj: target,
    orb: (c, x, y, z, w, h = w, d = w, ...rot) => add(ball, c, [x, y, z], [w, h, d], rot),
    box: (c, x, y, z, w, h, d, r, ...rot) =>
      add(new RoundedBoxGeometry(w, h, d, 2, r), c, [x, y, z], [1, 1, 1], rot),
    ring: (c, x, y, z, r, thick, extent = PI * 2, ...rot) =>
      add(new THREE.TorusGeometry(r, thick, 7, 32, extent), c, [x, y, z], [1, 1, 1], rot),
    link(c, start, end, r) {
      const a = v(...start),
        b = v(...end),
        mid = a.clone().lerp(b, 0.5);
      const q = new THREE.Quaternion().setFromUnitVectors(up, b.clone().sub(a).normalize());
      add(new THREE.CapsuleGeometry(r, a.distanceTo(b), 4, 12), c, mid.toArray(), [1, 1, 1], q);
    },
    finish() {
      const g = target.geometry;
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3));
      g.setIndex(idx);
      g.computeBoundingSphere();
    },
  };
}

// 部门着装：实验白大褂、临床手术服、洁净服。未指定时使用原有便装。
const outfits = { coat: 0xf3f7f7, scrub: 0x4fb3b0, clean: 0xc9e4f4 };
export function makeCrew(index, outfit) {
  const i = index % looks.length;
  const [casual, skin, hair, lock, accent] = looks[i];
  const shirt = outfits[outfit] || casual;
  const shade = outfit ? casual : new THREE.Color(shirt).multiplyScalar(0.62);
  const root = new THREE.Group();
  const hips = joint(root),
    chest = joint(root, 0, 0.58, 0);
  const face = joint(chest.obj, 0, 0.72, 0.048);
  const eyes = joint(face.obj, 0, -0.027, 0.273);
  const mouth = joint(face.obj, 0, -0.139, 0.27);
  const arms = [];
  const goggles = outfit === 'coat' || outfit === 'clean',
    specs = goggles || i === 1 || i === 4,
    cans = !outfit && (i === 0 || i === 2);
  const pants = [0x354462, 0xdac2a1, 0x3d5262, 0x31587c, 0x333149, 0x576b94][i];
  hips.box(pants, 0, 0.58, 0, 0.416, 0.183, 0.35, 0.087);
  chest.box(shirt, 0, 0.231, 0.008, 0.448, 0.434, 0.356, 0.137);
  chest.box(shade, 0, 0.059, 0.012, 0.43, 0.082, 0.344, 0.04);
  chest.orb(skin, 0, 0.45, 0.028, 0.119, 0.105, 0.11);
  chest.orb(white, 0, 0.424, 0.044, 0.143, 0.038, 0.137);
  if (outfit === 'coat') hips.box(shirt, 0, 0.6, 0.02, 0.47, 0.17, 0.39, 0.06);
  // Patch and contrasting seams on the jumpers.
  chest.box(white, -0.104, 0.274, 0.188, 0.103, 0.069, 0.015, 0.007);
  chest.box(shade, -0.104, 0.274, 0.198, 0.055, 0.016, 0.008, 0.004);
  chest.orb(shade, 0, 0.36, -0.134, 0.223, 0.118, 0.135);
  chest.orb(shirt, 0, 0.38, -0.14, 0.215, 0.108, 0.14);
  face.box(skin, 0, 0, 0, 0.618, 0.568, 0.549, 0.187);
  face.orb(skin, 0, -0.083, 0.277, 0.033, 0.026, 0.029);
  mouth.orb(ink, 0, 0, 0, 0.045, 0.036, 0.012);
  mouth.orb(0xe57578, 0, -0.013, 0.006, 0.027, 0.016, 0.009);
  face.ring(ink, 0, -0.102, 0.276, 0.049, 0.008, 1.79, 0, 0, PI * 1.5 - 0.895);

  for (const s of [-1, 1]) {
    const k = 0.12 * s;
    hips.link(pants, [k, 0.579, 0], [k, 0.567, 0.344], 0.098);
    hips.link(pants, [k, 0.54, 0.341], [k, 0.223, 0.373], 0.092);
    hips.box(white, k, 0.172, 0.376, 0.157, 0.134, 0.153, 0.045);
    hips.box(white, k, 0.046, 0.423, 0.203, 0.076, 0.325, 0.034, 0, s * 0.075, 0);
    hips.box(black, k, 0.112, 0.424, 0.198, 0.133, 0.315, 0.063, 0, s * 0.075, 0);
    hips.orb(shirt, k + s * 0.089, 0.108, 0.438, 0.014, 0.027, 0.053);
    for (const z of [0.452, 0.497]) hips.box(white, k, 0.175, z, 0.107, 0.014, 0.019, 0.006);
    chest.link(shirt, [s * 0.184, 0.34, 0.013], [s * 0.234, 0.234, 0.177], 0.092);
    chest.link(white, [s * 0.218, 0.275, 0.107], [s * 0.22, 0.265, 0.118], 0.094);
    chest.link(white, [s * 0.085, 0.391, 0.169], [s * 0.081, 0.318, 0.186], 0.009);
    const fore = joint(chest.obj, s * 0.234, 0.234, 0.177);
    fore.link(shirt, [0, 0, 0], [-s * 0.071, 0.036, 0.232], 0.08);
    fore.link(shade, [-s * 0.066, 0.033, 0.219], [-s * 0.077, 0.035, 0.25], 0.073);
    fore.orb(skin, -s * 0.091, 0.036, 0.316, 0.076, 0.055, 0.088);
    fore.orb(skin, -s * 0.15, 0.032, 0.3, 0.037, 0.032, 0.049);
    if (goggles) fore.orb(0x6aa9f0, -s * 0.091, 0.038, 0.32, 0.081, 0.06, 0.092);
    fore.finish();
    arms.push(fore.obj);

    face.orb(skin, s * 0.302, -0.034, 0.005, 0.065, 0.074, 0.052);
    face.orb(
      i === 1 || i === 4 ? 0xbd5b56 : 0xff927a,
      s * 0.178,
      -0.092,
      0.261,
      0.048,
      0.022,
      0.012,
      0,
      s * 0.21,
      0,
    );
    eyes.orb(ink, s * 0.126, 0, 0, 0.026, 0.046, 0.016);
    eyes.orb(white, s * 0.12, 0.016, 0.014, 0.008, 0.009, 0.004);
    face.link(hair, [s * 0.161, 0.053, 0.266], [s * 0.11, 0.061, 0.278], 0.012);
    if (specs) {
      const rim = goggles ? 0x5fc3e6 : i === 1 ? black : 0xffb668;
      face.ring(rim, s * 0.123, -0.022, 0.298, 0.096, 0.013);
      face.link(rim, [s * 0.217, -0.013, 0.3], [s * 0.311, -0.004, 0.043], 0.01);
      face.link(rim, [0, -0.008, 0.297], [s * 0.022, -0.008, 0.297], 0.012);
    }
    if (i === 4 || i === 5) face.orb(accent, s * 0.336, -0.097, 0.043, 0.025);
  }

  // Crown, nape, and individual hairstyles. Geometry faces local +Z.
  face.box(hair, 0, 0.005, -0.125, 0.666, 0.567, 0.415, 0.19);
  face.orb(hair, 0, 0.181, -0.021, 0.342, 0.167, 0.31);
  for (const s of [-1, 1]) face.orb(hair, s * 0.283, 0.099, 0.066, 0.046, 0.125, 0.11);
  if (i === 0) {
    for (let j = 0; j < 5; j++)
      face.orb(
        j < 2 ? lock : hair,
        -0.21 + j * 0.105,
        0.194 + 0.036 * sin(j * 1.5),
        0.207,
        0.103,
        0.137,
        0.091,
        0,
        0.12,
        0.73,
      );
    face.orb(lock, 0.084, 0.311, 0.045, 0.151, 0.069, 0.127, 0, 0, 0.25);
  } else if (i === 1) {
    for (let j = 0; j < 11; j++) {
      const a = (j * 2 * PI) / 11;
      face.orb(
        j % 3 ? hair : lock,
        0.255 * sin(a),
        0.165 + 0.033 * cos(5 * a),
        0.244 * cos(a),
        0.128,
        0.13,
        0.111,
      );
    }
    for (let j = 0; j < 6; j++)
      face.orb(
        j % 2 ? hair : lock,
        0.146 * sin((j * PI) / 3),
        0.286,
        0.124 * cos((j * PI) / 3),
        0.122,
        0.115,
        0.126,
      );
    face.orb(hair, 0, 0.292, 0, 0.157, 0.113, 0.123);
  } else if (i === 2) {
    face.orb(hair, 0, 0.288, -0.214, 0.14, 0.13, 0.129);
    face.orb(accent, 0, 0.28, -0.251, 0.148, 0.135, 0.105);
    face.orb(hair, 0, 0.284, -0.358, 0.194, 0.183, 0.169);
    face.orb(lock, -0.09, 0.193, 0.198, 0.23, 0.089, 0.117, 0.16, -0.22, 0.36);
    face.orb(hair, 0.183, 0.195, 0.178, 0.145, 0.094, 0.098, 0.07, 0.18, -0.58);
  } else if (i === 3) {
    face.orb(accent, 0, 0.198, 0, 0.362, 0.198, 0.34);
    face.orb(accent, 0, 0.141, -0.304, 0.307, 0.032, 0.223, -0.09);
    face.box(accent, 0, 0.169, -0.001, 0.692, 0.105, 0.622, 0.052);
    face.box(white, 0.016, 0.149, 0.306, 0.233, 0.041, 0.029, 0.014);
    face.box(shirt, 0.065, 0.148, 0.322, 0.031, 0.049, 0.022, 0.009);
    face.orb(shirt, 0, 0.392, 0, 0.033, 0.019, 0.033);
    face.orb(white, 0, 0.203, -0.327, 0.069, 0.063, 0.013);
  } else if (i === 4) {
    face.box(hair, 0, -0.033, -0.151, 0.701, 0.623, 0.432, 0.171);
    for (const s of [-1, 1]) {
      face.orb(lock, s * 0.298, 0.006, 0.049, 0.078, 0.287, 0.177, 0, 0, s * 0.119);
      face.orb(hair, s * 0.31, -0.181, 0.06, 0.073, 0.161, 0.141, 0, 0, s * 0.155);
    }
    for (let j = -2; j < 3; j++)
      face.orb(
        j < 0 ? hair : lock,
        j * 0.114,
        0.196 + 0.026 * Math.abs(j),
        0.234 - 0.016 * j * j,
        0.088,
        0.117,
        0.081,
      );
    for (let k = 0; k < 2; k++)
      face.link(accent, [0.208, 0.172 + k * 0.042, 0.259], [0.272, 0.191 + k * 0.042, 0.2], 0.012);
  } else {
    for (const s of [-1, 1]) {
      face.orb(accent, s * 0.24, 0.233, -0.123, 0.109, 0.106, 0.1);
      face.orb(hair, s * 0.308, 0.277, -0.171, 0.146, 0.151, 0.142);
      face.orb(lock, s * 0.328, 0.311, -0.148, 0.105, 0.112, 0.117);
      face.orb(lock, s * 0.158, 0.204, 0.2, 0.173, 0.082, 0.105, 0, s * 0.35, -s * 0.55);
      face.orb(hair, s * 0.298, -0.018, 0.112, 0.038, 0.156, 0.058, 0, 0, s * 0.08);
      face.orb(accent, s * 0.295, 0.196, 0.145, 0.044, 0.05, 0.045);
    }
  }
  if (cans) {
    face.ring(black, 0, -0.018, 0.009, 0.377, 0.033, PI);
    for (const s of [-1, 1]) {
      face.orb(black, s * 0.355, -0.019, 0.017, 0.065, 0.136, 0.128);
      face.orb(i === 0 ? accent : white, s * 0.394, -0.016, 0.02, 0.053, 0.117, 0.109);
      face.orb(shirt, s * 0.435, -0.016, 0.019, 0.019, 0.075, 0.071);
      face.ring(white, s * 0.452, -0.016, 0.02, 0.033, 0.006, 2 * PI, 0, PI / 2, 0);
    }
  }
  for (const part of [hips, chest, face, eyes, mouth]) part.finish();

  let previous = 0,
    event = '',
    elapsed = Infinity,
    speaking = 0,
    typing = 0;
  function react(kind) {
    event = kind;
    elapsed = 0;
  }
  function update(t, mode = 'work') {
    const dt = Math.max(0, Math.min(0.12, t - previous));
    previous = t;
    elapsed += dt;
    const phase = t + i * 1.71;
    const isTalking = mode === 'talk' || (mode === 'meeting' && sin(phase * 1.7) > 0.42);
    const blend = 1 - Math.exp(-10 * dt);
    speaking += (Number(isTalking) - speaking) * blend;
    typing += (Number(mode === 'work') - typing) * blend;
    const u = Math.min(1, elapsed / 1.12);
    const impact = event === 'bonk' ? Math.exp(-4 * u) * sin(16 * PI * u) * (1 - u) : 0;
    const shock = event === 'bonk' ? sin(PI * Math.min(1, u * 2)) : 0;
    const cheer = event === 'praise' ? sin(PI * u) : 0;
    const lift = cheer * (0.55 + 0.45 * cos(u * PI * 4));
    chest.obj.position.y = 0.58 + 0.008 * sin(phase * 2.4) + 0.072 * lift + 0.055 * shock;
    chest.obj.rotation.x = 0.054 * typing - 0.18 * shock + 0.013 * sin(phase * 1.6);
    chest.obj.rotation.z = 0.24 * impact + 0.042 * speaking * sin(phase * 3);
    face.obj.rotation.set(
      0.086 * typing +
        0.038 * sin(phase * 2.5) +
        0.075 * speaking * sin(phase * 8) -
        0.147 * lift -
        0.19 * shock,
      (0.16 - 0.093 * typing) * sin(phase * 1.37) +
        0.065 * cos(phase * 0.81) -
        0.42 * speaking * (mode === 'talk' ? 1 : 0) +
        0.39 * impact,
      0.04 * cos(phase * 1.73) + 0.104 * cheer * sin(u * PI * 4) - 0.11 * shock,
    );
    for (let j = 0; j < 2; j++) {
      arms[j].rotation.x =
        -typing * (0.079 + 0.094 * sin(phase * 17 + j * PI)) -
        0.24 * speaking * (0.62 + 0.52 * sin(phase * 5 + j * PI)) -
        0.93 * cheer -
        0.64 * shock;
      arms[j].rotation.y =
        (j === 0 ? -1 : 1) * (0.043 * typing * sin(phase * 6 + j) + 0.93 * cheer + 0.38 * shock);
    }
    const blink = phase % (3 + i * 0.205);
    eyes.obj.scale.y = shock > 0.12 || cheer > 0.48 ? 0.16 : Math.min(1, 0.08 + Math.abs(blink - 0.22) * 14);
    mouth.obj.visible = shock > 0.05 || cheer > 0.12 || speaking > 0.08;
    mouth.obj.scale.y = 0.31 + 0.73 * shock + 0.48 * cheer + speaking * (0.37 + 0.29 * sin(phase * 22));
  }
  return { root, update, react };
}
