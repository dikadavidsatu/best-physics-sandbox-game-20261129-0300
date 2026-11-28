// The cellular simulation core for Fallforge: one grid of material cells,
// stepped bottom-up (or top-down when gravity is flipped) with a per-frame
// stamp so a cell that moves is never processed twice in the same step.
// Neighbour reactions (burning, melting, dissolving, sprouting, exploding)
// live in reactions.js and are called from here once per cell per step.

import { BY_ID, EMPTY } from './materials.js';
import { reactCell } from './reactions.js';

export const GRID_W = 320;
export const GRID_H = 180;

export class Grid {
  constructor() {
    this.w = GRID_W;
    this.h = GRID_H;
    this.cell = new Uint8Array(GRID_W * GRID_H);
    this.life = new Uint8Array(GRID_W * GRID_H);
    this.shade = new Uint8Array(GRID_W * GRID_H);
    this.stamp = new Uint16Array(GRID_W * GRID_H);
    this.frame = 0;
    this.rng = Math.random;
    this.events = [];
    // Callbacks the world wires in: spawnDebris(x, y, mat, vx, vy), playSound handled by main.
    this.spawnDebris = null;
    this.onDestroyed = null;
  }

  idx(x, y) { return y * this.w + x; }
  inBounds(x, y) { return x >= 0 && y >= 0 && x < this.w && y < this.h; }
  get(x, y) { return this.inBounds(x, y) ? this.cell[this.idx(x, y)] : 1; } // outside = wall
  isEmpty(x, y) { return this.inBounds(x, y) && this.cell[this.idx(x, y)] === EMPTY; }

  set(x, y, id) {
    if (!this.inBounds(x, y)) return;
    const i = this.idx(x, y);
    this.cell[i] = id;
    this.life[i] = id === 15 ? 20 + ((x * 7 + y * 13) % 12) : 0;
    this.shade[i] = (x * 31 + y * 17) % 251;
  }

  clear() {
    this.cell.fill(EMPTY);
    this.life.fill(0);
    this.shade.fill(0);
    this.events.length = 0;
  }

  count(id) {
    let n = 0;
    const c = this.cell;
    for (let i = 0; i < c.length; i++) if (c[i] === id) n++;
    return n;
  }

  countAny(ids) {
    let n = 0;
    const c = this.cell;
    for (let i = 0; i < c.length; i++) if (ids.includes(c[i])) n++;
    return n;
  }

  /** Swap two cells, carrying life and shade with them, and stamp the destination. */
  swap(ax, ay, bx, by) {
    const ai = this.idx(ax, ay), bi = this.idx(bx, by);
    const t = this.cell[ai]; this.cell[ai] = this.cell[bi]; this.cell[bi] = t;
    const l = this.life[ai]; this.life[ai] = this.life[bi]; this.life[bi] = l;
    const s = this.shade[ai]; this.shade[ai] = this.shade[bi]; this.shade[bi] = s;
    this.stamp[bi] = this.frame;
  }

  moveTo(x, y, nx, ny) {
    const i = this.idx(x, y), j = this.idx(nx, ny);
    this.cell[j] = this.cell[i]; this.cell[i] = EMPTY;
    this.life[j] = this.life[i]; this.life[i] = 0;
    this.shade[j] = this.shade[i]; this.shade[i] = 0;
    this.stamp[j] = this.frame;
  }

  /** Remove a circular patch of cells, turning solids into flying debris. */
  blast(cx, cy, r, rng) {
    let destroyed = 0;
    const r2 = r * r;
    for (let y = Math.max(0, cy - r); y <= Math.min(this.h - 1, cy + r); y++) {
      for (let x = Math.max(0, cx - r); x <= Math.min(this.w - 1, cx + r); x++) {
        const dx = x - cx, dy = y - cy;
        if (dx * dx + dy * dy > r2) continue;
        const id = this.cell[this.idx(x, y)];
        if (id === EMPTY || id === 1) continue; // wall survives
        const d = Math.sqrt(dx * dx + dy * dy) + 0.5;
        const power = 1 - d / (r + 1);
        const ang = Math.atan2(dy, dx);
        const speed = 2 + power * 9;
        if (this.spawnDebris && rng() < 0.55) {
          this.spawnDebris(x, y, id, Math.cos(ang) * speed, Math.sin(ang) * speed - 1.5);
        }
        if (rng() < 0.22) this.set(x, y, 15); // fire flash
        else if (rng() < 0.3) this.set(x, y, 16); // smoke
        else this.set(x, y, EMPTY);
        destroyed++;
      }
    }
    if (this.onDestroyed) this.onDestroyed(destroyed);
    this.events.push({ type: 'explosion', x: cx, y: cy, r });
    return destroyed;
  }

