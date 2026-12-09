// "What we believe": the process as a stainless-steel dial, drawn live with three.js.
// Everything on the dial is real geometry and turns together: the face, the cut ticks, 360 knurl teeth and the
// engraved stages. The bezel round it does not turn; it carries the title.
// The dial lies in the XY plane facing the camera (+Z); its centre sits just past the right edge of the frame.
// boot(container) returns { turn(n) }: turn(n) clicks the dial to stage n (counting forever, a quarter-turn each).
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const BUTTER = '#efd9a6';
const STAGES = [['01', 'Create', '6 – 10 weeks'], ['02', 'Grow in', '4 – 8 weeks'], ['03', 'Hand over', 'one day'], ['04', 'Care', 'for years']];
const TITLE = 'HOW IT COMES TO LIFE';
const CLICK_MS = 750;
// the frame, in dial radii: 1.44 tall, right edge 0.19 short of the centre (as the Blender render was cropped)
const SPAN_Y = 1.44, RIGHT_X = -0.19;

export async function boot(box) {
  await Promise.all(['400 100px Lufga', '500 100px Lufga'].map(f => document.fonts.load(f)));

  const canvas = document.createElement('canvas');
  box.prepend(canvas);
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });  // it draws only when turning, so keeping the frame costs nothing
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = THREE.AgXToneMapping; renderer.toneMappingExposure = 1.05;
  const scene = new THREE.Scene();
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, .1, 20); cam.position.z = 10;

  scene.environment = studio(renderer);
  scene.environmentIntensity = .7;
  // direct lights: three.js only approximates anisotropy for environment light, so the spun face gets its fan of
  // highlights from these, the way a watch is lit: a key from the upper left, a second from the right
  const key = new THREE.DirectionalLight(0xffffff, 4.2); key.position.set(-1.2, 1.1, 1.4); scene.add(key);
  const rimL = new THREE.DirectionalLight(0xfff4e6, 3); rimL.position.set(1.6, -.5, 1.1); scene.add(rimL);

  // ---------------------------------------------------------------- materials
  const steel = (o = {}) => new THREE.MeshPhysicalMaterial({ color: 0x9a9b97, metalness: 1, roughness: .26, envMapIntensity: 1, ...o });
  const faceM = steel({ color: 0x585956, roughness: .42, envMapIntensity: .45 });   // the spun highlights come from the sheen below
  const toothM = steel({ color: 0x8c8d89, roughness: .2 });
  const darkM = new THREE.MeshStandardMaterial({ color: 0x0b0b0a, metalness: .6, roughness: .55 });
  const polishM = steel({ color: 0xb4b5b0, roughness: .08, side: THREE.DoubleSide });
  const bezelM = steel({ color: 0x80817d, roughness: .36, side: THREE.DoubleSide });

  // ---------------------------------------------------------------- the turning part
  const dial = new THREE.Group(); scene.add(dial);
  const face = new THREE.Mesh(new THREE.CircleGeometry(.885, 256), faceM); dial.add(face);

  // knurled grip: a dark seat with 360 ridged teeth on it, one per degree
  dial.add(at(new THREE.Mesh(new THREE.RingGeometry(.885, .968, 256), darkM), .004));
  const toothG = new THREE.BoxGeometry(.0066, .0066, .078).rotateZ(Math.PI / 4).rotateX(Math.PI / 2); // a ridge, long along y
  const teeth = new THREE.InstancedMesh(toothG, toothM, 360);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  for (let i = 0; i < 360; i++) {
    const a = i * Math.PI / 180;
    q.setFromAxisAngle(new THREE.Vector3(0, 0, 1), a - Math.PI / 2);
    v.set(Math.cos(a) * .9265, Math.sin(a) * .9265, .012);
    teeth.setMatrixAt(i, m4.compose(v, q, one));
  }
  dial.add(teeth);

  // polished chamfered rim (a lathe profile, turned to face the camera)
  const rim = new THREE.Mesh(lathe([[.968, .016], [.982, .016], [1, -.004], [1, -.12]]), polishM); dial.add(rim);

  // ticks cut into the face: fine every 3°, long at each stage
  const tickG = new THREE.PlaneGeometry(1, 1);
  const ticks = new THREE.InstancedMesh(tickG, darkM, 120);
  for (let i = 0; i < 120; i++) {
    const a = i * 3 * Math.PI / 180, major = i % 30 === 0, len = major ? .06 : .03, w = major ? .0055 : .0028;
    const r = .845 - len / 2;
    q.setFromAxisAngle(new THREE.Vector3(0, 0, 1), a);
    ticks.setMatrixAt(i, m4.compose(v.set(Math.cos(a) * r, Math.sin(a) * r, .0006), q, new THREE.Vector3(len, w, 1)));
  }
  dial.add(ticks);

  // the stages: plain Lufga on the steel. The one at the pointer is butter with a single soft shadow, falling down
  // and to the right as the key light comes from the upper left; the others are a quiet darker tone. Each label
  // is two layers (quiet, lit) that cross-fade as a stage arrives at the pointer.
  const LABEL_R = .755, W = .5, H = .3;                   // inside the tick ring, ending well short of the frame edge
  const fills = STAGES.map(([n, name, when], i) => {
    const slot = new THREE.Group(); slot.rotation.z = i * Math.PI / 2; dial.add(slot); // stages laid anticlockwise, so the dial turns clockwise to reach the next
    const plane = new THREE.PlaneGeometry(W, H);
    const quiet = new THREE.MeshBasicMaterial({ map: label(n, name, when, false), transparent: true, depthWrite: false });
    const lit = new THREE.MeshBasicMaterial({ map: label(n, name, when, true), transparent: true, depthWrite: false, toneMapped: false });
    for (const [m, z] of [[quiet, .001], [lit, .0015]]) { const mesh = at(new THREE.Mesh(plane, m), z, -LABEL_R + W / 2); mesh.renderOrder = 3; slot.add(mesh); }
    const fill = { set opacity(v) { lit.opacity = v; quiet.opacity = 1 - v; } };
    fill.opacity = i === 0 ? 1 : 0;
    return fill;
  });

  // ---------------------------------------------------------------- the light on the spun face: fixed, not turning
  // On a turned dial the bright and dark fans belong to the light, not the metal: they stay put while it rotates.
  // So they live on a still layer just above the face and below the ticks and engravings, which turn through them.
  const sheen = new THREE.Mesh(new THREE.CircleGeometry(.885, 256),
    new THREE.MeshBasicMaterial({ map: spunSheen(1024), transparent: true, depthWrite: false, toneMapped: false }));
  sheen.position.z = .0003; sheen.renderOrder = 1; scene.add(sheen);
  for (const o of [ticks, teeth]) o.renderOrder = 2;
  dial.traverse(o => { if (o.material?.map && o !== face) o.renderOrder = 3; });

  // ---------------------------------------------------------------- the fixed bezel, with the title
  scene.add(new THREE.Mesh(lathe([[1.006, -.12], [1.006, .006], [1.016, .016], [1.068, .016], [1.078, .006], [1.078, -.12]]), bezelM));
  scene.add(at(new THREE.Mesh(new THREE.RingGeometry(1.012, 1.072, 512), new THREE.MeshBasicMaterial({ map: bezelTitle(), transparent: true, depthWrite: false, toneMapped: false })), .0165));

  // ---------------------------------------------------------------- frame, render on demand
  const fit = () => {
    const w = box.clientWidth, h = box.clientHeight; if (!w || !h) return;
    renderer.setSize(w, h, false);
    const spanX = SPAN_Y * w / h;
    Object.assign(cam, { left: RIGHT_X - spanX, right: RIGHT_X, top: SPAN_Y / 2, bottom: -SPAN_Y / 2 }); cam.updateProjectionMatrix();
    draw();
  };
  const draw = () => renderer.render(scene, cam);
  new ResizeObserver(fit).observe(box); fit();

  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let from = 0, to = 0, t0 = 0, raf = 0;
  const easeBack = (t, s = 1.9) => (t -= 1, t * t * ((s + 1) * t + s) + 1);   // settles past the mark and back
  const frame = now => {
    const t = Math.min(1, (now - t0) / CLICK_MS);
    dial.rotation.z = -(from + (to - from) * easeBack(t)) * Math.PI / 2; // negative: clockwise
    const arrive = ((to % 4) + 4) % 4, leave = ((from % 4) + 4) % 4;
    fills.forEach((g, i) => { g.opacity = i === arrive ? clamp((t - .35) / .45) : i === leave ? 1 - clamp(t / .4) : 0; });
    draw();
    raf = t < 1 ? requestAnimationFrame(frame) : 0;
  };
  return {
    turn(n) {
      from = to; to = n; cancelAnimationFrame(raf);
      if (still) { dial.rotation.z = -to * Math.PI / 2; fills.forEach((g, i) => g.opacity = i === to % 4 ? 1 : 0); return draw(); }
      t0 = performance.now(); raf = requestAnimationFrame(frame);
    },
  };
}

