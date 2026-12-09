// How we work: four stroked-toon dioramas, one per step card.
// Every scene is a pure function of t (seconds in its loop). Free orbit, reset to the hero angle.
// Look: stroked-toon (diorama playbook 5.7.0). Sourcing: hybrid, see CREDITS.md.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as skClone } from 'three/addons/utils/SkeletonUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createStrokedToon } from './stroked-toon.js';
import { createDioramaOrbit } from './orbit.js';


// OutlineEffect (r170) builds its ShaderMaterials without `clipping`, so the outline of a truck
// leaving the slab drew a dark ghost past the clip planes. Opt those materials in as they are made.
const setValues = THREE.Material.prototype.setValues;
THREE.Material.prototype.setValues = function (values) {
  if (values && values.type === 'OutlineEffect') values = { ...values, clipping: true };
  return setValues.call(this, values);
};
const TAU = Math.PI * 2;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, k) => a + (b - a) * k;
const smooth = k => { k = clamp(k); return k * k * (3 - 2 * k); };
const win = (t, a, b) => smooth((t - a) / (b - a));
const lerpAngle = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;

// authored colour family: warm stone, timber, moss, one accent (the site's moss green)
const C = {
  slab: 0x4b5244, slabSide: 0x262b22, wall: 0xebe5d8, wallIn: 0xd9d1c1, floor: 0xb98d5f, floorDark: 0x8f6a45,
  trim: 0x3a4a35, roof: 0x2f3d2b, accent: 0x9cc43c, glass: 0xbfe0dc, frame: 0x22261f, soil: 0x5a3f2a,
  bark: 0x6b4a32, moss: 0x7fa03a, mossDark: 0x55762a, fern: 0x93b84a, leaf: 0x4f8a3a, red: 0xc7563f,
  rock: 0x8d8a80, paper: 0xf6f2e8, sofa: 0x9b6f52, rug: 0xc9b48a, metal: 0x8b8f8c, screen: 0xd9f0a0,
  tape: 0xe3b43a, crate: 0xc2995f, sky: 0xcfe6ef, dusk: 0x3b4636, warm: 0xffd68a,
};

// ------------------------------------------------------------------------- loading
let gltfs;
function loadModels() {
  if (!gltfs) {
    const loader = new GLTFLoader();
    // file:// can't fetch .glb files; the standalone build ships them as base64 in models.js
    const packed = globalThis.__PROCESS_MODELS;
    const get = n => packed
      ? loader.parseAsync(Uint8Array.from(atob(packed[n]), c => c.charCodeAt(0)).buffer, '')
      : loader.loadAsync(new URL('./models/' + n + '.glb', import.meta.url).href);
    gltfs = Promise.all([get('casual'), get('farmer'), get('truck')])
      .then(([client, maker, truck]) => ({ client, maker, truck }));
  }
  return gltfs;
}

// ------------------------------------------------------------------------- kit
function kit(look) {
  const cache = new Map();
  const mat = (hex, o = {}) => {
    const key = hex + JSON.stringify(o);
    if (!cache.has(key)) cache.set(key, look.toon(hex, o));
    return cache.get(key);
  };
  const box = (parent, w, h, d, color, x = 0, y = 0, z = 0, r = 0.02, o) => {
    const g = r > 0 ? new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2, h / 2, d / 2)) : new THREE.BoxGeometry(w, h, d);
    const m = new THREE.Mesh(g, typeof color === 'number' ? mat(color, o) : color);
    m.position.set(x, y, z); m.castShadow = m.receiveShadow = true;
    parent.add(m); return m;
  };
  const cyl = (parent, rt, rb, h, color, x = 0, y = 0, z = 0, seg = 16, o) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), typeof color === 'number' ? mat(color, o) : color);
    m.position.set(x, y, z); m.castShadow = m.receiveShadow = true;
    parent.add(m); return m;
  };
  const ball = (parent, r, color, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, o) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), typeof color === 'number' ? mat(color, o) : color);
    m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.castShadow = m.receiveShadow = true;
    parent.add(m); return m;
  };
  return { mat, box, cyl, ball };
}

// the slab every scene stands on; returns the half sizes for clipping and fit
function slab(K, root, w, d) {
  K.box(root, w, 0.3, d, C.slab, 0, -0.15, 0, 0.06);
  K.box(root, w - 0.04, 0.04, d - 0.04, C.slabSide, 0, -0.32, 0, 0.02); // under-lip, reads as a bevelled base
  return { hx: w / 2, hz: d / 2 };
}

// a wall along x (back) or z (left), with optional rectangular openings cut as real pieces
function wall(K, root, { axis, at, from, to, h = 2.3, t = 0.14, color = C.wall, holes = [] }) {
  const pieces = [];
  const put = (a0, a1, y0, y1) => {
    if (a1 - a0 < 0.01 || y1 - y0 < 0.01) return;
    const len = a1 - a0, mid = (a0 + a1) / 2, hy = y1 - y0;
    pieces.push(axis === 'x'
      ? K.box(root, len, hy, t, color, mid, y0 + hy / 2, at, 0.015)
      : K.box(root, t, hy, len, color, at, y0 + hy / 2, mid, 0.015));
  };
  const hs = [...holes].sort((a, b) => a.a0 - b.a0);
  let cur = from;
  for (const o of hs) {
    put(cur, o.a0, 0, h);
    put(o.a0, o.a1, 0, o.y0);
    put(o.a0, o.a1, o.y1, h);
    cur = o.a1;
  }
  put(cur, to, 0, h);
  K.box(root, axis === 'x' ? to - from + 0.02 : t + 0.04, 0.06, axis === 'x' ? t + 0.04 : to - from + 0.02,
    C.trim, axis === 'x' ? (from + to) / 2 : at, h + 0.03, axis === 'x' ? at : (from + to) / 2, 0.01); // cap rail
  return pieces;
}

// window frame + glass in a hole of a wall
function windowIn(K, root, { axis, at, a0, a1, y0, y1, glow }) {
  const w = a1 - a0, h = y1 - y0, m = (a0 + a1) / 2, ym = (y0 + y1) / 2;
  const g = new THREE.Group(); root.add(g);
  if (axis === 'x') g.position.set(m, ym, at); else { g.position.set(at, ym, m); g.rotation.y = Math.PI / 2; }
  const f = 0.05;
  K.box(g, w, f, 0.18, C.trim, 0, h / 2 - f / 2, 0, 0.01);
  K.box(g, w, f, 0.24, C.trim, 0, -h / 2 + f / 2, 0.03, 0.01); // sill sticks out
  K.box(g, f, h, 0.18, C.trim, -w / 2 + f / 2, 0, 0, 0.01);
  K.box(g, f, h, 0.18, C.trim, w / 2 - f / 2, 0, 0, 0.01);
  K.box(g, f * 0.6, h - f, 0.12, C.trim, 0, 0, 0, 0.005); // mullion
  const pane = new THREE.Mesh(new THREE.PlaneGeometry(w - f, h - f),
    glow ? look_flat(K, C.dusk) : K.mat(C.sky, { outline: false, transparent: true, opacity: 0.55, depthWrite: false }));
  g.add(pane);
  return { group: g, pane };
}
const look_flat = (K, c) => new THREE.MeshBasicMaterial({ color: c, userData: { outlineParameters: { visible: false } } });

