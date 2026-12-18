/**
 * t01-waterline: one glass case, land banked up on the left, water on the right.
 * The words terrarium, paludarium, riparium and aquarium are the same case at
 * different waterlines. The level rises and falls on its own; the pointer's
 * place across the case sets it instead, and the read-out names what that
 * level is. The slider is the pace of the loop, in radians a second.
 *
 * The pattern: scrub. A spring on the level, a hit test on the case's rest
 * footprint (the case never moves, only the water in it).
 */
const {
  Cam, circ, clamp, disposer, run, facing, fit, mk, open, pointer, poly, prism,
  proj, put, reducedMotion, register, rings, ringAt, solid, spring, stepS,
} = HL;

const PB = 6, GLASS = 34, H = 14, HMAX = 26, X1 = 60, Y1 = 36;
const NAMES = ["terrarium", "paludarium", "riparium", "aquarium"];
const nameAt = (h) => NAMES[h < 1.5 ? 0 : h < H * 0.7 ? 1 : h < H * 1.15 ? 2 : 3];

function mount({ stage, svg, read }, value) {
  const bag = disposer();
  const C = Cam(45, 0.5, 3.4);
  fit(C, [[0, 0, -PB], [X1, Y1, -PB], [X1, 0, -PB], [0, Y1, -PB], [0, 0, GLASS]], 200, 168);
  const P = proj(C), front = facing(C);
  const g = mk("g", {}, svg);
  const [pr, pi] = rings(0, 0, X1, Y1, 8, 2);
  put(solid(g), prism(P, front, pr, pi, -PB, 0));
  const [gr, gi] = rings(3, 3, X1 - 3, Y1 - 3, 6, 1.4);
  mk("path", { class: "nf lo", d: poly(ringAt(P, gr, 0)) }, g);
  const back = solid(g);
  back.sil.setAttribute("class", "nf sil");
  put(back, { sil: prism(P, front, gr, gi, 0, GLASS).sil, crease: open(ringAt(P, run(gr, (q) => !front(q)), GLASS)) });
  back.cr.setAttribute("class", "nf lo");

  // water first, no fill, so the land in front of it can cover its far lines
  const [sr, si] = rings(30, 3, X1 - 3, Y1 - 3, 3, 1.2), [fr, fi] = rings(3, 3, X1 - 3, Y1 - 3, 3, 1.2);
  const wS = solid(g), wF = solid(g);
  for (const w of [wS, wF]) { w.sil.setAttribute("class", "nf lo"); w.cr.setAttribute("class", "nf lo"); }

  // land: a bank, a hill on it, three plants
  const [lr, li] = rings(3, 3, 30, Y1 - 3, 5, 1.2), [hr, hi_] = rings(6, 6, 19, 20, 5, 1.2);
  put(solid(g), prism(P, front, lr, li, 0, H));
  put(solid(g), prism(P, front, hr, hi_, H, H + 7));
  for (const [x, y, z, h] of [[24, 28, H, 11], [10, 28, H, 8], [25, 11, H, 9], [12, 13, H + 7, 6]]) {
    const at = (R) => circ(1, 16).map((q) => ({ u: q.u * R + x, v: q.v * R + y, nu: q.nu, nv: q.nv }));
    put(solid(g), prism(P, front, at(1.1), at(0.7), z, z + h));
    put(solid(g), prism(P, front, at(4), at(3), z + h, z + h + 1.4));
  }
  const top = mk("path", { class: "nf hi" }, g);
  mk("path", { class: "nf sil", d: open(ringAt(P, run(gr, front), 0)) }, g);

  const lvl = spring(7), TAU = Math.PI * 2, wave = (p) => (HMAX / 2) * (1 + Math.sin(p));
  let ph = -0.6, over = false, seen = "";
  const x0 = P(0, Y1, 0)[0], x1 = P(X1, 0, 0)[0];

  function draw() {
    const h = clamp(lvl.x, 0.4, HMAX), full = h >= H, wet = h > 1.5;
    put(wS, wet && !full ? prism(P, front, sr, si, 0, h) : { sil: "", crease: "" });
    put(wF, wet && full ? prism(P, front, fr, fi, 0, h) : { sil: "", crease: "" });
    top.setAttribute("d", wet ? poly(ringAt(P, full ? fr : sr, h)) : "");
  }
  const L = register(stage, (dt) => {
    if (!over && !reducedMotion()) { ph = (ph + value * dt) % TAU; lvl.t = wave(ph); }
    const moving = stepS(lvl, dt);
    draw();
    return !reducedMotion() || moving;
  });
  bag.add(L.unregister);
  bag.add(pointer(stage, {
    move: (p) => { over = true; lvl.t = clamp(((p[0] - x0) / (x1 - x0)) * HMAX, 0, HMAX); read.textContent = nameAt(lvl.t); L.wake(); },
    leave: () => { over = false; lvl.t = wave(ph); read.textContent = "rest"; L.wake(); },
  }));
  bag.add(() => svg.replaceChildren());
  return { set: (v) => { value = v; L.wake(); }, destroy: bag.dispose };
}

hairline({
  name: "t01-waterline",
  means: "One glass case with land and water: the waterline alone separates a terrarium, a paludarium, a riparium and an aquarium.",
  rules: [1, 4, 5, 7, 8],
  range: [0.12, 0.3, 0.55],
  mount,
});
