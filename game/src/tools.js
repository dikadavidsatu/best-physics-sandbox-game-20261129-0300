// The player's tools for Fallforge: the paint brush, the eraser, the ball
// spawner, the bomb, the wind gust and the spark. Each one is a small pure
// operation on the grid, so the mouse handler in main.js stays thin and the
// screenshot scenes can reuse them.

import { BY_ID, EMPTY } from './materials.js';

/** Paint a disc of material, honouring the brush flow (how dense the stroke is). */
export function paintDisc(grid, cx, cy, radius, matId, flow, rng) {
  const mat = BY_ID.get(matId);
  const r2 = radius * radius;
  for (let y = Math.floor(cy - radius); y <= Math.ceil(cy + radius); y++) {
    for (let x = Math.floor(cx - radius); x <= Math.ceil(cx + radius); x++) {
      if (!grid.inBounds(x, y)) continue;
      const dx = x - cx, dy = y - cy;
      if (dx * dx + dy * dy > r2) continue;
      if (rng() * 10 >= flow) continue;
      const cur = grid.cell[grid.idx(x, y)];
      if (cur === 1 && matId !== 1) continue; // wall is only replaced by wall
      if (mat.kind === 'static' || mat.kind === 'powder' || mat.kind === 'liquid' || mat.kind === 'gas') {
        // Powders and liquids only settle into empty space; solids overwrite.
        if ((mat.kind === 'powder' || mat.kind === 'liquid' || mat.kind === 'gas') && cur !== EMPTY) continue;
        grid.set(x, y, matId);
      }
    }
  }
}

/** Erase a disc of cells back to empty (wall included — the eraser is absolute). */
export function eraseDisc(grid, cx, cy, radius) {
  const r2 = radius * radius;
  for (let y = Math.floor(cy - radius); y <= Math.ceil(cy + radius); y++) {
    for (let x = Math.floor(cx - radius); x <= Math.ceil(cx + radius); x++) {
      if (!grid.inBounds(x, y)) continue;
      const dx = x - cx, dy = y - cy;
      if (dx * dx + dy * dy <= r2) grid.set(x, y, EMPTY);
    }
  }
}

/** Detonate a bomb at a grid point: blast, shake, sound event. */
export function detonateAt(world, cx, cy, radius = 13) {
  world.grid.blast(cx, cy, radius, world.rng);
  world.shake = Math.min(26, 8 + radius);
  world.events.push({ type: 'explosion', x: cx, y: cy, r: radius, big: radius >= 13 });
}

/** Light a spark: a burst of fire and embers at a point. */
export function igniteAt(grid, cx, cy, rng) {
  for (let i = 0; i < 14; i++) {
    const a = rng() * Math.PI * 2;
    const d = rng() * 4;
    const x = Math.round(cx + Math.cos(a) * d);
    const y = Math.round(cy + Math.sin(a) * d);
    if (!grid.inBounds(x, y)) continue;
    if (grid.cell[grid.idx(x, y)] === EMPTY) grid.set(x, y, rng() < 0.7 ? 15 : 18);
  }
}

/**
 * A wind gust: shove gas and loose powder cells in the drag direction, and
 * set the world's wind slider briefly so smoke and fire keep drifting.
 */
export function gust(grid, cx, cy, radius, dx, dy, world) {
  const r2 = radius * radius;
  const stepX = Math.sign(dx), stepY = Math.sign(dy);
  for (let y = Math.floor(cy - radius); y <= Math.ceil(cy + radius); y++) {
    for (let x = Math.floor(cx - radius); x <= Math.ceil(cx + radius); x++) {
      if (!grid.inBounds(x, y)) continue;
      const ox = x - cx, oy = y - cy;
      if (ox * ox + oy * oy > r2) continue;
      const id = grid.cell[grid.idx(x, y)];
      if (id === EMPTY) continue;
      const mat = BY_ID.get(id);
      if (mat.kind !== 'gas' && mat.kind !== 'powder') continue;
      const nx = x + stepX * 2, ny = y + stepY;
      if (grid.isEmpty(nx, ny)) grid.moveTo(x, y, nx, ny);
    }
  }
  world.wind = Math.max(-100, Math.min(100, dx * 6));
  world.windUntil = performance.now() + 900;
}

/** Drop a ball of the given kind at a grid point, with a little toss. */
export function spawnBallAt(balls, kind, gx, gy, rng) {
  balls.spawn(kind, gx, gy, (rng() - 0.5) * 1.5, -0.5 - rng());
}