// --------------------------------------------------------------- the fourestbox tank
// growth g in [0,1]: substrate, branch, stones, moss, ferns, bromeliad, in that order
function tank(K, parent, { w = 1.2, h = 0.8, d = 0.6, cabinet = 0.0 } = {}) {
  const root = new THREE.Group(); parent.add(root);
  if (cabinet > 0) {
    K.box(root, w + 0.06, cabinet, d + 0.06, C.frame, 0, cabinet / 2, 0, 0.03);
    K.box(root, w - 0.1, 0.02, 0.01, C.accent, 0, cabinet - 0.12, d / 2 + 0.035, 0.004, { outline: false }); // brand line
  }
  const base = cabinet;
  const inner = new THREE.Group(); inner.position.y = base; root.add(inner);
  // back panel and frame (glass edges)
  K.box(inner, w - 0.04, h - 0.04, 0.02, 0x1f2b1c, 0, h / 2, -d / 2 + 0.02, 0.005);
  const e = 0.035;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) K.box(inner, e, h, e, C.frame, sx * (w / 2 - e / 2), h / 2, sz * (d / 2 - e / 2), 0.008);
  for (const y of [e / 2, h - e / 2]) for (const sz of [-1, 1]) K.box(inner, w, e, e, C.frame, 0, y, sz * (d / 2 - e / 2), 0.008);
  for (const y of [e / 2, h - e / 2]) for (const sx of [-1, 1]) K.box(inner, e, e, d, C.frame, sx * (w / 2 - e / 2), y, 0, 0.008);
  const glassM = K.mat(C.glass, { outline: false, transparent: true, opacity: 0.16, depthWrite: false });
  const front = new THREE.Mesh(new THREE.PlaneGeometry(w - e, h - e), glassM); front.position.set(0, h / 2, d / 2 - 0.01); inner.add(front);
  const side = new THREE.Mesh(new THREE.PlaneGeometry(d - e, h - e), glassM); side.rotation.y = Math.PI / 2; side.position.set(w / 2 - 0.01, h / 2, 0); inner.add(side);
  // contents, each piece with its own growth window
  const parts = [];
  const add = (obj, g0, g1, axis = 'all') => { parts.push({ obj, g0, g1, axis, s: obj.scale.clone() }); return obj; };
  const soil = add(K.box(inner, w - 0.08, 0.12, d - 0.08, C.soil, 0, 0.06 + e / 2, 0, 0.02), 0.0, 0.15, 'y');
  soil.position.y = e / 2; soil.geometry.translate(0, 0.06, 0);
  const sy = e / 2 + 0.12;
  // branch: three tapered segments, rising from the back-left
  const br = add(new THREE.Group(), 0.12, 0.3); br.position.set(-w * 0.28, sy, -d * 0.15); inner.add(br);
  const bk = h / 0.75 * 0.5;
  let p = new THREE.Vector3(), segs = [[0.5 * bk, 0.7, 0.05], [0.42 * bk, 0.25, 0.04], [0.3 * bk, -0.5, 0.03]];
  let ang = 0;
  for (const [len, turn, r] of segs) {
    ang += turn * 0.6;
    const c = K.cyl(br, r * 0.8, r, len, C.bark, 0, 0, 0, 8);
    const dir = new THREE.Vector3(Math.sin(ang), Math.cos(ang), 0.1);
    c.position.copy(p).addScaledVector(dir, len / 2);
    c.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    p.addScaledVector(dir, len);
    K.ball(br, r * 0.9, C.bark, p.x, p.y, p.z);
  }
  // stones
  [[0.25, 0.08, 0.06], [0.36, 0.06, -0.1], [-0.05, 0.05, 0.14]].forEach(([x, r, z], i) =>
    add(K.ball(inner, r * (w / 1.2), C.rock, x * w, sy + r * 0.3, z * d, 1.3, 0.8, 1.1), 0.25 + i * 0.04, 0.4));
  // moss mounds over substrate and branch base
  [[-0.32, 0.12, 0.1], [-0.1, 0.1, -0.18], [0.12, 0.13, 0.05], [0.34, 0.1, -0.15], [-0.42, 0.09, -0.25], [0.02, 0.08, 0.28]].forEach(([x, r, z], i) =>
    add(K.ball(inner, r * (w / 1.2), i % 2 ? C.moss : C.mossDark, x * w, sy, z * d, 1.5, 0.55, 1.2), 0.38 + i * 0.04, 0.62));
  // ferns: rosettes of tilted blades
  [[0.3, -0.12, 0.28], [-0.18, 0.12, 0.24], [0.08, -0.25, 0.32]].forEach(([x, z, hgt], i) => {
    const f = add(new THREE.Group(), 0.55 + i * 0.06, 0.85); f.position.set(x * w, sy + 0.02, z * d); inner.add(f);
    for (let k = 0; k < 7; k++) {
      const b = K.box(f, 0.05, hgt * (w / 1.2), 0.012, k % 2 ? C.fern : C.leaf, 0, 0, 0, 0.005);
      b.geometry.translate(0, hgt * (w / 1.2) / 2, 0); b.position.set(0, 0, 0);
      b.rotation.set(0.55 + (k % 3) * 0.12, k / 7 * TAU, 0, 'YXZ');
    }
  });
  // bromeliad on the branch top
  const bro = add(new THREE.Group(), 0.78, 1.0); bro.position.copy(p).add(br.position).add(new THREE.Vector3(0, 0.02, 0)); inner.add(bro);
  for (let k = 0; k < 6; k++) {
    const b = K.box(bro, 0.03, 0.12, 0.01, k % 2 ? C.red : C.leaf, 0, 0, 0, 0.004);
    b.geometry.translate(0, 0.06, 0); b.rotation.set(0.7, k / 6 * TAU, 0, 'YXZ');
  }
  root.userData.h = base + h;
  return {
    root, h: base + h,
    grow(g) {
      for (const q of parts) {
        const k = smooth((g - q.g0) / (q.g1 - q.g0));
        if (q.axis === 'y') q.obj.scale.set(q.s.x, Math.max(0.001, q.s.y * k), q.s.z);
        else q.obj.scale.copy(q.s).multiplyScalar(Math.max(0.001, k));
        q.obj.visible = k > 0.001;
      }
    },
    sway(t) { for (const q of parts) if (q.obj.isGroup && q.obj !== br) q.obj.rotation.z = Math.sin(t * 1.3 + q.g0 * 20) * 0.04; },
  };
}

function plantPot(K, parent, x, z, s = 1) {
  const g = new THREE.Group(); g.position.set(x, 0, z); g.scale.setScalar(s); parent.add(g);
  K.cyl(g, 0.17, 0.13, 0.3, C.slabSide, 0, 0.15, 0, 14);
  K.cyl(g, 0.15, 0.15, 0.02, C.soil, 0, 0.29, 0, 14);
  for (let k = 0; k < 6; k++) {
    const b = K.box(g, 0.08, 0.42, 0.012, k % 2 ? C.leaf : C.fern, 0, 0.3, 0, 0.006);
    b.geometry.translate(0, 0.21, 0); b.rotation.set(0.35 + (k % 2) * 0.15, k / 6 * TAU, 0, 'YXZ');
  }
  return g;
}

function sofa(K, parent, x, z, yaw) {
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = yaw; parent.add(g);
  K.box(g, 1.7, 0.22, 0.8, C.sofa, 0, 0.2, 0, 0.06);
  K.box(g, 1.7, 0.5, 0.2, C.sofa, 0, 0.5, -0.32, 0.07);
  for (const s of [-1, 1]) K.box(g, 0.18, 0.4, 0.8, C.sofa, s * 0.82, 0.38, 0, 0.07);
  for (const s of [-1, 1]) K.box(g, 0.78, 0.12, 0.6, 0xb08463, s * 0.39, 0.37, 0.06, 0.05);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) K.box(g, 0.06, 0.1, 0.06, C.frame, sx * 0.78, 0.05, sz * 0.32, 0.01);
  return g;
}

// ------------------------------------------------------------------------- actors
function toonify(obj, look, { thin = 0.0024 } = {}) {
  obj.traverse(o => {
    if (!o.isMesh) return;
    o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false;
    const conv = m => {
      const tiny = /eye|brow/i.test(m.name);
      const n = look.toon(m.color ? m.color.getHex() : 0xffffff, { map: m.map || null, outline: !tiny, stroke: thin });
      n.name = m.name; return n;
    };
    o.material = Array.isArray(o.material) ? o.material.map(conv) : conv(o.material);
  });
}

function actor(gltf, look, height = 1.7) {
  const holder = new THREE.Group();
  const obj = skClone(gltf.scene);
  holder.add(obj);
  toonify(obj, look);
  obj.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(obj);
  const s = height / (b.max.y - b.min.y);
  obj.scale.multiplyScalar(s);
  obj.updateMatrixWorld(true);
  const b2 = new THREE.Box3().setFromObject(obj);
  obj.position.y -= b2.min.y;
  const mixer = new THREE.AnimationMixer(obj);
  const actions = {};
  for (const clip of gltf.animations) {
    const a = mixer.clipAction(clip); a.play(); a.setEffectiveWeight(0);
    actions[clip.name.split('|').pop()] = a;
  }
  // contact shadow under the feet
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.32, 24), new THREE.MeshBasicMaterial({ color: 0x2b2a22, transparent: true, opacity: 0.22, depthWrite: false }));
  shadow.material.userData.outlineParameters = { visible: false };
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.012; holder.add(shadow);
  // clips: [{name, time, w, once}]
  function pose(list) {
    for (const a of Object.values(actions)) a.setEffectiveWeight(0);
    for (const { name, time, w = 1, once } of list) {
      const a = actions[name]; if (!a) continue;
      const dur = a.getClip().duration;
      a.time = once ? Math.min(time, dur - 1e-3) : ((time % dur) + dur) % dur;
      a.setEffectiveWeight(w);
    }
    mixer.update(0);
  }
  const hand = obj.getObjectByName('WristR') || obj.getObjectByName('Wrist.R'); // GLTFLoader strips the dot
  function hold(prop, [x, y, z] = [0, 0, 0], [rx, ry, rz] = [0, 0, 0]) {
    const pivot = new THREE.Group(); hand.add(pivot);
    obj.updateMatrixWorld(true);
    const ws = new THREE.Vector3(); hand.getWorldScale(ws);
    pivot.scale.set(1 / ws.x, 1 / ws.y, 1 / ws.z);
    prop.position.set(x, y, z); prop.rotation.set(rx, ry, rz); pivot.add(prop);
    return pivot;
  }
  return { group: holder, pose, actions, hold };
}

