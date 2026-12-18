/**
 * Two zones: a plinth with a wide open basin for swimming and a narrow bed
 * planted with reeds beside it. Two channels join them, and a loop of water
 * beads runs out of the basin, up through the reeds and back, as in a natural
 * pool where the water never stops moving between the two. The loop runs on
 * its own; the pointer slows it so the beads can be followed, and the zone it
 * is over takes the bright stroke. The slider is the speed, in world units a
 * second.
 *
 * The pattern: dilate time. A spring on the rate; the hit test uses each
 * zone's footprint on the ground plane, which never moves.
 */
const {
  Cam, clamp, disposer, facing, fit, flatDot, mk, place, pointer, poly, prism, proj, put, reducedMotion,
  register, ringAt, rings, rrect, seg, solid, spring, stepS, unproj,
} = HL;

const W = 120, D = 90, PB = 8;
const SW = [6, 6, 66, 84], BED = [74, 6, 114, 84], YS = [22, 68], CH = [60, 80];
const LOOP = [[30, 68], [94, 68], [94, 22], [30, 22]], SLOW = 0.15, N = 14;

function mount({ stage, svg, read }, value) {
  const bag = disposer();
  const C = Cam(45, 0.5, 2.05);
  fit(C, [[0, 0, -PB], [W, 0, -PB], [0, D, -PB], [W, D, -PB], [W, 0, 26], [0, 0, 26]], 200, 166);
  const P = proj(C), front = facing(C);
  const g = mk("g", {}, svg);
  const [pr, pi] = rings(0, 0, W, D, 10, 2);
  put(solid(g), prism(P, front, pr, pi, -PB, 0));

  // the two zones, sunk into the top: a rim and a dim line inside it
  const zone = (b) => {
    const rim = mk("path", { class: "nf sil", d: poly(ringAt(P, rrect(b[0], b[1], b[2], b[3], 8, 14), 0)) }, g);
    mk("path", { class: "nf lo", d: poly(ringAt(P, rrect(b[0] + 3, b[1] + 3, b[2] - 3, b[3] - 3, 6, 14), 0)) }, g);
    return rim;
  };
  const swim = zone(SW), bed = zone(BED);
  // ripples on the open water
  for (const r of [7, 13]) mk("path", { class: "nf lo", d: poly(ringAt(P, rrect(30 - r, 45 - r * 0.8, 30 + r, 45 + r * 0.8, r * 0.7, 10), 0)) }, g);
  // the channels: plates over the rims, so the water passes from one zone to the other
  for (const y of YS) mk("path", { class: "lo", d: poly(ringAt(P, rrect(CH[0], y - 4, CH[1], y + 4, 3, 6), 0)) }, g);

  const beads = Array.from({ length: N }, (_, i) => ({ s: (i / N), el: flatDot(g, C, 1.9, i === 0 ? "dot" : "dot m") }));
  // loop length and each corner's distance along it
  const legs = LOOP.map((a, i) => { const b = LOOP[(i + 1) % 4]; return Math.hypot(b[0] - a[0], b[1] - a[1]); });
  const L = legs.reduce((a, b) => a + b, 0);
  const at = (t) => {
    let s = ((t % 1) + 1) % 1 * L;
    for (let i = 0; i < 4; i++) {
      if (s <= legs[i]) { const a = LOOP[i], b = LOOP[(i + 1) % 4], f = s / legs[i]; return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]; }
      s -= legs[i];
    }
    return LOOP[0];
  };

  // reeds: stems standing in the bed, painted from the far corner
  const reeds = [];
  for (let k = 0; k < 8; k++) for (const x of [81, 88, 100, 107]) reeds.push([x + (k % 2) * 2, 11 + k * 9.4, 13 + ((k * 7 + x) % 9)]);
  reeds.sort((a, b) => a[0] + a[1] - (b[0] + b[1]));
  for (const [x, y, h] of reeds) {
    mk("path", { class: "nf sil", d: seg(P(x, y, 0), P(x, y, h)) }, g);
    mk("path", { class: "nf lo", d: seg(P(x + 2.5, y, 0), P(x + 1.2, y, h * 0.65)) }, g);
    place(mk("circle", { r: 1.6, class: "dot off" }, g), P(x, y, h));
  }

  const rate = spring(value);
  let t = 0, over = null, pick = null, lit = null;
  function draw() {
    beads.forEach((b) => place(b.el, P(...at(t + b.s), 0)));
    const want = pick || bed;
    if (want !== lit) { lit = want; swim.classList.toggle("hi", want === swim); bed.classList.toggle("hi", want === bed); }
  }
  const R = register(stage, (dt) => {
    stepS(rate, dt);
    if (!reducedMotion()) t = (t + (rate.x * dt) / L) % 1;
    draw();
    return !reducedMotion();
  });
  bag.add(R.unregister);

  const inside = (w, b) => w[0] > b[0] && w[0] < b[2] && w[1] > b[1] && w[1] < b[3];
  bag.add(pointer(stage, {
    move: (p) => {
      const w = unproj(C, p[0], p[1], 0);
      over = p; pick = inside(w, SW) ? swim : inside(w, [BED[0] - 8, BED[1] - 12, BED[2], BED[3]]) ? bed : null;
      rate.t = value * SLOW;
      read.textContent = pick === swim ? "swim" : pick === bed ? "regen" : "rest";
      R.wake();
    },
    leave: () => { over = null; pick = null; rate.t = value; read.textContent = "rest"; R.wake(); },
  }));
  bag.add(() => svg.replaceChildren());
  return { set: (v) => { value = v; rate.t = over ? v * SLOW : v; R.wake(); }, destroy: bag.dispose };
}

hairline({
  name: "t08-two-zones",
  means: "A swimming basin and a planted bed, joined by two channels: the water runs a loop between them and never stops.",
  rules: [1, 4, 5, 7, 9],
  range: [10, 24, 40],
  mount,
});
