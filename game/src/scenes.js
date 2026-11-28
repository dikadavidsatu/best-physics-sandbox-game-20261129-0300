// One-click scenes for Fallforge: hand-designed starting builds, each one a
// little physics toy by itself — a tower to topple, a bridge to break, a
// volcano to erupt, a castle to besiege, a garden to grow, and a fireworks
// show waiting for a spark. Every scene is drawn from the same primitives
// (fill, disc, mound, wall run) so the code stays small and the results stay
// varied with the seed.

import { BY_NAME } from './materials.js';

const M = (name) => BY_NAME.get(name.toLowerCase()).id;

function fill(grid, x0, y0, x1, y1, mat) {
  for (let y = Math.max(0, y0); y <= Math.min(grid.h - 1, y1); y++) {
    for (let x = Math.max(0, x0); x <= Math.min(grid.w - 1, x1); x++) grid.set(x, y, mat);
  }
}

function disc(grid, cx, cy, r, mat, rng, jitter = 0.25) {
  for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) {
    for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
      const dx = x - cx, dy = y - cy;
      if (dx * dx + dy * dy <= r * r * (1 + (rng() - 0.5) * jitter)) grid.set(x, y, mat);
    }
  }
}

/** A natural-looking mound: a filled half-disc with a noisy top edge. */
function mound(grid, cx, baseY, r, mat, rng) {
  for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
    const dx = (x - cx) / r;
    if (Math.abs(dx) > 1) continue;
    const h = Math.floor(Math.sqrt(1 - dx * dx) * r * 0.55 + rng() * 2);
    fill(grid, x, baseY - h, x, baseY, mat);
  }
}

function ground(grid) {
  fill(grid, 0, 176, grid.w - 1, 179, M('stone'));
}

function tower(grid, balls, rng) {
  ground(grid);
  // Stone foundation and a wooden tower with glass windows.
  fill(grid, 140, 168, 180, 175, M('stone'));
  fill(grid, 146, 118, 174, 167, M('wood'));
  fill(grid, 152, 122, 168, 126, M('glass'));
  fill(grid, 152, 136, 168, 140, M('glass'));
  fill(grid, 152, 150, 168, 154, M('glass'));
  fill(grid, 142, 112, 178, 117, M('stone')); // cap
  fill(grid, 158, 104, 162, 111, M('wood')); // spire
  // Sand drifts and a gunpowder keg at the base, for the curious.
  mound(grid, 128, 175, 9, M('sand'), rng);
  mound(grid, 196, 175, 8, M('sand'), rng);
  fill(grid, 184, 171, 190, 175, M('gunpowder'));
  balls.spawn('steel', 160, 96, 0.4, 0);
  balls.spawn('rubber', 120, 60, 1.2, 0);
}

function bridge(grid, balls, rng) {
  ground(grid);
  // Two stone pillars and a wooden plank span over a water pool.
  fill(grid, 96, 140, 112, 175, M('stone'));
  fill(grid, 208, 140, 224, 175, M('stone'));
  fill(grid, 112, 136, 208, 139, M('wood'));
  fill(grid, 116, 132, 120, 135, M('wood'));
  fill(grid, 200, 132, 204, 135, M('wood'));
  // The pool under the bridge.
  fill(grid, 130, 166, 190, 175, M('water'));
  // Balls parked on the bridge, ready to roll.
  balls.spawn('rubber', 130, 128, 0.6, 0);
  balls.spawn('steel', 180, 128, -0.4, 0);
  balls.spawn('rubber', 230, 90, 0, 0);
  mound(grid, 60, 175, 10, M('sand'), rng);
}

function volcano(grid, balls, rng) {
  ground(grid);
  // A stone mountain with a lava chamber and an ash cloud above the crater.
  for (let y = 0; y < 46; y++) {
    const half = Math.floor(18 + y * 1.5);
    fill(grid, 160 - half, 130 + y, 160 + half, 130 + y, M('stone'));
  }
  fill(grid, 152, 122, 168, 130, M('lava'));
  fill(grid, 146, 116, 174, 121, M('lava'));
  // A lava stream running down the right slope, open to the sky.
  for (let y = 132; y <= 162; y++) {
    const half = Math.floor(18 + (y - 130) * 1.5);
    grid.set(160 + half, y, M('lava'));
    if (y % 3 === 0) grid.set(160 + half - 1, y, M('lava'));
  }
  // A wider lava pool in the crater, open to the sky.
  fill(grid, 148, 112, 172, 115, M('lava'));
  disc(grid, 160, 108, 7, M('smoke'), rng);
  disc(grid, 150, 100, 4, M('smoke'), rng);
  disc(grid, 172, 98, 4, M('smoke'), rng);
  fill(grid, 158, 110, 162, 115, M('fire'));
  mound(grid, 120, 175, 12, M('ash'), rng);
  mound(grid, 205, 175, 10, M('ash'), rng);
  balls.spawn('bomb', 160, 80, 0, 0);
}