// schedule: [{clip, from, to, once?, speed?}] -> blended clip list at t (0.3 s crossfades)
function scheduleAt(sched, t, blend = 0.3) {
  let i = sched.findIndex(s => t >= s.from && t < s.to);
  if (i < 0) i = t < sched[0].from ? 0 : sched.length - 1;
  const s = sched[i], sp = s.speed ?? 1;
  const out = [{ name: s.clip, time: (t - s.from) * sp, once: s.once, w: 1 }];
  if (i > 0 && t - s.from < blend) {
    const p = sched[i - 1], k = smooth((t - s.from) / blend);
    out[0].w = k;
    out.push({ name: p.clip, time: (t - p.from) * (p.speed ?? 1), once: p.once, w: 1 - k });
  }
  return out;
}

// path keys [{t, x, z, yaw}] -> position + yaw at t (linear in space, eased yaw)
function pathAt(keys, t) {
  if (t <= keys[0].t) return { ...keys[0] };
  for (let i = 1; i < keys.length; i++) {
    const a = keys[i - 1], b = keys[i];
    if (t <= b.t) {
      const k = (t - a.t) / (b.t - a.t);
      return { x: lerp(a.x, b.x, k), z: lerp(a.z, b.z, k), yaw: lerpAngle(a.yaw, b.yaw, smooth(k)) };
    }
  }
  return { ...keys[keys.length - 1] };
}
const face = (dx, dz) => Math.atan2(dx, dz);

// ------------------------------------------------------------------------- the four scenes
// each returns { root, loop, hero, clip:{hx,hz}|null, fit:Box3, update(t) }

function sceneEnquiry(look, M) {
  const K = kit(look), root = new THREE.Group();
  const { hx, hz } = slab(K, root, 5.6, 4.0);
  // client's room, left half
  K.box(root, 2.7, 0.04, 3.7, C.floor, -1.4, 0.02, -0.1, 0.01);
  for (let i = 0; i < 6; i++) K.box(root, 0.012, 0.045, 3.7, C.floorDark, -2.7 + i * 0.46, 0.022, -0.1, 0, { outline: false });
  wall(K, root, { axis: 'x', at: -1.93, from: -2.8, to: -0.1, holes: [{ a0: -2.2, a1: -1.1, y0: 0.9, y1: 1.9 }] });
  windowIn(K, root, { axis: 'x', at: -1.93, a0: -2.2, a1: -1.1, y0: 0.9, y1: 1.9 });
  wall(K, root, { axis: 'z', at: -2.73, from: -2.0, to: 1.8 });
  // standing desk + laptop
  const desk = new THREE.Group(); desk.position.set(-2.0, 0, -0.35); root.add(desk);
  K.box(desk, 0.7, 0.05, 1.1, C.bark, 0, 1.02, 0, 0.015);
  for (const sz of [-1, 1]) K.box(desk, 0.06, 1.0, 0.06, C.frame, 0, 0.5, sz * 0.48, 0.01);
  K.box(desk, 0.5, 0.04, 0.06, C.frame, 0, 0.12, 0, 0.01);
  K.box(desk, 0.06, 0.04, 1.0, C.frame, 0, 0.12, 0, 0.01);
  K.box(desk, 0.3, 0.02, 0.42, C.metal, 0.05, 1.055, 0, 0.008);
  const lid = new THREE.Group(); lid.position.set(-0.1, 1.065, 0); lid.rotation.z = -0.25; desk.add(lid);
  K.box(lid, 0.02, 0.3, 0.42, C.metal, 0, 0.15, 0, 0.006);
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.38, 0.26), look_flat(K, C.screen)); scr.rotation.y = Math.PI / 2; scr.position.set(0.012, 0.15, 0); lid.add(scr);
  plantPot(K, root, -2.4, 1.2, 1.1);
  // the fourestbox studio, right half
  const st = new THREE.Group(); st.position.set(1.5, 0, -0.9); root.add(st);
  const W = 2.5, D = 1.9, H = 2.2;
  K.box(st, W, 0.04, D, 0x4a4038, 0, 0.02, 0, 0.01);
  wall(K, { add: o => st.add(o) }, { axis: 'x', at: -D / 2 + 0.07, from: -W / 2, to: W / 2, h: H });
  wall(K, { add: o => st.add(o) }, { axis: 'z', at: -W / 2 + 0.07, from: -D / 2, to: D / 2, h: H });
  wall(K, { add: o => st.add(o) }, { axis: 'z', at: W / 2 - 0.07, from: -D / 2, to: D / 2, h: H });
  // front wall: window left, door right
  wall(K, { add: o => st.add(o) }, { axis: 'x', at: D / 2 - 0.07, from: -W / 2, to: W / 2, h: H, holes: [{ a0: -0.95, a1: -0.15, y0: 0.8, y1: 1.6 }, { a0: 0.25, a1: 0.95, y0: 0, y1: 1.85 }] });
  const sw = windowIn(K, st, { axis: 'x', at: D / 2 - 0.07, a0: -0.95, a1: -0.15, y0: 0.8, y1: 1.6, glow: true });
  K.box(st, W + 0.2, 0.12, D + 0.2, C.roof, 0, H + 0.06, 0, 0.03);
  K.box(st, 0.9, 0.18, 0.04, C.accent, 0, H - 0.18, D / 2 + 0.01, 0.01); // sign band
  const door = new THREE.Group(); door.position.set(0.25, 0, D / 2 - 0.07); st.add(door);
  K.box(door, 0.7, 1.84, 0.06, C.accent, 0.35, 0.92, 0, 0.02);
  K.ball(door, 0.035, C.frame, 0.6, 0.95, 0.05);
  const slot = K.box(st, 0.26, 0.06, 0.06, C.frame, 1.12, 1.05, D / 2 - 0.02, 0.01); // letterbox
  const flap = new THREE.Group(); flap.position.set(1.12, 1.08, D / 2 + 0.02); st.add(flap);
  K.box(flap, 0.26, 0.06, 0.012, C.metal, 0, -0.03, 0, 0.004);
  // tiny tank glowing in the studio window
  const tk = tank(K, st, { w: 0.6, h: 0.42, d: 0.35 }); tk.root.position.set(-0.55, 0.78, 0.4); tk.grow(1);
  K.box(st, 0.8, 0.78, 0.45, C.frame, -0.55, 0.39, 0.4, 0.02);
  // stepping stones between the two
  [[-0.1, 0.9], [0.5, 1.15], [1.1, 0.95], [1.8, 0.75]].forEach(([x, z], i) => K.box(root, 0.42, 0.04, 0.32, C.rock, x, 0.02, z, 0.02).rotation.y = i * 0.4);
  plantPot(K, root, 2.6, 0.7, 0.9);
  // envelope
  const env = new THREE.Group(); root.add(env);
  const ENV = 1.6;
  K.box(env, 0.3, 0.02, 0.2, C.paper, 0, 0, 0, 0.004);
  const v = K.box(env, 0.3, 0.004, 0.012, C.accent, 0, 0.012, 0, 0, { outline: false });
  // cast
  const client = actor(M.client, look); root.add(client.group);
  const maker = actor(M.maker, look); root.add(maker.group);
  const L = 10;
  const from = new THREE.Vector3(-1.78, 1.25, -0.35), ctrl = new THREE.Vector3(0.6, 3.1, 1.3), to = new THREE.Vector3(2.62, 1.06, 0.12);
  const curve = new THREE.QuadraticBezierCurve3(from, ctrl, to);
  const glow0 = new THREE.Color(C.dusk), glow1 = new THREE.Color(C.warm);
  return {
    root, loop: L, hero: 3.2, clip: null, fit: new THREE.Box3(new THREE.Vector3(-hx, -0.34, -hz), new THREE.Vector3(hx, 2.45, hz)),
    update(t) {
      // client at the desk, writing; turns to wave when the studio door opens
      const turn = win(t, 6.3, 6.9) * (1 - win(t, 8.8, 9.4));
      client.group.position.set(-1.45, 0, -0.35);
      client.group.rotation.y = lerpAngle(-Math.PI / 2, face(1, 0.25), turn);
      client.pose(scheduleAt([{ clip: 'Interact', from: 0, to: 6.4, speed: 0.7 }, { clip: 'Wave', from: 6.4, to: 8.9, once: true, speed: 1 }, { clip: 'Idle', from: 8.9, to: L }], t));
      // envelope: lifts off the screen, arcs over, slips into the letterbox
      const k = clamp((t - 1.6) / 2.6);
      env.visible = t > 1.4 && t < 4.5;
      const pop = win(t, 1.4, 1.8) * (1 - win(t, 4.2, 4.5));
      env.scale.setScalar(Math.max(0.001, pop * ENV));
      curve.getPoint(smooth(k), env.position);
      env.rotation.set(0.25 * Math.sin(k * TAU), -0.4 + k * 0.4, 0.2 * Math.sin(k * Math.PI));
      flap.rotation.x = -0.9 * win(t, 4.1, 4.3) * (1 - win(t, 4.6, 5.0));
      sw.pane.material.color.copy(glow0).lerp(glow1, win(t, 4.4, 5.0) * (1 - win(t, 9.3, 10)));
      // the studio answers: door opens, maker steps out, waves, goes back in
      door.rotation.y = 1.35 * win(t, 5.0, 5.6) * (1 - win(t, 9.2, 9.8));
      const p = pathAt([{ t: 0, x: 2.1, z: -1.15, yaw: 0 }, { t: 5.6, x: 2.1, z: -1.15, yaw: 0 }, { t: 6.5, x: 2.1, z: 0.6, yaw: 0 },
        { t: 6.8, x: 2.1, z: 0.6, yaw: face(-1, -0.3) }, { t: 8.6, x: 2.1, z: 0.6, yaw: face(-1, -0.3) }, { t: 8.9, x: 2.1, z: 0.6, yaw: Math.PI },
        { t: 9.6, x: 2.1, z: -1.15, yaw: Math.PI }], t);
      maker.group.position.set(p.x, 0, p.z); maker.group.rotation.y = p.yaw;
      maker.group.visible = t > 5.1 && t < 9.7;
      maker.pose(scheduleAt([{ clip: 'Idle', from: 0, to: 5.6 }, { clip: 'Walk', from: 5.6, to: 6.5 }, { clip: 'Wave', from: 6.6, to: 8.6, once: true },
        { clip: 'Walk', from: 8.8, to: 9.6 }, { clip: 'Idle', from: 9.6, to: L }], t));
    },
  };
}

