/**
 * Scale: five slabs stacked on a plinth, one for each thing a piece costs:
 * glass, living plants, hardscape, engineering, time. Their thickness is
 * uneven, as costs are. The stack breathes on its own, the gaps opening and
 * closing so each layer can be seen; the pointer slows it, and the layer
 * under it takes the bright stroke while the layers above step away.
 *
 * The pattern: dilate time, with a pick. The hit test reads each slab's top at
 * rest (gap fixed), never the pose on screen.
 */
const {
  Cam, clamp, disposer, facing, fit, mk, pointer, prism, proj, put, reducedMotion,
  register, rings, solid, spring, stepS, unproj,
} = HL;

const TH = [6, 8, 6, 11, 7], W = 46, G0 = 3, G1 = 11, LIFT = 9, SLOW = 0.15, TAU = Math.PI * 2;
const OFF = [[0, 0], [7, -4], [-5, 6], [6, 5], [-4, -6]];

function mount({ stage, svg, read }, value) {
  const bag = disposer(), n = TH.length;
  const C = Cam(45, 0.5, 2.0);
  const top = TH.reduce((a, b) => a + b, 0) + (n - 1) * G1 + LIFT + 2;
  fit(C, [[-W, -W, -6], [W, W, -6], [-W, -W, top], [W, W, top]], 200, 166);
  const P = proj(C), front = facing(C), g = mk("g", {}, svg);

  // the plinth the stack stands on
  put(solid(g), prism(P, front, ...rings(-W, -W, W, W, 8, 2), -6, 0));
  const L = TH.map((t, i) => {
    const [dx, dy] = OFF[i], h = W / 2 + 1 + (i % 2) * 2;
    const [r, inner] = rings(dx - h, dy - h, dx + h, dy + h, 6, 1.6);
    return { t, dx, dy, h, r, inner, s: solid(g), up: spring(0) };
  });
  const rest = []; // each slab's top at rest, the gap fixed
  L.reduce((z, l, i) => (rest[i] = z + l.t, z + l.t + G0), 0);

  const rate = spring(value);
  let ph = 0.4, pick = -1, lit = -2, over = false;

  function draw() {
    const gap = G0 + (G1 - G0) * (0.5 - 0.5 * Math.cos(ph));
    let z = 0;
    L.forEach((l, i) => {
      const z0 = z + l.up.x;
      put(l.s, prism(P, front, l.r, l.inner, z0, z0 + l.t));
      z += l.t + gap;
    });
    const want = pick >= 0 ? pick : 3;
    if (want !== lit) {
      lit = want;
      L.forEach((l, i) => l.s.sil.classList.toggle("hi", i === want));
    }
  }

  const loop = register(stage, (dt) => {
    let moving = stepS(rate, dt);
    if (!reducedMotion()) ph = (ph + rate.x * dt) % TAU;
    for (const l of L) moving = stepS(l.up, dt) || moving;
    draw();
    return !reducedMotion() || moving;
  });
  bag.add(loop.unregister);

  // the topmost slab whose rest top the pointer lands on
  function hit(p) {
    for (let i = n - 1; i >= 0; i--) {
      const [x, y] = unproj(C, p[0], p[1], rest[i]), l = L[i];
      if (Math.abs(x - l.dx) < l.h && Math.abs(y - l.dy) < l.h) return i;
    }
    return -1;
  }
  const set = (i) => {
    pick = i;
    L.forEach((l, k) => { l.up.t = i >= 0 && k > i ? LIFT : 0; });
    rate.t = over ? value * SLOW : value;
    read.textContent = i >= 0 ? "layer " + (i + 1) : "rest";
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
  name: "t24-scale",
  means: "Five layers of unequal thickness, glass to time, are what a piece is made of. Hold the pointer on one to take it apart.",
  rules: [1, 4, 5, 7, 9],
  range: [0.15, 0.4, 0.8],
  mount,
});