function castle(grid, balls, rng) {
  ground(grid);
  // Twin towers, a wall with crenellations, a wooden gate and two torches.
  fill(grid, 108, 118, 128, 175, M('stone'));
  fill(grid, 192, 118, 212, 175, M('stone'));
  for (let x = 104; x <= 132; x += 6) fill(grid, x, 112, x + 3, 117, M('stone'));
  for (let x = 188; x <= 216; x += 6) fill(grid, x, 112, x + 3, 117, M('stone'));
  fill(grid, 128, 148, 192, 175, M('stone'));
  for (let x = 128; x <= 192; x += 10) fill(grid, x, 142, x + 5, 147, M('stone'));
  fill(grid, 152, 160, 168, 175, M('wood')); // gate
  fill(grid, 156, 156, 164, 159, M('glass'));
  fill(grid, 106, 118, 106, 122, M('fire')); // torches
  fill(grid, 214, 118, 214, 122, M('fire'));
  fill(grid, 112, 106, 124, 110, M('glass'));
  fill(grid, 196, 106, 208, 110, M('glass'));
  mound(grid, 90, 175, 8, M('gravel'), rng);
  mound(grid, 235, 175, 8, M('sand'), rng);
  balls.spawn('steel', 160, 110, 1.4, 0);
  balls.spawn('bomb', 250, 60, -1, 0);
}

function garden(grid, balls, rng) {
  ground(grid);
  // A soil bed with seeds, a pond, and plants already growing.
  fill(grid, 60, 168, 150, 175, M('sand'));
  for (let x = 64; x <= 146; x += 8) fill(grid, x, 166, x + 2, 167, M('seed'));
  fill(grid, 190, 170, 260, 175, M('water'));
  for (let i = 0; i < 7; i++) {
    const x = 66 + i * 12;
    const h = 6 + Math.floor(rng() * 8);
    fill(grid, x, 168 - h, x, 167, M('plant'));
    if (rng() < 0.6) fill(grid, x - 1, 168 - h + 2, x - 1, 168 - h + 3, M('plant'));
  }
  disc(grid, 280, 160, 10, M('ice'), rng);
  balls.spawn('rubber', 220, 100, 0.5, 0);
}

function fireworks(grid, balls, rng) {
  ground(grid);
  // Gunpowder piles, oil pools and a long fuse line, waiting for one spark.
  mound(grid, 90, 175, 12, M('gunpowder'), rng);
  mound(grid, 160, 175, 14, M('gunpowder'), rng);
  mound(grid, 235, 175, 12, M('gunpowder'), rng);
  fill(grid, 118, 172, 132, 175, M('oil'));
  fill(grid, 190, 172, 202, 175, M('oil'));
  for (let x = 102; x <= 228; x += 2) grid.set(x, 175, M('gunpowder')); // the fuse
  grid.set(100, 174, M('fire'));
  disc(grid, 160, 130, 6, M('smoke'), rng);
  balls.spawn('bomb', 160, 90, 0, 0);
  balls.spawn('rubber', 120, 60, 0.8, 0);
  balls.spawn('rubber', 205, 55, -0.8, 0);
}

export const SCENES = [
  { id: 'tower', name: '🏰 Tower', blurb: 'A wooden tower on stone — topple it', build: tower },
  { id: 'bridge', name: '🌉 Bridge', blurb: 'Planks over a pool — break the span', build: bridge },
  { id: 'volcano', name: '🌋 Volcano', blurb: 'Lava chamber under a stone peak', build: volcano },
  { id: 'castle', name: '🏯 Castle', blurb: 'Twin towers, a gate and torches', build: castle },
  { id: 'garden', name: '🌱 Garden', blurb: 'Seeds, soil and a pond — grow it', build: garden },
  { id: 'fireworks', name: '🎆 Fireworks', blurb: 'Gunpowder, oil and one lit fuse', build: fireworks },
];

export function buildScene(grid, balls, id, rng) {
  const scene = SCENES.find((s) => s.id === id);
  if (!scene) return false;
  grid.clear();
  balls.clear();
  scene.build(grid, balls, rng);
  return true;
}