function room(K, root, hx, hz, { winA = [-1.4, 0.0] } = {}) {
  K.box(root, hx * 2 - 0.1, 0.04, hz * 2 - 0.1, C.floor, 0, 0.02, 0, 0.01);
  for (let i = 1; i < 11; i++) K.box(root, 0.012, 0.045, hz * 2 - 0.1, C.floorDark, -hx + i * (hx * 2 / 11), 0.022, 0, 0, { outline: false });
  wall(K, root, { axis: 'x', at: -hz + 0.07, from: -hx, to: hx, holes: [{ a0: winA[0], a1: winA[1], y0: 0.8, y1: 2.0 }] });
  windowIn(K, root, { axis: 'x', at: -hz + 0.07, a0: winA[0], a1: winA[1], y0: 0.8, y1: 2.0 });
  wall(K, root, { axis: 'z', at: -hx + 0.07, from: -hz, to: hz });
  // sunlight pool from the window
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(winA[1] - winA[0], 1.6), new THREE.MeshBasicMaterial({ color: 0xfff1c9, transparent: true, opacity: 0.35, depthWrite: false }));
  pool.material.userData.outlineParameters = { visible: false };
  pool.rotation.x = -Math.PI / 2; pool.position.set((winA[0] + winA[1]) / 2 + 0.25, 0.045, -hz + 1.0); root.add(pool);
}

