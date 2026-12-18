/**
 * Balance: a beam on a post. One pan carries the load a pond is given, fish,
 * food, fallen leaves, stacked up; the other carries what it can take out,
 * a filter. The beam rocks on its own; the pointer slows it, and the pan
 * under it takes the bright stroke. A pond runs green when the load side sinks.
 *
 * The pattern: dilate time, with a pick. The hit test reads each pan at the
 * beam's resting tilt, never the pose on screen.
 */
const {
  Cam, circ, clamp, disposer, facing, fit, mk, pointer, poly, prism, proj, put, reducedMotion,
  register, rings, seg, solid, spring, stepS, unproj, hull,
} = HL;

const PZ = 50, HALF = 40, HANG = 34, PAN = 13, W = 52, A0 = 0.1, SW = 0.11, SLOW = 0.14, TAU = Math.PI * 2;
const CUBES = [[0, 0, 8, 7], [-1, 2, 6, 6], [2, -1, 5, 5]]; // dx, dy, half, height

function mount({ stage, svg, read }, value) {
  const bag = disposer();
  const C = Cam(45, 0.5, 2.15);
  fit(C, [[-W, -W, -6], [W, W, -6], [-HALF, 0, PZ + 14], [HALF, 0, PZ + 14], [0, 0, 6]], 200, 168);
  const P = proj(C), front = facing(C), g = mk("g", {}, svg);
  const disc = (cx, cy, R) => circ(1, 28).map((q) => ({ u: q.u * R + cx, v: q.v * R + cy, nu: q.nu, nv: q.nv }));

  put(solid(g), prism(P, front, ...rings(-W, -W, W, W, 8, 2), -6, 0));
  put(solid(g), prism(P, front, disc(0, 0, 4), disc(0, 0, 3), 0, PZ - 4));
  // the beam's end height at tilt a; the pans hang from it
  const endZ = (a, s) => PZ + s * HALF * Math.sin(a);

  const makePan = (s) => {
    const pan = { s, hang: mk("path", { class: "nf sil" }, g), plate: solid(g), parts: [] };
    return pan;
  };
  const L = makePan(-1);
  L.parts = CUBES.map(() => solid(g));
  const beam = mk("path", { class: "sil" }, g);
  const R = makePan(1);
  R.parts = [solid(g), solid(g), solid(g)];
  const pans = [L, R];

  const drawPan = (p, a) => {
    const cx = p.s * HALF, zb = endZ(a, p.s) - HANG, zt = zb + 3;
    p.hang.setAttribute("d", seg(P(cx, 0, endZ(a, p.s)), P(cx, -PAN + 1, zt)) + seg(P(cx, 0, endZ(a, p.s)), P(cx, PAN - 1, zt)));
    put(p.plate, prism(P, front, ...rings(cx - PAN, -PAN, cx + PAN, PAN, 4, 1.4), zb, zt));
    if (p === L) {
      let z = zt;
      CUBES.forEach(([dx, dy, h, t], i) => {
        put(p.parts[i], prism(P, front, ...rings(cx + dx - h, dy - h, cx + dx + h, dy + h, 2, 0.8), z, z + t));
        z += t;
      });
    } else { // the filter, a drum, a smaller drum, and a plant stem's ball
      put(p.parts[0], prism(P, front, disc(cx, 0, 9), disc(cx, 0, 7.6), zt, zt + 14));
      put(p.parts[1], prism(P, front, disc(cx, 0, 6), disc(cx, 0, 4.8), zt + 14, zt + 20));
      put(p.parts[2], prism(P, front, disc(cx, 0, 2.5), disc(cx, 0, 1.5), zt + 20, zt + 24));
    }
  };

  const rate = spring(value);
  let ph = 0.4, pick = -1, lit = -2, over = false;

  function draw() {
    const a = A0 + SW * Math.sin(ph);
    const q = [-HALF, HALF].flatMap((x) => [-2, 2].flatMap((y) => [-1.8, 1.8].map((d) => P(x, y, endZ(a, Math.sign(x)) + d))));
    beam.setAttribute("d", poly(hull(q)));
    pans.forEach((p) => drawPan(p, a));
    const want = pick >= 0 ? pick : 0;
    if (want !== lit) {
      lit = want;
      pans.forEach((p, i) => { p.plate.sil.classList.toggle("hi", i === want); p.parts.forEach((s) => s.sil.classList.toggle("hi", i === want)); });
    }
  }

  const loop = register(stage, (dt) => {
    stepS(rate, dt);
    if (!reducedMotion()) ph = (ph + rate.x * dt) % TAU;
    draw();
    return !reducedMotion();
  });
  bag.add(loop.unregister);

  // each pan's top at the resting tilt
  function hit(p) {
    for (let i = 0; i < 2; i++) {
      const s = pans[i].s, [x, y] = unproj(C, p[0], p[1], endZ(A0, s) - HANG + 3);
      if (Math.abs(x - s * HALF) < PAN + 2 && Math.abs(y) < PAN + 2) return i;
    }
    return -1;
  }
  const set = (i) => {
    pick = i;
    rate.t = over ? value * SLOW : value;
    read.textContent = i === 0 ? "load" : i === 1 ? "clears" : "rest";
    loop.wake();
  };
  bag.add(pointer(stage, {
    move: (p) => { over = true; set(hit(p)); },
    leave: () => { over = false; set(-1); },
  }));
  bag.add(() => svg.replaceChildren());

  return {
    set: (v) => { value = v; rate.t = over ? v * SLOW : v; loop.wake(); },
    destroy: bag.dispose,
  };
}

hairline({
  name: "t14-balance",
  means: "A pond holds only what it can clear. Fish, food and leaves weigh on one pan, the filter on the other.",
  rules: [1, 4, 5, 7, 9],
  range: [0.9, 1.6, 2.4],
  mount,
});