  /** One simulation step. world carries gravity, wind, rain and the rng. */
  step(world) {
    const rng = world.rng;
    const down = world.gravity >= 0 ? 1 : -1;
    this.frame = (this.frame + 1) & 0xffff;
    if (this.frame === 0) this.stamp.fill(0);
    const w = this.w, h = this.h;
    const yStart = down === 1 ? h - 1 : 0;
    const yEnd = down === 1 ? -1 : h;
    const yStep = down === 1 ? -1 : 1;
    for (let y = yStart; y !== yEnd; y += yStep) {
      const leftFirst = rng() < 0.5;
      for (let k = 0; k < w; k++) {
        const x = leftFirst ? k : w - 1 - k;
        const i = y * w + x;
        if (this.stamp[i] === this.frame) continue;
        const id = this.cell[i];
        if (id === EMPTY) continue;
        const mat = BY_ID.get(id);
        if (!mat) continue;
        // Neighbour reactions first: burning, melting, dissolving, sprouting.
        reactCell(this, world, x, y, id, mat, rng);
        if (this.cell[i] !== id) continue; // the reaction changed this cell
        if (mat.kind === 'powder') this.stepPowder(x, y, id, mat, down, rng, world);
        else if (mat.kind === 'liquid') this.stepLiquid(x, y, id, mat, down, rng, world);
        else if (mat.kind === 'gas') this.stepGas(x, y, id, mat, down, rng, world);
      }
    }
    if (world.rain > 0) this.spawnRain(world, rng);
  }

  below(x, y, down) { return y + down; }

  stepPowder(x, y, id, mat, down, rng, world) {
    const ny = y + down;
    // Straight down.
    if (this.inBounds(x, ny) && this.tryFallInto(x, y, x, ny, id, mat, rng)) return;
    // Diagonal down, random side first.
    const dir = rng() < 0.5 ? 1 : -1;
    for (const d of [dir, -dir]) {
      const nx = x + d;
      if (this.inBounds(nx, ny) && this.tryFallInto(x, y, nx, ny, id, mat, rng)) return;
    }
    // Wind nudges loose powder sideways on flat ground.
    if (world.wind !== 0 && rng() < 0.18) {
      const nx = x + (world.wind > 0 ? 1 : -1);
      if (this.isEmpty(nx, y)) this.moveTo(x, y, nx, y);
    }
  }

  /** A powder cell tries to move into (nx, ny): empty, gas, or a liquid it sinks through. */
  tryFallInto(x, y, nx, ny, id, mat, rng) {
    const j = this.idx(nx, ny);
    const below = this.cell[j];
    if (below === EMPTY) { this.moveTo(x, y, nx, ny); return true; }
    const bm = BY_ID.get(below);
    if (bm && bm.kind === 'gas') { this.swap(x, y, nx, ny); return true; }
    if (bm && bm.kind === 'liquid' && mat.sinkInWater !== false) {
      // Heavy powder sinks through liquid; light powder (snow, seed, slime) floats on it.
      if (mat.sinkInWater) { this.swap(x, y, nx, ny); return true; }
    }
    return false;
  }

