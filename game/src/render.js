// The renderer for Fallforge: a painted sky background, the cellular grid
// as one scaled-up ImageData (crisp pixels, no smoothing), glowing hot
// cells, shaded balls, flying debris, and a screen shake on explosions.
// Nothing here loads anything — every pixel is drawn from the simulation.

import { BY_ID, EMPTY } from './materials.js';
import { GRID_W, GRID_H } from './grid.js';

const CELL_PX = 4; // one grid cell = 4x4 screen pixels (1280x720 canvas)

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.cellCanvas = document.createElement('canvas');
    this.cellCanvas.width = GRID_W;
    this.cellCanvas.height = GRID_H;
    this.cellCtx = this.cellCanvas.getContext('2d');
    this.image = this.cellCtx.createImageData(GRID_W, GRID_H);
    this.background = this.paintBackground(canvas.width, canvas.height);
    this.shake = 0;
  }

  /** A dusk sky with soft clouds and distant hills, painted once. */
  paintBackground(w, h) {
    const bg = document.createElement('canvas');
    bg.width = w; bg.height = h;
    const c = bg.getContext('2d');
    const sky = c.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#1b2a4a');
    sky.addColorStop(0.55, '#2c3a5e');
    sky.addColorStop(0.8, '#4a3a52');
    sky.addColorStop(1, '#2a2030');
    c.fillStyle = sky;
    c.fillRect(0, 0, w, h);
    // Stars in the upper sky.
    for (let i = 0; i < 90; i++) {
      const x = (i * 137.5) % w, y = (i * 89.3) % (h * 0.35);
      c.fillStyle = `rgba(255,255,255,${0.12 + ((i * 7) % 10) / 40})`;
      c.fillRect(x, y, 2, 2);
    }
    // A low moon.
    const moon = c.createRadialGradient(w - 150, 90, 8, w - 150, 90, 60);
    moon.addColorStop(0, 'rgba(240,236,210,0.9)');
    moon.addColorStop(0.25, 'rgba(240,236,210,0.25)');
    moon.addColorStop(1, 'rgba(240,236,210,0)');
    c.fillStyle = moon;
    c.beginPath(); c.arc(w - 150, 90, 60, 0, Math.PI * 2); c.fill();
    // Distant hills, two layers.
    c.fillStyle = '#232c42';
    c.beginPath(); c.moveTo(0, h * 0.86);
    for (let x = 0; x <= w; x += 80) c.lineTo(x, h * 0.86 - Math.sin(x * 0.004 + 1.2) * 26 - 8);
    c.lineTo(w, h); c.lineTo(0, h); c.closePath(); c.fill();
    c.fillStyle = '#1a2233';
    c.beginPath(); c.moveTo(0, h * 0.93);
    for (let x = 0; x <= w; x += 60) c.lineTo(x, h * 0.93 - Math.sin(x * 0.006 + 4.0) * 16 - 4);
    c.lineTo(w, h); c.lineTo(0, h); c.closePath(); c.fill();
    return bg;
  }

  render(world, frame) {
    const { ctx, canvas } = this;
    const grid = world.grid;
    ctx.save();
    if (world.shake > 0.3) {
      const s = world.shake;
      ctx.translate((Math.random() - 0.5) * s, (Math.random() - 0.5) * s);
      world.shake *= 0.86;
      if (world.shake < 0.3) world.shake = 0;
    }
    ctx.drawImage(this.background, 0, 0);
    this.drawGrid(grid, frame);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.cellCanvas, 0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = true;
    this.drawDebris(world);
    this.drawBalls(world, frame);
    this.drawWind(world);
    ctx.restore();
  }

  drawGrid(grid, frame) {
    const data = this.image.data;
    const cells = grid.cell;
    const shades = grid.shade;
    const flicker = (frame * 7) % 23;
    for (let i = 0; i < cells.length; i++) {
      const id = cells[i];
      const o = i * 4;
      if (id === EMPTY) { data[o + 3] = 0; continue; }
      const mat = BY_ID.get(id);
      const palette = mat.colors;
      const col = palette[shades[i] % palette.length];
      let r = col[0], g = col[1], b = col[2];
      if (mat.glows) {
        // Hot cells pulse: fire and lava breathe with the frame counter.
        const pulse = 18 + ((i * 13 + flicker) % 40);
        r = Math.min(255, r + pulse); g = Math.min(255, g + Math.floor(pulse * 0.55)); b = Math.min(255, b + Math.floor(pulse * 0.2));
      } else if (mat.kind === 'liquid' && id === 11) {
        // Water shimmers faintly.
        const shimmer = ((i * 5 + frame) % 60) < 6 ? 14 : 0;
        r += shimmer; g += shimmer; b += shimmer;
      }
      data[o] = r; data[o + 1] = g; data[o + 2] = b; data[o + 3] = 255;
    }
    this.cellCtx.putImageData(this.image, 0, 0);
  }

  drawDebris(world) {
    const { ctx } = this;
    for (const p of world.balls.debris) {
      const mat = BY_ID.get(p.mat);
      const col = mat ? mat.colors[0] : [200, 200, 200];
      ctx.fillStyle = `rgb(${col[0]},${col[1]},${col[2]})`;
      ctx.fillRect(p.x * CELL_PX - 2, p.y * CELL_PX - 2, 4, 4);
    }
  }

  drawBalls(world, frame) {
    const { ctx } = this;
    for (const b of world.balls.list) {
      const px = b.x * CELL_PX, py = b.y * CELL_PX, pr = b.r * CELL_PX;
      const kind = b.kind;
      const base = kind === 'rubber' ? [255, 93, 93] : kind === 'steel' ? [170, 180, 200] : [40, 42, 52];
      const grad = ctx.createRadialGradient(px - pr * 0.35, py - pr * 0.4, pr * 0.15, px, py, pr);
      grad.addColorStop(0, `rgb(${Math.min(255, base[0] + 70)},${Math.min(255, base[1] + 70)},${Math.min(255, base[2] + 70)})`);
      grad.addColorStop(1, `rgb(${base[0]},${base[1]},${base[2]})`);
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.arc(px, py, pr, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.45)';
      ctx.lineWidth = 2;
      ctx.stroke();
      if (kind === 'bomb') {
        // A sparking fuse, and a blinking warning as the fuse runs out.
        const blink = b.fuse < 50 ? (frame % 10 < 5 ? '#ff4040' : '#ffd23e') : '#ffd23e';
        ctx.strokeStyle = blink;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(px, py - pr);
        ctx.quadraticCurveTo(px + pr * 0.5, py - pr * 1.5, px + pr * 0.7, py - pr * 1.2);
        ctx.stroke();
        ctx.fillStyle = '#fff2a8';
        ctx.beginPath(); ctx.arc(px + pr * 0.7, py - pr * 1.2, 3 + Math.random() * 2, 0, Math.PI * 2); ctx.fill();
      } else {
        // A shine stripe so the ball reads as round at a glance.
        ctx.strokeStyle = 'rgba(255,255,255,0.35)';
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(px, py, pr * 0.62, Math.PI * 1.15, Math.PI * 1.55); ctx.stroke();
      }
    }
  }

  drawWind(world) {
    if (!world.wind) return;
    const { ctx, canvas } = this;
    const dir = Math.sign(world.wind);
    const strength = Math.min(1, Math.abs(world.wind) / 60);
    ctx.strokeStyle = `rgba(160,200,255,${0.25 + strength * 0.4})`;
    ctx.lineWidth = 2;
    for (let i = 0; i < 6; i++) {
      const y = 40 + i * 26;
      const x = ((Date.now() / 14 + i * 211) % (canvas.width + 120)) - 60;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + dir * 34, y);
      ctx.moveTo(x + dir * 34, y);
      ctx.lineTo(x + dir * 24, y - 5);
      ctx.moveTo(x + dir * 34, y);
      ctx.lineTo(x + dir * 24, y + 5);
      ctx.stroke();
    }
  }
}