function sceneVisit(look, M) {
  const K = kit(look), root = new THREE.Group();
  const { hx, hz } = slab(K, root, 5.6, 4.0);
  room(K, root, hx, hz, { winA: [-1.9, -0.6] });
  sofa(K, root, -2.25, 0.4, Math.PI / 2);
  K.box(root, 1.6, 0.012, 1.2, C.rug, -1.0, 0.05, 0.6, 0.004);
  plantPot(K, root, -2.4, -1.5, 1);
  // the empty corner where the piece will live: a dashed outline on the floor
  const A = { x0: 0.75, x1: 2.45, z0: -1.75, z1: -0.85 };
  const dash = (x, z, len, rotY) => { const m = K.box(root, len, 0.012, 0.05, C.accent, x, 0.05, z, 0, { outline: false }); m.rotation.y = rotY; };
  for (let x = A.x0; x < A.x1 - 0.05; x += 0.22) { dash(x + 0.07, A.z0, 0.13, 0); dash(x + 0.07, A.z1, 0.13, 0); }
  for (let z = A.z0; z < A.z1 - 0.05; z += 0.22) { dash(A.x0, z + 0.07, 0.13, Math.PI / 2); dash(A.x1, z + 0.07, 0.13, Math.PI / 2); }
  // tape measure: a case and a blade that runs out along the front edge, then up the wall
  const tape = new THREE.Group(); root.add(tape);
  K.box(tape, 0.12, 0.12, 0.06, C.tape, 0, 0.06, 0, 0.02);
  const blade = K.box(root, 1, 0.006, 0.035, C.tape, 0, 0.06, A.z1 + 0.05, 0, { outline: false });
  blade.geometry.translate(0.5, 0, 0);
  const rise = K.box(root, 0.035, 1, 0.006, C.tape, A.x1 - 0.02, 0, -hz + 0.16, 0, { outline: false });
  rise.geometry.translate(0, 0.5, 0);

  // the planning board: an easel with a sketch, a light chart, swatches and a note appearing on it
  const E = { x: -0.15, z: -1.15 };
  const easel = new THREE.Group(); easel.position.set(E.x, 0, E.z); easel.rotation.y = 0.12; root.add(easel);
  for (const sx of [-1, 1]) { const l = K.box(easel, 0.05, 2.0, 0.05, C.bark, sx * 0.6, 1.0, 0, 0.01); l.rotation.z = -sx * 0.06; }
  const back = K.box(easel, 0.05, 1.7, 0.05, C.bark, 0, 0.8, -0.32, 0.01); back.rotation.x = -0.2;
  K.box(easel, 1.4, 0.05, 0.1, C.bark, 0, 0.88, 0.04, 0.01); // ledge
  const panel = new THREE.Group(); panel.position.set(0, 1.42, 0.05); panel.rotation.x = -0.08; panel.scale.setScalar(1.2); easel.add(panel);
  K.box(panel, 1.24, 0.86, 0.03, C.paper, 0, 0, 0, 0.012);
  const ink = 0x2f3a2b, F = 0.022;
  const mark = (w, h, color, x, y, rz = 0, origin = 'c') => {
    const m = K.box(panel, w, h, 0.006, color, 0, 0, 0, 0, { outline: false });
    if (origin === 'l') m.geometry.translate(w / 2, 0, 0);
    if (origin === 'b') m.geometry.translate(0, h / 2, 0);
    m.position.set(x, y, F); m.rotation.z = rz; return m;
  };
  // sketch of the tank: frame, branch, plants
  const sk = [mark(0.46, 0.014, ink, -0.5, -0.13, 0, 'l'), mark(0.014, 0.3, ink, -0.04, -0.13, 0, 'b'), mark(0.46, 0.014, ink, -0.04, 0.17, Math.PI, 'l'), mark(0.014, 0.3, ink, -0.5, 0.17, Math.PI, 'b')];
  const branch = mark(0.26, 0.012, C.bark, -0.44, -0.1, 0.75, 'l');
  const blobs = [[-0.42, -0.08], [-0.3, -0.09], [-0.15, -0.08]].map(([x, y], i) => { const m = new THREE.Mesh(new THREE.CircleGeometry(0.045 + i * 0.01, 16), K.mat(i % 2 ? C.moss : C.leaf, { outline: false })); m.position.set(x, y, F); panel.add(m); return m; });
  // light chart: axes and four bars rising
  const axes = [mark(0.4, 0.01, ink, 0.1, -0.2, 0, 'l'), mark(0.01, 0.34, ink, 0.1, -0.2, 0, 'b')];
  const bars = [0.14, 0.24, 0.3, 0.18].map((h, i) => ({ m: mark(0.06, h, i === 2 ? C.accent : C.fern, 0.16 + i * 0.085, -0.19, 0, 'b'), h }));
  // swatches the client pins up, and a sticky note
  const sw = [C.moss, C.bark, C.rock].map((c, i) => mark(0.09, 0.09, c, -0.47 + i * 0.12, -0.3));
  const note = mark(0.15, 0.15, 0xf0d45a, 0.43, 0.24, 0.12);
  // the maker's marker pen
  const pen = new THREE.Group(); K.cyl(pen, 0.014, 0.014, 0.16, C.frame, 0, 0, 0, 8); K.cyl(pen, 0.015, 0.015, 0.03, C.accent, 0, 0.07, 0, 8);

  const client = actor(M.client, look); root.add(client.group);
  const maker = actor(M.maker, look); root.add(maker.group);
  const penHeld = maker.hold(pen, [0, 0.09, 0.03], [0.4, 0, 0]);
  const L = 14;
  const atBoard = face(E.x - 0.15 - 0.4, E.z + 0.58), clientBoard = face(E.x + 0.85, E.z + 0.5);
  const keys = [
    { t: 0, x: 3.6, z: 0.3, yaw: -Math.PI / 2 }, { t: 0.3, x: 3.6, z: 0.3, yaw: -Math.PI / 2 }, { t: 2.6, x: 0.8, z: 0.3, yaw: -Math.PI / 2 },
    { t: 4.2, x: 0.8, z: 0.3, yaw: -Math.PI / 2 }, { t: 4.4, x: 0.8, z: 0.3, yaw: face(-0.25, -0.8) },
    { t: 5.3, x: 0.4, z: -0.58, yaw: face(-0.25, -0.8) }, { t: 5.6, x: 0.4, z: -0.58, yaw: atBoard },
    { t: 8.9, x: 0.4, z: -0.58, yaw: atBoard }, { t: 9.2, x: 0.4, z: -0.58, yaw: face(-1, 0) },
    { t: 10.2, x: 0.4, z: -0.58, yaw: face(-1, 0) }, { t: 10.4, x: 0.4, z: -0.58, yaw: face(0.9, -0.15) },
    { t: 11.1, x: 1.45, z: -0.6, yaw: face(0.9, -0.15) }, { t: 11.3, x: 1.45, z: -0.6, yaw: Math.PI },
    { t: 12.6, x: 1.45, z: -0.6, yaw: Math.PI }, { t: 12.9, x: 1.45, z: -0.6, yaw: face(1, 0.45) }, { t: 14, x: 3.7, z: 0.5, yaw: face(1, 0.45) },
  ];
  const ckeys = [
    { t: 0, x: -0.55, z: 0.35, yaw: face(1, 0) }, { t: 4.2, x: -0.55, z: 0.35, yaw: face(1, 0) }, { t: 4.4, x: -0.55, z: 0.35, yaw: face(-0.3, -0.85) },
    { t: 5.3, x: -0.85, z: -0.5, yaw: face(-0.3, -0.85) }, { t: 5.6, x: -0.85, z: -0.5, yaw: clientBoard },
    { t: 10.3, x: -0.85, z: -0.5, yaw: clientBoard }, { t: 10.6, x: -0.85, z: -0.5, yaw: face(1, -0.1) },
    { t: 12.9, x: -0.85, z: -0.5, yaw: face(1, -0.1) }, { t: 13.1, x: -0.85, z: -0.5, yaw: face(0.3, 0.85) }, { t: 13.9, x: -0.55, z: 0.35, yaw: face(0.3, 0.85) }, { t: 14, x: -0.55, z: 0.35, yaw: face(1, 0) },
  ];
  return {
    root, loop: L, hero: 8.4, clip: { hx, hz }, fit: new THREE.Box3(new THREE.Vector3(-hx, -0.34, -hz), new THREE.Vector3(hx, 2.4, hz)),
    update(t) {
      const p = pathAt(keys, t);
      maker.group.position.set(p.x, 0, p.z); maker.group.rotation.y = p.yaw;
      maker.pose(scheduleAt([{ clip: 'Walk', from: 0, to: 2.6 }, { clip: 'Wave', from: 2.6, to: 4.2, once: true }, { clip: 'Walk', from: 4.2, to: 5.4 },
        { clip: 'Interact', from: 5.4, to: 9.0, speed: 0.7 }, { clip: 'Idle', from: 9.0, to: 10.3 }, { clip: 'Walk', from: 10.3, to: 11.2 },
        { clip: 'Interact', from: 11.2, to: 12.8, speed: 0.8 }, { clip: 'Walk', from: 12.8, to: L }], t));
      penHeld.visible = t > 5.2 && t < 10.2;
      const c = pathAt(ckeys, t);
      client.group.position.set(c.x, 0, c.z);
      // while the maker measures, the client watches
      client.group.rotation.y = t > 10.6 && t < 12.9 ? lerpAngle(c.yaw, face(p.x - c.x, p.z - c.z), win(t, 10.6, 11.0)) : c.yaw;
      client.pose(scheduleAt([{ clip: 'Idle', from: 0, to: 2.7 }, { clip: 'Wave', from: 2.7, to: 4.3, once: true }, { clip: 'Walk', from: 4.3, to: 5.4 },
        { clip: 'Idle', from: 5.4, to: 8.9 }, { clip: 'Interact', from: 8.9, to: 10.3, speed: 0.9 }, { clip: 'Idle', from: 10.3, to: 13.0 },
        { clip: 'Walk', from: 13.0, to: 13.9 }, { clip: 'Idle', from: 13.9, to: L }], t));
      // the board fills: sketch (maker), chart (maker), swatches and note (client); wiped at the seam
      const wipe = 1 - win(t, 13.3, 13.8);
      const grow = (m, a, b, ax = 'x') => { const k = win(t, a, b) * wipe; m.scale[ax] = Math.max(0.001, k); m.visible = k > 0.002; };
      sk.forEach((m, i) => grow(m, 5.7 + i * 0.3, 6.0 + i * 0.3, i % 2 ? 'y' : 'x'));
      grow(branch, 7.0, 7.4);
      blobs.forEach((m, i) => { const k = win(t, 7.3 + i * 0.15, 7.6 + i * 0.15) * wipe; m.scale.setScalar(Math.max(0.001, k)); m.visible = k > 0.002; });
      grow(axes[0], 7.7, 7.9); grow(axes[1], 7.7, 7.9, 'y');
      bars.forEach((b, i) => grow(b.m, 8.0 + i * 0.2, 8.4 + i * 0.2, 'y'));
      sw.forEach((m, i) => { const k = win(t, 9.3 + i * 0.25, 9.5 + i * 0.25) * wipe; m.scale.setScalar(Math.max(0.001, k)); m.visible = k > 0.002; });
      { const k = win(t, 9.9, 10.15) * wipe; note.scale.setScalar(Math.max(0.001, k)); note.visible = k > 0.002; }
      // the tape runs out along the front edge, then up the wall
      const run = win(t, 11.4, 12.0) * (1 - win(t, 12.5, 12.8)), up = win(t, 11.9, 12.4) * (1 - win(t, 12.5, 12.8));
      tape.position.set(A.x0 - 0.05, 0, A.z1 + 0.05);
      tape.visible = t > 11.2 && t < 12.9;
      blade.position.set(A.x0, 0, A.z1 + 0.05); blade.scale.x = Math.max(0.001, run * (A.x1 - A.x0)); blade.visible = run > 0.01;
      rise.scale.y = Math.max(0.001, up * 2.1); rise.visible = up > 0.01;
    },
  };
}

