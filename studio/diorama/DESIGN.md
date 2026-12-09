# How we work: four dioramas

Decision receipt: Stroked Toon (`stroked-toon`, user's answer) · hybrid sourcing (user's answer) · narrative · minimal controls (orbit + reset button).
Placement: one stage (left) that plays each step once, then cross-fades (blur + scale) into the next, looping; the four steps listed on the right with a moss rail that fills while its scene plays; click a step to jump; dragging pauses for 4 s. Phone: stage above the list. User rejected cards (11-25) and then the timeline (11-27). Renders at 1.5× screen density (max 3). QA: `?step=2&t=6` freezes step 2 at 6 s.
Renderer: three r170, MeshToonMaterial 4-step ramp + OutlineEffect, one WebGL canvas per card, rendered only while on screen.
Camera: fov 26, az 38°, el 27.5°, fitted to the slab; free orbit (no zoom/pan so page scroll still works), reset on button or R.

| # | Scene | Loop | Beats (s) |
| --- | --- | --- | --- |
| 01 | Enquiry | 10 | client writes 0–6 · envelope arcs to studio letterbox 1.6–4.4 · window lights 4.5 · door opens, maker steps out and waves 5–8.6 · back in 9.6 |
| 02 | Conversation & visit | 14 | maker walks in 0–2.6 · both wave 2.6–4.2 · both go to the planning board 4.2–5.4 · maker sketches the tank (frame, branch, plants) and draws a light chart 5.7–9 · client pins material swatches and a note 9.3–10.2 · maker measures the corner, tape out and up 11.2–12.8 · maker leaves, client returns, board wiped at the seam |
| 03 | Build | 12 | tank grows on the bench 0–7.2 · truck arrives from front edge 0–2.4 · crate rolls, doors open, crate goes in 3–6 · truck leaves by the back 7.4–9.8 · maker waves 8–9.8 · tank packed down at the seam |
| 04 | Living care | 12 | maker mists the planting with a pump sprayer 0–3.4 · swaps it for a handheld tester at the toolbox 4.8–6 · check-up at the cabinet panel: meter fills, three lights go amber→green 7.2–9.4, tester screen turns green 9.3 · quarters fill on the wall calendar, ring closes 10.9 · client waves 9.6 |

QA: `?t=<s>` freezes all four; `window.__process.freeze(t)`. Checked at 1440, 820 and 375 px wide; zero console errors; no teleports over 40 Hz sweeps of every loop.
Known fix: OutlineEffect r170 outline materials ignore clip planes; `process.js` opts them in (`clipping: true`).

file:// fallback: browsers block module imports and .glb fetches on file://, so the page loads
`models.js` (GLBs as base64, ~4 MB) + `process.bundle.js` (three inlined) there instead. Over http it
uses `process.js` and `models/*.glb`. After editing process.js, rebuild the fallback:
`node build-standalone.mjs <dir containing node_modules/three@0.170.0 and esbuild>`.
