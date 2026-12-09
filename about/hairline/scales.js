/**
 * Scales: twelve plinths on a board, four by three, each a step taller than
 * the last, from the tabletop to the estate. The plinth under the pointer
 * rises and takes the bright edge; its neighbours rise a little, staggered
 * outwards from it. At rest the twelfth, the tallest, at the back, holds the bright edge.
 * The slider is the stagger, in ms.
 */
const {
  Cam, facing, fit, prism, proj, rings, unproj, tween, tset, tval, tdone,
  mk, pointer, put, register, disposer, solid,
} = HL;

const NX = 4, NY = 3, CELL = 30, FOOT = 24, LIFT = 24, B = 6, BASE = 5;
const height = (n) => 8 + n * 4.2;

function mount({ stage, svg, read }, value) {
  const bag = disposer();
  let step = value;
  const C = Cam(45, 0.5, 1.85);
  const X = NX * CELL, Y = NY * CELL;
  fit(C, [[-B, -B, -BASE], [X + B, Y + B, -BASE], [X + B, -B, -BASE], [-B, Y + B, -BASE], [0, 0, height(11) + LIFT], [X - CELL, Y - CELL, height(0) + LIFT]], 200, 166);
  const P = proj(C), front = facing(C);

  const g = mk("g", {}, svg);
  const [br, bi] = rings(-B, -B, X + B, Y + B, 8, 2);
  put(solid(g), prism(P, front, br, bi, -BASE, 0));

  const parts = [];
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) parts.push({ i, j, n: NX * NY - 1 - (j * NX + i) });
  parts.forEach((p) => {
    const x0 = p.i * CELL + (CELL - FOOT) / 2, y0 = p.j * CELL + (CELL - FOOT) / 2;
    [p.ring, p.inner] = rings(x0, y0, x0 + FOOT, y0 + FOOT, 5, 1.6);
    p.cx = x0 + FOOT / 2; p.cy = y0 + FOOT / 2; p.h = height(p.n);
    p.tw = tween(0); p.drawn = NaN;
  });
  // back to front: ascending i + j
  parts.slice().sort((a, b) => a.i + a.j - (b.i + b.j)).forEach((p) => { p.el = solid(g); });

  const REST = parts[0];
  let pick = null;

  function draw(p, now) {
    const z = p.h + tval(p.tw, now);
    if (z !== p.drawn) { p.drawn = z; put(p.el, prism(P, front, p.ring, p.inner, 0, z)); }
    p.el.sil.classList.toggle("hi", p === (pick || REST));
  }

  const L = register(stage, (dt, now) => {
    let m = false;
    for (const p of parts) { draw(p, now); if (!tdone(p.tw, now)) m = true; }
    return m;
  });
  bag.add(L.unregister);

  function choose(next) {
    if (next === pick) return;
    pick = next;
    const now = performance.now();
    for (const p of parts) {
      const d = pick ? Math.abs(p.i - pick.i) + Math.abs(p.j - pick.j) : 0;
      const to = !pick ? 0 : d === 0 ? LIFT : d === 1 ? LIFT * 0.35 : 0;
      tset(p.tw, to, now, d * step);
    }
    read.textContent = pick ? String(pick.n + 1).padStart(2, "0") : "rest";
    L.wake();
  }

  // each plinth tested on its own rest top; the one whose middle is nearest wins
  function hit(s) {
    let best = null, bd = CELL * 0.62;
    for (const p of parts) {
      const w = unproj(C, s[0], s[1], p.h), d = Math.max(Math.abs(w[0] - p.cx), Math.abs(w[1] - p.cy));
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }

  bag.add(pointer(stage, { move: (s) => choose(hit(s)), leave: () => choose(null) }));
  bag.add(() => svg.replaceChildren());
  read.textContent = "rest";

  return { set: (v) => { step = v; }, destroy: bag.dispose };
}

hairline({
  name: "scales",
  means: "Twelve plinths step up from a tabletop to an estate; the one under the pointer rises.",
  rules: [1, 2, 4, 5],
  range: [20, 45, 80],
  mount,
});