function sceneBuild(look, M) {
  const K = kit(look), root = new THREE.Group();
  const { hx, hz } = slab(K, root, 6.2, 4.2);
  K.box(root, 3.5, 0.04, 4.0, 0x7d7466, -1.3, 0.02, 0, 0.01); // workshop floor
  wall(K, root, { axis: 'x', at: -hz + 0.07, from: -hx, to: 0.45 });
  wall(K, root, { axis: 'z', at: -hx + 0.07, from: -hz, to: 1.2 });
  // pegboard with tools on the back wall
  K.box(root, 1.8, 0.9, 0.03, C.wallIn, -1.6, 1.65, -hz + 0.16, 0.01);
  [[-2.2, 0.35], [-1.9, 0.5], [-1.55, 0.3], [-1.2, 0.45]].forEach(([x, h], i) => {
    K.box(root, 0.04, h, 0.03, i % 2 ? C.metal : C.bark, x, 1.7, -hz + 0.2, 0.008);
    K.box(root, 0.12, 0.05, 0.03, C.frame, x, 1.7 + h / 2, -hz + 0.2, 0.008);
  });
  // shelf of pots
  K.box(root, 0.3, 0.04, 1.4, C.bark, -hx + 0.3, 1.3, -0.6, 0.01);
  for (let i = 0; i < 3; i++) plantPot(K, root, -hx + 0.3, -1.1 + i * 0.45, 0.55).position.y = 1.32;
  // workbench
  const bx = -1.35, bz = -1.15;
  K.box(root, 2.1, 0.08, 0.9, C.bark, bx, 0.88, bz, 0.02);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) K.box(root, 0.08, 0.86, 0.08, C.frame, bx + sx * 0.95, 0.43, bz + sz * 0.36, 0.01);
  K.box(root, 1.95, 0.04, 0.7, C.frame, bx, 0.2, bz, 0.01);
  K.box(root, 0.4, 0.18, 0.25, C.crate, bx - 0.6, 0.31, bz, 0.02); // stock under the bench
  K.box(root, 0.3, 0.14, 0.2, C.soil, bx + 0.5, 0.29, bz, 0.02);
  const tk = tank(K, root, { w: 1.2, h: 0.75, d: 0.55 }); tk.root.position.set(bx, 0.92, bz);
  // roller table that feeds the truck
  const RZ = 1.3;
  K.box(root, 1.3, 0.05, 0.6, C.metal, 0.75, 0.78, RZ, 0.01);
  for (let i = 0; i < 6; i++) K.cyl(root, 0.035, 0.035, 0.58, C.frame, 0.2 + i * 0.22, 0.82, RZ, 8).rotation.x = Math.PI / 2;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) K.box(root, 0.05, 0.76, 0.05, C.frame, 0.75 + sx * 0.6, 0.38, RZ + sz * 0.25, 0.008);
  // crate: a packed kit for an on-site build
  const crate = new THREE.Group(); root.add(crate);
  K.box(crate, 0.5, 0.4, 0.45, C.crate, 0, 0.2, 0, 0.02);
  for (const y of [0.08, 0.32]) K.box(crate, 0.52, 0.04, 0.47, 0xa47d4b, 0, y, 0, 0.01);
  K.box(crate, 0.2, 0.012, 0.01, C.accent, 0, 0.2, 0.231, 0, { outline: false });
  // truck: imported, scaled to 2.9 m, faces +z
  const truck = new THREE.Group(); truck.rotation.y = Math.PI; root.add(truck);
  const tm = M.truck.scene.clone(true); toonify(tm, look, { thin: 0.003 });
  truck.add(tm);
  tm.updateMatrixWorld(true);
  let tb = new THREE.Box3().setFromObject(tm), ts = tb.getSize(new THREE.Vector3());
  const longZ = ts.z >= ts.x;
  if (!longZ) tm.rotation.y = -Math.PI / 2;
  tm.updateMatrixWorld(true); tb = new THREE.Box3().setFromObject(tm); ts = tb.getSize(new THREE.Vector3());
  tm.scale.multiplyScalar(2.9 / ts.z); tm.updateMatrixWorld(true);
  tb = new THREE.Box3().setFromObject(tm); const tc = tb.getCenter(new THREE.Vector3());
  tm.position.x -= tc.x; tm.position.z -= tc.z; tm.position.y -= tb.min.y;
  const tsize = tb.getSize(new THREE.Vector3());
  const tshadow = new THREE.Mesh(new THREE.PlaneGeometry(tsize.x * 1.05, tsize.z * 1.02), new THREE.MeshBasicMaterial({ color: 0x2b2a22, transparent: true, opacity: 0.22, depthWrite: false }));
  tshadow.material.userData.outlineParameters = { visible: false }; tshadow.rotation.x = -Math.PI / 2; tshadow.position.y = 0.012; truck.add(tshadow);
  const bedY = tsize.y * 0.36, rearZ = tsize.z / 2;   // in truck space the rear is at -z (it faces +z before the yaw)
  // rear doors, authored over the van's closed back so the crate goes in through an opening
  const dW = tsize.x * 0.84, dH = tsize.y * 0.6, dY = tsize.y * 0.3;
  const doorM = K.mat(0xd9dcd6);
  const doors = [-1, 1].map(sx => {
    const hinge = new THREE.Group(); hinge.position.set(sx * dW / 2, dY, -rearZ - 0.03); truck.add(hinge);
    K.box(hinge, dW / 2, dH, 0.04, doorM, -sx * dW / 4, dH / 2, 0, 0.01);
    K.box(hinge, 0.03, dH * 0.3, 0.03, C.frame, -sx * (dW / 2 - 0.08), dH * 0.5, -0.03, 0.005);
    return { hinge, sx };
  });
  const hold = new THREE.Mesh(new THREE.PlaneGeometry(dW - 0.04, dH - 0.04), look_flat(K, 0x1a1d18));
  hold.position.set(0, dY + dH / 2, -rearZ - 0.005); hold.rotation.y = Math.PI; truck.add(hold);
  const maker = actor(M.maker, look); root.add(maker.group);
  const L = 12, lane = 2.05;
  return {
    root, loop: L, hero: 6.4, clip: { hx, hz }, fit: new THREE.Box3(new THREE.Vector3(-hx, -0.34, -hz), new THREE.Vector3(hx, 2.4, hz)),
    update(t) {
      // the piece grows on the bench; at the seam it is packed down for the next one
      const g = clamp(t / 7.2) * (1 - win(t, 11.2, 11.9));
      tk.grow(g); tk.sway(t);
      maker.group.position.set(bx + 0.1, 0, bz + 0.72); maker.group.rotation.y = Math.PI;
      maker.pose(scheduleAt([{ clip: 'Interact', from: 0, to: 7.4, speed: 0.75 }, { clip: 'Idle', from: 7.4, to: 8.0 }, { clip: 'Wave', from: 8.0, to: 9.8, once: true }, { clip: 'Interact', from: 9.8, to: L, speed: 0.75 }], t));
      maker.group.rotation.y = lerpAngle(Math.PI, face(1, 0.3), win(t, 7.5, 8.0) * (1 - win(t, 9.6, 10.0)));
      // truck rolls in from the open back, waits for the crate, leaves by the front edge
      const park = -0.55;
      const tz = t < 2.4 ? lerp(hz + 2.8, park, 1 - Math.pow(1 - t / 2.4, 2))
        : t < 7.4 ? park : park - Math.pow((t - 7.4) / 2.4, 2) * (hz + 3.2);
      truck.position.set(lane, 0, tz); truck.visible = tz > -hz - 3.0;
      const open = win(t, 3.9, 4.4) * (1 - win(t, 6.0, 6.5));
      for (const d of doors) d.hinge.rotation.y = d.sx * 1.9 * open;
      // crate: made on the table, rolls to its end, is lifted to the open back and slides in
      const rear = tz + rearZ, end = 1.35;
      if (t < 3.0) { crate.position.set(0.3, 0.83, RZ); crate.scale.setScalar(Math.max(0.001, win(t, 0, 0.7))); }
      else if (t < 4.4) { crate.position.set(lerp(0.3, end, smooth((t - 3.0) / 1.4)), 0.83, RZ); crate.scale.setScalar(1); }
      else if (t < 5.1) { const k = smooth((t - 4.4) / 0.7); crate.position.set(lerp(end, lane, k), lerp(0.83, bedY, k) + Math.sin(Math.PI * k) * 0.2, lerp(RZ, rear + 0.35, k)); }
      else { const k = smooth((t - 5.1) / 0.7); crate.position.set(lane, bedY, rear + 0.35 - k * 0.9); }
      crate.visible = t < 6.0;
    },
  };
}

