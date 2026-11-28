// Rigid balls and flying debris for Fallforge.
// Balls are circles with gravity, bounce and friction; they rest on solid
// cells, plough through powder and liquid, knock each other around, and —
// for bombs — blow up. Debris is the shrapnel an explosion throws: small
// particles with velocity that settle back into the grid as cells.

import { BY_ID, EMPTY, isSolidForBall } from './materials.js';

export const BALL_KINDS = {
  rubber: { name: 'Rubber Ball', color: '#ff5d5d', restitution: 0.82, density: 1.0, radius: 10 },
  steel: { name: 'Steel Ball', color: '#aab4c8', restitution: 0.35, density: 3.2, radius: 13 },
  bomb: { name: 'Bomb Ball', color: '#22242c', restitution: 0.3, density: 1.6, radius: 11 },
};

export class Balls {
  constructor(grid) {
    this.grid = grid;
    this.list = [];
    this.debris = [];
    this.maxDebris = 900;
  }

  spawn(kind, x, y, vx = 0, vy = 0) {
    const def = BALL_KINDS[kind] || BALL_KINDS.rubber;
    this.list.push({
      x, y, vx, vy, r: def.radius, kind,
      restitution: def.restitution, density: def.density,
      fuse: kind === 'bomb' ? 170 : 0,
    });
    return this.list[this.list.length - 1];
  }

  clear() { this.list.length = 0; this.debris.length = 0; }

  spawnDebris(x, y, mat, vx, vy) {
    if (this.debris.length >= this.maxDebris) this.debris.shift();
    this.debris.push({ x: x + 0.5, y: y + 0.5, vx, vy, mat, life: 90 + Math.random() * 60 });
  }

  step(world) {
    const g = world.gravity * 0.28; // cells per frame^2, scaled to the grid
    const wind = world.wind * 0.02;
    for (const b of this.list) {
      b.vy += g * (world.gravity >= 0 ? 1 : 1);
      b.vx += wind * 0.1;
      b.vx *= 0.995; b.vy *= 0.999;
      b.x += b.vx * 0.16;
      b.y += b.vy * 0.16;
      this.collideWalls(b);
      this.collideGrid(b, world);
      if (b.kind === 'bomb') {
        b.fuse--;
        if (b.fuse <= 0) this.detonate(b, world);
      }
    }
    // Ball-ball collisions, pairwise (there are never many balls).
    for (let i = 0; i < this.list.length; i++) {
      for (let j = i + 1; j < this.list.length; j++) {
        this.collidePair(this.list[i], this.list[j]);
      }
    }
    this.list = this.list.filter((b) => b.alive !== false);
    this.stepDebris(world);
  }

  collideWalls(b) {
    const gw = this.grid.w, gh = this.grid.h;
    if (b.x - b.r < 0) { b.x = b.r; b.vx = Math.abs(b.vx) * b.restitution; }
    if (b.x + b.r > gw) { b.x = gw - b.r; b.vx = -Math.abs(b.vx) * b.restitution; }
    if (b.y - b.r < 0) { b.y = b.r; b.vy = Math.abs(b.vy) * b.restitution; }
    if (b.y + b.r > gh) {
      b.y = gh - b.r;
      if (Math.abs(b.vy) > 3) this.impact(b);
      b.vy = -Math.abs(b.vy) * b.restitution;
      b.vx *= 0.92;
      if (Math.abs(b.vy) < 0.4) b.vy = 0;
    }
  }

