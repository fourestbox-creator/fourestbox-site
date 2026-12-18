/**
 * Gears: a sealed glass case on a plinth, holding a train of three gears,
 * water, air and soil. The big water gear drives the air gear; a pinion on the
 * air gear's shaft drives the soil gear one level up. None turns unless the
 * others do. The train turns on its own; the pointer slows it so the teeth can
 * be followed, and the gear under it takes the bright stroke. The slider is
 * the speed, in radians a second.
 *
 * The pattern: dilate time. A spring on the rate, a hit test against each
 * gear's resting top plane (gears turn in place, so their footprints never move).
 */
const {
  Cam, circ, clamp, disposer, run, facing, fillet, fit, mk, open, pointer, poly, prism,
  proj, put, reducedMotion, register, rings, ringAt, solid, spring, stepS, unproj,
} = HL;

const M = 3.2, T = 3, HUB = 4, LV0 = 6, LV1 = LV0 + T, PB = 6, GLASS = 30, SLOW = 0.12;
const TAU = Math.PI * 2;

/** A gear's outline at phase 0: N rounded teeth on a pitch circle of M·N/2. */
function profile(N) {
  const R = (M * N) / 2, rt = R + M * 0.85, rr = R - M * 1.05, p = TAU / N, pts = [], radii = [];
  for (let k = 0; k < N; k++) {
    const a = k * p;
    for (const [r, d, f] of [[rr, -0.27, 1.1], [rt, -0.13, 0.8], [rt, 0.13, 0.8], [rr, 0.27, 1.1], [rr, 0.5, 3]]) {
      pts.push([r * Math.cos(a + d * p), r * Math.sin(a + d * p)]);
      radii.push(f);
    }
  }
  return fillet(pts, radii, 2);
}
const at = (cx, cy, R, ring) => ring.map((q) => ({ u: q.u * R + cx, v: q.v * R + cy, nu: q.nu, nv: q.nv }));