  stepLiquid(x, y, id, mat, down, rng, world) {
    const ny = y + down;
    // Straight down, or swap with gas below.
    if (this.inBounds(x, ny)) {
      const j = this.idx(x, ny);
      const below = this.cell[j];
      if (below === EMPTY) { this.moveTo(x, y, x, ny); return; }
      const bm = BY_ID.get(below);
      if (bm && bm.kind === 'gas') { this.swap(x, y, x, ny); return; }
      // Oil floats up through water.
      if (mat.floatsOnWater && below === 11) { this.swap(x, y, x, ny); return; }
    }
    // Diagonal down.
    const dir = rng() < 0.5 ? 1 : -1;
    for (const d of [dir, -dir]) {
      const nx = x + d;
      if (this.inBounds(nx, ny) && this.cell[this.idx(nx, ny)] === EMPTY) {
        this.moveTo(x, y, nx, ny);
        return;
      }
    }
    // Spread sideways along the surface.
    const spread = mat.dispersion || 3;
    const sdir = rng() < 0.5 ? 1 : -1;
    for (const d of [sdir, -sdir]) {
      let target = -1;
      for (let s = 1; s <= spread; s++) {
        const nx = x + d * s;
        if (!this.inBounds(nx, y)) break;
        if (this.cell[this.idx(nx, y)] !== EMPTY) break;
        target = nx;
      }
      if (target !== -1) { this.moveTo(x, y, target, y); return; }
    }
  }

  stepGas(x, y, id, mat, down, rng, world) {
    const i = this.idx(x, y);
    // Lifetime: fire burns out, smoke and steam fade away.
    if (mat.life) {
      this.life[i] = (this.life[i] || mat.life) - 1;
      if (this.life[i] <= 0) {
        if (id === 15) this.set(x, y, rng() < 0.4 ? 16 : EMPTY); // fire -> smoke
        else if (id === 17) this.set(x, y, rng() < 0.25 ? 11 : EMPTY); // steam -> water
        else this.set(x, y, EMPTY);
        return;
      }
    }
    const up = -down;
    const ny = y + up;
    const drift = (world.wind !== 0 ? Math.sign(world.wind) : 0);
    const dirs = [];
    if (mat.fallsSlowly) {
      // Ember sinks slowly instead of rising.
      if (rng() < 0.4) {
        const fy = y + down;
        if (this.inBounds(x, fy) && this.cell[this.idx(x, fy)] === EMPTY) { this.moveTo(x, y, x, fy); return; }
      }
    } else {
      dirs.push([0, ny]);
      const side = rng() < 0.5 ? 1 : -1;
      dirs.push([side, ny], [-side, ny]);
      if (drift !== 0 && rng() < 0.5) dirs.push([drift, y]);
      for (const [dx, dy] of dirs) {
        const nx = x + dx;
        if (this.inBounds(nx, dy) && this.cell[this.idx(nx, dy)] === EMPTY) {
          this.moveTo(x, y, nx, dy);
          return;
        }
      }
    }
    // Fire flickers in place; smoke thins out sideways.
    if ((id === 16 || id === 17) && rng() < 0.1) {
      const nx = x + (rng() < 0.5 ? 1 : -1);
      if (this.isEmpty(nx, y)) this.moveTo(x, y, nx, y);
    }
  }

  spawnRain(world, rng) {
    const drops = world.rain;
    for (let n = 0; n < drops; n++) {
      const x = Math.floor(rng() * this.w);
      if (this.cell[x] === EMPTY) this.set(x, 0, 11);
    }
  }

  /** Serialize the grid for save/load: run-length encoded rows of material ids. */
  serialize() {
    const rows = [];
    for (let y = 0; y < this.h; y++) {
      let row = '';
      let run = 1;
      for (let x = 1; x <= this.w; x++) {
        const cur = x < this.w ? this.cell[y * this.w + x] : -1;
        const prev = this.cell[y * this.w + x - 1];
        if (cur === prev) run++;
        else { row += (run > 1 ? run : '') + prev.toString(36) + ','; run = 1; }
      }
      rows.push(row);
    }
    return rows.join('\n');
  }

  deserialize(text) {
    this.clear();
    const rows = text.split('\n');
    for (let y = 0; y < Math.min(rows.length, this.h); y++) {
      const parts = rows[y].split(',').filter(Boolean);
      let x = 0;
      for (const part of parts) {
        const m = part.match(/^(\d*)([0-9a-z])$/);
        if (!m) continue;
        const run = m[1] ? parseInt(m[1], 10) : 1;
        const id = parseInt(m[2], 36);
        for (let k = 0; k < run && x < this.w; k++, x++) this.set(x, y, id);
      }
    }
  }
}