  /** Push the ball out of solid cells and plough through powder and liquid. */
  collideGrid(b, world) {
    const grid = this.grid;
    const r = b.r;
    const x0 = Math.max(0, Math.floor(b.x - r)), x1 = Math.min(grid.w - 1, Math.ceil(b.x + r));
    const y0 = Math.max(0, Math.floor(b.y - r)), y1 = Math.min(grid.h - 1, Math.ceil(b.y + r));
    let pushX = 0, pushY = 0, hits = 0, hardHit = 0;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const id = grid.cell[grid.idx(x, y)];
        if (id === EMPTY) continue;
        const cx = x + 0.5, cy = y + 0.5;
        const dx = b.x - cx, dy = b.y - cy;
        const d2 = dx * dx + dy * dy;
        if (d2 >= (r + 0.7) * (r + 0.7)) continue;
        if (isSolidForBall(id)) {
          const d = Math.sqrt(d2) || 0.01;
          const overlap = r + 0.7 - d;
          pushX += (dx / d) * overlap;
          pushY += (dy / d) * overlap;
          hits++;
          if (Math.abs(b.vy) > 4 || Math.abs(b.vx) > 4) hardHit++;
        } else {
          // Powder and liquid part around the ball.
          this.plough(x, y, b);
        }
      }
    }
    if (hits > 0) {
      b.x += pushX / hits;
      b.y += pushY / hits;
      // Reflect the velocity along the push direction.
      const px = pushX / hits, py = pushY / hits;
      const len = Math.hypot(px, py) || 1;
      const nx = px / len, ny = py / len;
      const vn = b.vx * nx + b.vy * ny;
      if (vn < 0) {
        b.vx -= (1 + b.restitution) * vn * nx;
        b.vy -= (1 + b.restitution) * vn * ny;
        b.vx *= 0.98; b.vy *= 0.98;
      }
      if (hardHit > 0) this.impact(b);
      if (b.kind === 'bomb' && hardHit > 2) this.detonate(b, world);
    }
  }

  /** Shove a powder/liquid cell out of the ball's way, to the nearest empty cell. */
  plough(x, y, b) {
    const grid = this.grid;
    const id = grid.cell[grid.idx(x, y)];
    const mat = BY_ID.get(id);
    if (!mat || mat.kind === 'gas') return;
    // Try several nearby cells, favouring upward and sideways, so a ball
    // wading through lava or water pushes the liquid aside instead of
    // deleting it; only absorb the cell when truly hemmed in.
    for (let attempt = 0; attempt < 8; attempt++) {
      const nx = x + Math.floor(Math.random() * 5) - 2 + (b.vx > 0 ? 1 : -1);
      const ny = y - Math.floor(Math.random() * 3) - 1;
      if (grid.isEmpty(nx, ny)) {
        grid.set(nx, ny, id);
        grid.set(x, y, EMPTY);
        return;
      }
    }
    // Nowhere to go: the material is absorbed under the ball.
    grid.set(x, y, EMPTY);
  }

  collidePair(a, b) {
    const dx = b.x - a.x, dy = b.y - a.y;
    const d = Math.hypot(dx, dy);
    const min = a.r + b.r;
    if (d === 0 || d >= min) return;
    const nx = dx / d, ny = dy / d;
    const overlap = (min - d) / 2;
    const totalMass = a.density + b.density;
    a.x -= nx * overlap * (b.density / totalMass) * 2 * 0.5;
    a.y -= ny * overlap * (b.density / totalMass) * 2 * 0.5;
    b.x += nx * overlap * (a.density / totalMass) * 2 * 0.5;
    b.y += ny * overlap * (a.density / totalMass) * 2 * 0.5;
    const rvx = b.vx - a.vx, rvy = b.vy - a.vy;
    const vn = rvx * nx + rvy * ny;
    if (vn < 0) {
      const e = Math.min(a.restitution, b.restitution);
      const impulse = (-(1 + e) * vn) / (1 / a.density + 1 / b.density);
      a.vx -= impulse * nx / a.density; a.vy -= impulse * ny / a.density;
      b.vx += impulse * nx / b.density; b.vy += impulse * ny / b.density;
    }
  }

  impact(b) {
    b.impacted = true;
  }

  detonate(b, world) {
    b.alive = false;
    const gx = Math.round(b.x), gy = Math.round(b.y);
    this.grid.blast(gx, gy, 13, Math.random);
    world.events.push({ type: 'explosion', x: gx, y: gy, r: 13, big: true });
    // Shockwave throws the other balls.
    for (const other of this.list) {
      if (other === b) continue;
      const dx = other.x - b.x, dy = other.y - b.y;
      const d = Math.hypot(dx, dy) || 1;
      if (d < 40) {
        other.vx += (dx / d) * (40 - d) * 0.35;
        other.vy += (dy / d) * (40 - d) * 0.35 - 2;
      }
    }
  }

  stepDebris(world) {
    const grid = this.grid;
    const g = world.gravity * 0.28;
    for (const p of this.debris) {
      p.vy += g;
      p.vx *= 0.99; p.vy *= 0.995;
      p.x += p.vx * 0.16;
      p.y += p.vy * 0.16;
      p.life--;
      const cx = Math.floor(p.x), cy = Math.floor(p.y);
      if (p.x < 0 || p.x >= grid.w) { p.vx *= -0.5; p.x = Math.max(0, Math.min(grid.w - 0.01, p.x)); }
      if (p.y < 0) { p.vy = Math.abs(p.vy) * 0.4; p.y = 0; }
      if (p.y >= grid.h - 1) {
        p.y = grid.h - 1.01;
        if (Math.abs(p.vy) > 1) { p.vy *= -0.35; p.vx *= 0.7; }
        else p.vy = 0;
      }
      if (grid.inBounds(cx, cy)) {
        const id = grid.cell[grid.idx(cx, cy)];
        if (id !== EMPTY && isSolidForBall(id)) {
          // Landed on solid ground: settle back into the grid when slow.
          if (Math.abs(p.vx) + Math.abs(p.vy) < 1.2 || p.life <= 0) {
            if (grid.isEmpty(cx, cy - 1)) grid.set(cx, cy - 1, p.mat);
            p.life = 0;
          } else {
            p.vy *= -0.3; p.vx *= 0.7;
          }
        }
      }
    }
    this.debris = this.debris.filter((p) => p.life > 0);
  }
}