function mount({ stage, svg, read }, value) {
  const bag = disposer();
  // the train: [name, teeth, level]; positions follow from the pitch radii, so the teeth mesh
  const A = { name: "water", N: 22, z: LV0, cx: 0, cy: 0 };
  const B = { name: "air", N: 13, z: LV0 };
  const B2 = { name: "air", N: 8, z: LV1, pin: true };
  const Cg = { name: "soil", N: 17, z: LV1 };
  const R = (g) => (M * g.N) / 2;
  const b1 = (-28 * Math.PI) / 180, b2 = (-112 * Math.PI) / 180;
  B.cx = A.cx + (R(A) + R(B)) * Math.cos(b1); B.cy = A.cy + (R(A) + R(B)) * Math.sin(b1);
  B2.cx = B.cx; B2.cy = B.cy;
  Cg.cx = B.cx + (R(B2) + R(Cg)) * Math.cos(b2); Cg.cy = B.cy + (R(B2) + R(Cg)) * Math.sin(b2);
  const gears = [A, B, B2, Cg];
  // phase of a driven gear E at angle b from its driver D, so a tooth always meets a gap
  const follow = (D, E, b, phD) => b + Math.PI - (0.5 * TAU) / E.N + (D.N / E.N) * (b - phD);

  const xs = gears.map((g) => [g.cx - R(g) - 9, g.cx + R(g) + 9]).flat(), ys = gears.map((g) => [g.cy - R(g) - 9, g.cy + R(g) + 9]).flat();
  const X0 = Math.min(...xs), X1 = Math.max(...xs), Y0 = Math.min(...ys), Y1 = Math.max(...ys);
  const C = Cam(45, 0.5, 1.78);
  fit(C, [[X0, Y0, -PB], [X1, Y1, -PB], [X1, Y0, -PB], [X0, Y1, -PB], [X0, Y0, GLASS]], 200, 166);
  const P = proj(C), front = facing(C);

  const g = mk("g", {}, svg);
  const [pr, pi] = rings(X0, Y0, X1, Y1, 10, 2);
  put(solid(g), prism(P, front, pr, pi, -PB, 0));
  // a rim inset on the plinth's top, where the glass stands
  const [gr, gi] = rings(X0 + 3, Y0 + 3, X1 - 3, Y1 - 3, 8, 1.4);
  mk("path", { class: "nf lo", d: poly(ringAt(P, gr, 0)) }, g);
  // the case's far half goes behind the train: its outline and the back of its top rim
  const case_ = solid(g);
  case_.sil.setAttribute("class", "nf sil");
  put(case_, { sil: prism(P, front, gr, gi, 0, GLASS).sil, crease: open(ringAt(P, run(gr, (q) => !front(q)), GLASS)) });
  case_.cr.setAttribute("class", "nf lo");

  // build each gear's parts once; paint back to front by the centre's x + y
  for (const e of gears) {
    e.base = profile(e.N);
    e.holes = e.pin ? [] : Array.from({ length: e.N > 16 ? 5 : 4 }, (_, k) => ({ a: (k * TAU) / (e.N > 16 ? 5 : 4), r: R(e) * 0.52, s: R(e) * 0.17 }));
  }
  const order = [A, B, Cg].sort((a, b) => a.cx + a.cy - (b.cx + b.cy));
  for (const e of order) {
    const grp = mk("g", {}, g);
    // the shaft: a post from the plinth to the plate
    const post = at(e.cx, e.cy, 3.2, circ(1, 24)), postI = at(e.cx, e.cy, 2.4, circ(1, 24));
    put(solid(grp), prism(P, front, post, postI, 0, e.z));
    for (const f of e === B ? [B, B2] : [e]) {
      f.bot = mk("path", { class: "sil" }, grp);
      f.top = mk("path", { class: "sil" }, grp);
      f.hp = f.holes.map(() => mk("path", { class: "nf lo" }, grp));
    }
    const top = e === B ? B2 : e, hz = top.z + T;
    put(solid(grp), prism(P, front, at(e.cx, e.cy, HUB, circ(1, 32)), at(e.cx, e.cy, HUB - 1.2, circ(1, 32)), hz, hz + 3));
    mk("path", { class: "nf lo", d: poly(ringAt(P, at(e.cx, e.cy, 1.4, circ(1, 16)), hz + 3)) }, grp);
  }
  // its near half in front of the train: only the foot, so the gears read through the glass
  mk("path", { class: "nf sil", d: open(ringAt(P, run(gr, front), 0)) }, g);

  const rate = spring(value), circle = circ(1, 14);
  let phA = 0.3, over = null, pick = null, lit = null;

  function draw() {
    const ph = new Map([[A, phA]]);
    ph.set(B, follow(A, B, b1, phA));
    ph.set(B2, ph.get(B));
    ph.set(Cg, follow(B2, Cg, b2, ph.get(B2)));
    for (const e of gears) {
      const a = ph.get(e), c = Math.cos(a), s = Math.sin(a);
      const pts = (z) => e.base.map(([x, y]) => P(e.cx + x * c - y * s, e.cy + x * s + y * c, z));
      e.bot.setAttribute("d", poly(pts(e.z)));
      e.top.setAttribute("d", poly(pts(e.z + T)));
      e.holes.forEach((h, k) => {
        const hx = e.cx + h.r * Math.cos(h.a + a), hy = e.cy + h.r * Math.sin(h.a + a);
        e.hp[k].setAttribute("d", poly(ringAt(P, at(hx, hy, h.s, circle), e.z + T)));
      });
    }
    // one bright gear: the one under the pointer, or the water gear at rest
    const want = pick || A;
    if (want !== lit) {
      lit = want;
      for (const e of gears) e.top.classList.toggle("hi", e.name === want.name);
    }
  }

  const L = register(stage, (dt) => {
    stepS(rate, dt);
    if (!reducedMotion()) phA = (phA + rate.x * dt) % TAU;
    draw();
    return !reducedMotion();
  });
  bag.add(L.unregister);

  // the hit test: each gear's resting top plane, nearest centre within its tips
  function hit(p) {
    let best = null, bd = Infinity;
    for (const e of [A, B2, Cg]) {
      const host = e === B2 ? B : e, w = unproj(C, p[0], p[1], e.z + T);
      const d = Math.hypot(w[0] - e.cx, w[1] - e.cy) / (R(host) + M);
      if (d < 1 && d < bd) { bd = d; best = e === B2 ? B : e; }
    }
    return best;
  }
  bag.add(pointer(stage, {
    move: (p) => {
      over = p; pick = hit(p);
      rate.t = value * SLOW;
      read.textContent = pick ? pick.name : "rest";
      L.wake();
    },
    leave: () => { over = null; pick = null; rate.t = value; read.textContent = "rest"; L.wake(); },
  }));
  bag.add(() => svg.replaceChildren());

  return {
    set: (v) => { value = v; rate.t = over ? v * SLOW : v; L.wake(); },
    destroy: bag.dispose,
  };
}

hairline({
  name: "gears",
  means: "Three gears in a sealed case, water, air and soil, turn as one train: none moves unless the others do.",
  rules: [1, 4, 5, 7, 9],
  range: [0.12, 0.3, 0.55],
  mount,
});
