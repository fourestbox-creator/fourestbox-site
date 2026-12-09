/**
 * Forest: a glass box on a bed of soil, holding a floor of moss cushions. The
 * pointer is projected onto the moss floor, and each cushion grows toward it
 * on its own spring, falling off with distance. At rest the floor is a hill at
 * the back and a low hummock at the front, with a hollow between. Cushions
 * above half height take the bright stroke. The slider is the reach, in cells.
 */
const {
  Cam, clamp, facing, fit, prism, proj, rings, unproj, spring, stepS,
  mk, pointer, put, register, disposer, solid, ringAt, poly,
} = HL;

const N = 7, CELL = 15, FOOT = 13, HMAX = 46, EXT = N * CELL, SOIL = 9, GLASS = 56, M = 4;

/** The share of full height at u reaches from the pointer: 1 → .31 at 42% → .1 beyond. */
const falloff = (u) =>
  u <= 0 ? 1 : u <= 0.42 ? 1 - (u / 0.42) * 0.69 : u <= 1 ? 0.31 - ((u - 0.42) / 0.58) * 0.21 : 0.1;

function mount({ stage, svg, read }, value) {
  const bag = disposer();
  const C = Cam(45, 0.5, 1.62);
  fit(C, [[-M, -M, -SOIL], [EXT + M, EXT + M, -SOIL], [EXT + M, -M, -SOIL], [-M, EXT + M, -SOIL], [-M, -M, GLASS]], 200, 166);
  const P = proj(C), front = facing(C);
  let R = value * CELL, over = null;

  const g = mk("g", {}, svg), cols = [];
  // the soil bed, a solid under everything
  const [sr, si] = rings(-M, -M, EXT + M, EXT + M, 8, 2);
  put(solid(g), prism(P, front, sr, si, -SOIL, 0));
  // moss cushions, diagonal by diagonal from the back corner
  for (let s = 0; s <= 2 * (N - 1); s++) for (let i = 0; i < N; i++) {
    const j = s - i;
    if (j < 0 || j >= N) continue;
    const u = i / (N - 1), v = j / (N - 1);
    const h0 = 3 + 26 * Math.exp(-((u - 0.18) ** 2 + (v - 0.3) ** 2) / 0.09) + 11 * Math.exp(-((u - 0.82) ** 2 + (v - 0.78) ** 2) / 0.04);
    const x0 = i * CELL + (CELL - FOOT) / 2, y0 = j * CELL + (CELL - FOOT) / 2;
    const [ring, inner] = rings(x0, y0, x0 + FOOT, y0 + FOOT, FOOT / 2, 1.2);
    cols.push({ i, j, h0, ring, inner, sp: spring(h0, { eps: 0.04 }), el: solid(g), drawn: NaN });
  }
  // the glass: no fill, so the moss shows through; its top rim drawn whole, dim
  const [gr, gi] = rings(-M, -M, EXT + M, EXT + M, 8, 1.4);
  const glass = solid(g);
  glass.sil.setAttribute("class", "nf sil");
  put(glass, prism(P, front, gr, gi, -SOIL, GLASS));
  mk("path", { class: "nf lo", d: poly(ringAt(P, gr, GLASS)) }, g);

  function drawCol(c) {
    const h = Math.max(0.6, c.sp.x);
    if (h === c.drawn) return;
    c.drawn = h;
    put(c.el, prism(P, front, c.ring, c.inner, 0, h));
    c.el.sil.classList.toggle("hi", h > HMAX * 0.5);
  }

  const B = register(stage, (dt) => {
    let m = false;
    for (const c of cols) { if (stepS(c.sp, dt)) m = true; drawCol(c); }
    return m;
  });
  bag.add(B.unregister);

  function retarget() {
    for (const c of cols) {
      if (!over) { c.sp.t = c.h0; continue; }
      const dx = (c.i + 0.5) * CELL - over[0], dy = (c.j + 0.5) * CELL - over[1];
      c.sp.t = HMAX * falloff(Math.hypot(dx, dy) / R);
    }
    if (over) {
      const i = clamp(Math.floor(over[0] / CELL), 0, N - 1), j = clamp(Math.floor(over[1] / CELL), 0, N - 1);
      read.textContent = `moss ${i}·${j}`;
    } else read.textContent = "rest";
    B.wake();
  }

  bag.add(pointer(stage, {
    move: (p) => { over = unproj(C, p[0], p[1], 0); retarget(); },
    leave: () => { over = null; retarget(); },
  }));
  bag.add(() => svg.replaceChildren());

  return {
    set: (v) => { R = v * CELL; if (over) retarget(); },
    destroy: bag.dispose,
  };
}

hairline({
  name: "forest",
  means: "A floor of moss under glass grows toward the pointer and settles back into its hill.",
  rules: [1, 3, 5, 9],
  range: [1.5, 2.5, 4],
  mount,
});