function sceneCare(look, M) {
  const K = kit(look), root = new THREE.Group();
  const { hx, hz } = slab(K, root, 5.6, 4.0);
  room(K, root, hx, hz, { winA: [-1.9, -0.6] });
  sofa(K, root, -2.25, 0.5, Math.PI / 2);
  K.box(root, 1.7, 0.012, 1.3, C.rug, -0.9, 0.05, 0.6, 0.004);
  K.box(root, 0.7, 0.36, 0.5, C.bark, -1.0, 0.18, 0.6, 0.03); // coffee table
  // the finished piece, lush, on its cabinet
  const T = { x: 1.4, z: -1.4 };
  const tk = tank(K, root, { w: 1.7, h: 0.95, d: 0.7, cabinet: 0.6 }); tk.root.position.set(T.x, 0, T.z); tk.grow(1);
  // control panel on the cabinet: three status lights and a level meter
  const front = T.z + 0.35 + 0.035;
  const cp = new THREE.Group(); cp.position.set(T.x + 0.45, 0.36, front); cp.scale.setScalar(1.3); root.add(cp);
  K.box(cp, 0.42, 0.2, 0.02, 0x2b3128, 0, 0, 0.01, 0.01);
  const amber = K.mat(0xe0a23c, { outline: false }), ok = K.mat(C.accent, { outline: false });
  const leds = [-0.13, -0.05, 0.03].map(x => K.ball(cp, 0.022, amber, x, 0.04, 0.025));
  K.box(cp, 0.3, 0.04, 0.01, 0x14180f, 0.02, -0.05, 0.022, 0, { outline: false });
  const meter = K.box(cp, 0.28, 0.026, 0.012, C.accent, -0.12, -0.05, 0.026, 0, { outline: false }); meter.geometry.translate(0.14, 0, 0);
  // a year on the wall: four quarters, then the yearly visit
  const cal = new THREE.Group(); cal.position.set(-hx + 0.15, 1.55, -0.6); cal.rotation.y = Math.PI / 2; root.add(cal);
  K.box(cal, 0.9, 0.9, 0.03, C.paper, 0, 0, 0, 0.02);
  K.box(cal, 0.9, 0.14, 0.04, C.trim, 0, 0.38, 0.005, 0.01);
  const tiles = [];
  for (let i = 0; i < 4; i++) tiles.push(K.box(cal, 0.3, 0.26, 0.02, C.wallIn, (i % 2 ? 0.18 : -0.18), (i < 2 ? 0.08 : -0.24), 0.02, 0.01));
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.025, 8, 40), K.mat(C.accent, { outline: false }));
  ring.position.z = 0.04; cal.add(ring);
  const onM = K.mat(C.accent), offM = K.mat(C.wallIn);
  // toolbox, with a spot for the tester on its lid
  const tb = new THREE.Group(); tb.position.set(0.15, 0, -1.05); tb.rotation.y = 0.3; root.add(tb);
  K.box(tb, 0.5, 0.26, 0.26, C.trim, 0, 0.13, 0, 0.03);
  K.box(tb, 0.5, 0.04, 0.27, C.accent, 0, 0.24, 0, 0.01);
  K.box(tb, 0.24, 0.04, 0.04, C.frame, 0, 0.32, 0, 0.01);
  for (const s of [-1, 1]) K.box(tb, 0.03, 0.07, 0.03, C.frame, s * 0.11, 0.28, 0, 0.005);
  // the two tools: a pump mister and a handheld tester (each exists once: in the hand or put down)
  const mkMister = () => { const g = new THREE.Group(); K.cyl(g, 0.045, 0.05, 0.18, C.paper, 0, 0, 0, 10); K.cyl(g, 0.02, 0.02, 0.06, C.frame, 0, 0.12, 0, 6);
    K.box(g, 0.08, 0.025, 0.025, C.frame, 0.03, 0.15, 0, 0.005); const n = new THREE.Object3D(); n.position.set(0.08, 0.15, 0); g.add(n); g.userData.nozzle = n; return g; };
  const mkTester = () => { const g = new THREE.Group(); K.box(g, 0.1, 0.16, 0.03, 0x2b3128, 0, 0, 0, 0.012);
    const scr = K.box(g, 0.075, 0.07, 0.006, 0x14180f, 0, 0.03, 0.017, 0, { outline: false }); g.userData.screen = scr; K.cyl(g, 0.006, 0.006, 0.12, C.metal, 0, 0.13, 0, 6); return g; };
  const misterH = mkMister(), misterD = mkMister(); misterD.position.set(0.55, 0.09, -0.95); root.add(misterD);
  const testerH = mkTester(), testerD = mkTester(); testerD.position.set(0.2, 0.36, -1.05); testerD.rotation.set(-Math.PI / 2, 0, 0.3); root.add(testerD);
  // spray droplets
  const dropM = new THREE.MeshToonMaterial({ color: 0xbfe6ff, transparent: true, opacity: 0.8, depthWrite: false, gradientMap: look.ramp });
  dropM.userData.outlineParameters = { visible: false };
  const drops = Array.from({ length: 30 }, () => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.024, 6, 5), dropM.clone()); root.add(m); return m; });
  const client = actor(M.client, look); root.add(client.group);
  const maker = actor(M.maker, look); root.add(maker.group);
  const misterP = maker.hold(misterH, [0, 0.08, 0.02], [0, 0, 0]);
  const testerP = maker.hold(testerH, [0, 0.09, 0.03], [0.3, 0, 0]);
  const L = 12;
  const P1 = { x: 1.35, z: -0.5 }, TB = { x: 0.5, z: -0.55 }, CP = { x: 1.42, z: -0.5 };
  const keys = [{ t: 0, ...P1, yaw: Math.PI }, { t: 3.6, ...P1, yaw: Math.PI }, { t: 3.85, ...P1, yaw: face(-1, -0.1) },
    { t: 4.7, ...TB, yaw: face(-1, -0.1) }, { t: 4.9, ...TB, yaw: face(-0.5, -1) }, { t: 5.9, ...TB, yaw: face(-0.5, -1) },
    { t: 6.1, ...TB, yaw: face(1, 0.3) }, { t: 6.7, ...CP, yaw: face(1, 0.3) }, { t: 6.9, ...CP, yaw: face(0.45, -0.55) },
    { t: 10.3, ...CP, yaw: face(0.45, -0.55) }, { t: 10.5, ...CP, yaw: face(1, -0.2) }, { t: 11.3, ...P1, yaw: face(1, -0.2) }, { t: 11.6, ...P1, yaw: Math.PI }, { t: 12, ...P1, yaw: Math.PI }];
  const nz = new THREE.Vector3(), aim = new THREE.Vector3(T.x + 0.35, 0.85, T.z + 0.05), dir = new THREE.Vector3(), side = new THREE.Vector3();
  return {
    root, loop: L, hero: 8.6, clip: null, fit: new THREE.Box3(new THREE.Vector3(-hx, -0.34, -hz), new THREE.Vector3(hx, 2.4, hz)),
    update(t) {
      tk.sway(t);
      const p = pathAt(keys, t);
      maker.group.position.set(p.x, 0, p.z); maker.group.rotation.y = p.yaw;
      maker.pose(scheduleAt([{ clip: 'Interact', from: 0, to: 3.7, speed: 0.75 }, { clip: 'Walk', from: 3.7, to: 4.8 }, { clip: 'Interact', from: 4.8, to: 6.0, speed: 0.9 },
        { clip: 'Walk', from: 6.0, to: 6.8 }, { clip: 'Interact', from: 6.8, to: 10.3, speed: 0.55 }, { clip: 'Walk', from: 10.3, to: 11.4 }, { clip: 'Idle', from: 11.4, to: L }], t));
      // tools change hands at the toolbox
      const holdsMister = t < 5.3 || t > 11.7, holdsTester = !holdsMister;
      misterP.visible = holdsMister; misterD.visible = !holdsMister;
      testerP.visible = holdsTester; testerD.visible = !holdsTester;
      // spray: droplets leave the nozzle toward the planted glass in short pumps
      maker.group.updateMatrixWorld(true);
      misterH.userData.nozzle.getWorldPosition(nz);
      dir.subVectors(aim, nz).normalize(); side.set(-dir.z, 0, dir.x);
      const spraying = t > 0.3 && t < 3.4;
      drops.forEach((m, i) => {
        const a = ((t * 2.2 + i / drops.length) % 1 + 1) % 1, h = Math.sin(i * 12.9898) * 43758.5453 % 1;
        m.visible = spraying && Math.sin(t * 9) > -0.3;
        m.position.copy(nz).addScaledVector(dir, a * 0.7).addScaledVector(side, (h - 0.5) * a * 0.5);
        m.position.y += (Math.cos(i * 7.1) * 0.5) * a * 0.3 - a * a * 0.12;
        m.scale.setScalar(0.7 + a * 1.6); m.material.opacity = 0.9 * (1 - a * a);
      });
      // check-up: the tester reads the cabinet; lights go amber -> green, the meter fills, the screen turns green
      leds.forEach((m, i) => { m.material = t > 7.6 + i * 0.7 && t < 11.8 ? ok : amber; });
      meter.scale.x = Math.max(0.001, win(t, 7.2, 9.4) * (1 - win(t, 11.6, 11.9))); meter.visible = meter.scale.x > 0.002;
      testerH.userData.screen.material = t > 9.3 && t < 10.9 ? ok : K.mat(0x14180f, { outline: false });
      client.group.position.set(-1.0, 0, 1.45);
      client.group.rotation.y = face(T.x - -1.0, T.z - 1.45);
      client.pose(scheduleAt([{ clip: 'Idle', from: 0, to: 9.6 }, { clip: 'Wave', from: 9.6, to: 11.4, once: true }, { clip: 'Idle', from: 11.4, to: L }], t));
      // quarters fill one by one; at the end of the year a ring closes round them (annual maintenance)
      tiles.forEach((m, i) => { m.material = t > 0.6 + i * 2.6 ? onM : offM; });
      ring.scale.setScalar(Math.max(0.001, win(t, 10.9, 11.4))); ring.visible = t > 10.9;
    },
  };
}