// ------------------------------------------------------------------ helpers
const clamp = x => Math.max(0, Math.min(1, x));
function at(mesh, z, x = 0) { mesh.position.set(x, 0, z); return mesh; }

// a surface of revolution round Z from [radius, height] points
function lathe(pts) {
  return new THREE.LatheGeometry(pts.map(([r, h]) => new THREE.Vector2(r, h)), 256).rotateX(Math.PI / 2);
}

// the studio the steel reflects: three.js's soft-boxed room, with one strong strip added above-left so the
// spun face has a clear fan of light, as a photographer would light a watch
function studio(renderer) {
  const room = new RoomEnvironment();
  const strip = new THREE.Mesh(new THREE.PlaneGeometry(.8, 9), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 1, 1).multiplyScalar(14) }));
  strip.position.set(-3, 4, 7); strip.lookAt(0, 0, 0); room.add(strip);
  const pm = new THREE.PMREMGenerator(renderer);
  const env = pm.fromScene(room, .03).texture; pm.dispose(); return env;
}

// the fans of light on spun steel: bright and dark wedges round the centre, strongest towards the rim, painted
// once into a still texture
function spunSheen(n) {
  const c = document.createElement('canvas'); c.width = c.height = n;
  const g = c.getContext('2d'), m = n / 2;
  const fan = g.createConicGradient(Math.PI * 1.08, m, m);
  [[0, 'rgba(0,0,0,.42)'], [.08, 'rgba(255,255,255,.34)'], [.13, 'rgba(255,255,255,.12)'], [.2, 'rgba(0,0,0,.3)'],
   [.3, 'rgba(0,0,0,.5)'], [.41, 'rgba(255,255,255,.26)'], [.5, 'rgba(0,0,0,.28)'], [.68, 'rgba(0,0,0,.48)'],
   [.84, 'rgba(255,255,255,.1)'], [1, 'rgba(0,0,0,.42)']].forEach(([o, col]) => fan.addColorStop(o, col));
  g.fillStyle = fan; g.fillRect(0, 0, n, n);
  // the fans fade towards the centre, where the grooves are too tight to throw light
  g.globalCompositeOperation = 'destination-in';
  const fade = g.createRadialGradient(m, m, 0, m, m, m);
  fade.addColorStop(0, 'rgba(0,0,0,.25)'); fade.addColorStop(.55, 'rgba(0,0,0,.85)'); fade.addColorStop(1, 'rgba(0,0,0,1)');
  g.fillStyle = fade; g.fillRect(0, 0, n, n);
  // and the middle of the face sits a little in shadow, under the hand that would hold it
  g.globalCompositeOperation = 'source-over';
  const dim = g.createRadialGradient(m, m, 0, m, m, m * .75);
  dim.addColorStop(0, 'rgba(0,0,0,.38)'); dim.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = dim; g.fillRect(0, 0, n, n);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// a stage label as plain type. `lit`: butter, with one soft shadow down and to the right (the light is upper left);
// otherwise a quiet tone a little darker than the steel, no shadow.
function label(n, name, when, lit) {
  const CW = 1280, CH = 768, c = document.createElement('canvas'); c.width = CW; c.height = CH;
  const g = c.getContext('2d');
  const lines = [['500 72px Lufga', n, 250], ['400 250px Lufga', name, 500], ['400 76px Lufga', when, 630]];
  for (const [font, txt, y] of lines) {
    g.font = font;
    const k = Math.min(1, (CW - 40) / g.measureText(txt).width);           // a long name shrinks to fit
    g.save(); g.translate(4, y); g.scale(k, k);
    if (lit) {
      g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = 14; g.shadowOffsetX = 5; g.shadowOffsetY = 7;
      g.fillStyle = BUTTER;
    } else g.fillStyle = 'rgba(24,24,22,.62)';
    g.fillText(txt, 0, 0); g.restore();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

// the bezel title: spaced capitals round the left arc, rising towards the pointer at nine o'clock
function bezelTitle() {
  const N = 2048, c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d'), mid = N / 2, rTex = 1.042 / 1.072 * mid;           // ring UVs span the outer radius
  g.translate(mid, mid); g.font = '500 22px Lufga'; g.fillStyle = BUTTER; g.textBaseline = 'middle';
  const track = 9, widths = [...TITLE].map(ch => g.measureText(ch).width + track);
  const span = widths.reduce((a, b) => a + b, 0) / rTex;
  // canvas y runs down: 9 o'clock is angle π, and the lower-left arc is just below it (angles a little under π).
  // Letters advance with the angle, so the title rises towards the pointer; tops face outwards.
  let a = Math.PI - .06 - span;
  for (const [i, ch] of [...TITLE].entries()) {
    const w = widths[i];
    g.save(); g.rotate(a + w / 2 / rTex); g.translate(rTex, 0); g.rotate(Math.PI / 2); g.fillText(ch, -w / 2 + track / 2, 0); g.restore();
    a += w / rTex;
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