const SCENES = { enquiry: sceneEnquiry, visit: sceneVisit, build: sceneBuild, care: sceneCare };

// ------------------------------------------------------------------------- stage per canvas
const CAM = { fov: 26, azimuth: 38, elevation: 27.5, fill: 0.96 };
function fitCamera(camera, box, aspect) {
  const az = THREE.MathUtils.degToRad(CAM.azimuth), el = THREE.MathUtils.degToRad(CAM.elevation);
  const dir = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
  const target = box.getCenter(new THREE.Vector3()); target.y = Math.min(target.y, 0.7);
  const fwd = dir.clone().negate(), right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0)).normalize();
  const up = new THREE.Vector3().crossVectors(right, fwd);
  const tanV = Math.tan(THREE.MathUtils.degToRad(CAM.fov / 2)), tanH = tanV * aspect;
  const pts = [];
  for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) pts.push(new THREE.Vector3(x, y, z));
  let lo = 2, hi = 200;
  for (let i = 0; i < 48; i++) {
    const d = (lo + hi) / 2, cam = target.clone().addScaledVector(dir, d);
    const ok = pts.every(p => {
      const v = p.clone().sub(cam), depth = v.dot(fwd);
      return depth > 0 && Math.abs(v.dot(right)) / (depth * tanH) <= CAM.fill && Math.abs(v.dot(up)) / (depth * tanV) <= CAM.fill;
    });
    if (ok) hi = d; else lo = d;
  }
  camera.aspect = aspect; camera.fov = CAM.fov;
  camera.position.copy(target).addScaledVector(dir, hi);
  camera.lookAt(target); camera.updateProjectionMatrix();
  return { target, distance: hi };
}

function lights(scene) {
  scene.add(new THREE.HemisphereLight(0xfff6e6, 0x6b6a5a, 1.55));
  const key = new THREE.DirectionalLight(0xfff2dc, 2.55);
  key.position.set(-3.5, 8, 5); key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -4.5, right: 4.5, top: 4.5, bottom: -4.5, near: 1, far: 25 });
  key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02;
  key.shadow.camera.updateProjectionMatrix();
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xcfdcff, 0.72); fill.position.set(5, 3, -2); scene.add(fill);
}

function mountStage(el, M) {
  const canvas = el.querySelector('canvas');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  const look = createStrokedToon(renderer, { dpr: (devicePixelRatio || 1) * 1.5, maxDpr: 3 });
  const scene = new THREE.Scene(); lights(scene);
  const S = SCENES[el.dataset.scene](look, M);
  scene.add(S.root);
  if (S.clip) {
    const { hx, hz } = S.clip, m = 0.01;
    renderer.clippingPlanes = [
      new THREE.Plane(new THREE.Vector3(-1, 0, 0), hx + m), new THREE.Plane(new THREE.Vector3(1, 0, 0), hx + m),
      new THREE.Plane(new THREE.Vector3(0, 0, -1), hz + m), new THREE.Plane(new THREE.Vector3(0, 0, 1), hz + m),
    ];
  }
  const camera = new THREE.PerspectiveCamera(CAM.fov, 1, 0.1, 400);
  let orbit = null, t = S.hero, dirty = true;
  const reset = el.querySelector('.reset');
  function resize() {
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return;
    renderer.setSize(r.width, r.height, false);
    const { target } = fitCamera(camera, S.fit, r.width / r.height);
    if (orbit) orbit.dispose();
    orbit = createDioramaOrbit(camera, canvas, { target, minPolarAngle: 0.2, maxPolarAngle: 1.42, onChange: () => { dirty = true; } });
    orbit.controls.addEventListener('start', () => { if (reset) reset.hidden = false; });
    canvas.addEventListener('keydown', e => { if (reset && e.key.startsWith('Arrow')) reset.hidden = false; });
    orbit.controls.enableZoom = false;   // page scroll stays page scroll
    canvas.style.touchAction = 'pan-y';  // horizontal drag orbits, vertical swipe scrolls the page
    if (reset) reset.hidden = true;
    dirty = true;
  }
  if (reset) reset.addEventListener('click', () => { orbit.reset(); reset.hidden = true; });
  new ResizeObserver(resize).observe(el);
  resize();
  return {
    el, S,
    draw(time) {
      if (time !== null) { t = ((time % S.loop) + S.loop) % S.loop; dirty = true; }
      if (!dirty) return;
      S.update(t); look.render(scene, camera); dirty = false;
    },
    freeze(v) { t = v; if (orbit) orbit.reset(); if (reset) reset.hidden = true; S.update(t); look.render(scene, camera); dirty = false; },
    get t() { return t; },
  };
}

// ------------------------------------------------------------------------- boot
// One stage, four scenes. Each plays through once, then cross-fades (CSS) into the next; the step list
// beside it shows which one is on and how far it has run. Time only moves while the stage is on screen.
export async function boot(section) {
  const els = [...section.querySelectorAll('.scene[data-scene]')];
  if (!els.length) return;
  const M = await loadModels();
  const stages = els.map(el => { const s = mountStage(el, M); el.classList.add('live'); return s; });
  const btns = [...section.querySelectorAll('.stages button')];
  const stageEl = section.querySelector('.p-stage') || els[0].parentElement;
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const q = new URLSearchParams(location.search);
  let active = 0, local = 0, frozen = q.has('t'), onScreen = false, hold = 0;
  new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; }, { threshold: 0.25 }).observe(stageEl);
  // dragging the scene pauses the sequence; it resumes a few seconds after letting go
  stageEl.addEventListener('pointerdown', () => { hold = Infinity; });
  addEventListener('pointerup', () => { if (hold === Infinity) hold = 4; });
  function show(i) {
    active = (i + stages.length) % stages.length; local = 0;
    els.forEach((e, k) => e.classList.toggle('on', k === active));
    btns.forEach((b, k) => {
      b.classList.toggle('on', k === active);
      if (k === active) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
      b.style.setProperty('--k', k < active ? 1 : 0);
    });
    stages[active].draw(still.matches ? stages[active].S.hero : 0);
  }
  btns.forEach((b, k) => b.addEventListener('click', () => { hold = 0; show(k); }));
  show(q.has('step') ? +q.get('step') - 1 : 0);
  if (frozen) { local = parseFloat(q.get('t')); stages[active].draw(local); }
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (onScreen && !frozen && !still.matches) {
      if (hold > 0) hold = Math.max(0, hold - (hold === Infinity ? 0 : dt));
      else {
        local += dt;
        const L = stages[active].S.loop;
        if (local >= L) show(active + 1);
      }
      stages[active].draw(local);
      if (btns[active]) btns[active].style.setProperty('--k', Math.min(1, local / stages[active].S.loop).toFixed(4));
    } else if (onScreen) stages[active].draw(frozen ? local : null);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  window.__process = { stages, show,
    get active() { return active; },
    freeze(v) { frozen = true; local = v; stages[active].freeze(v); },
    play() { frozen = false; last = performance.now(); } };
}
