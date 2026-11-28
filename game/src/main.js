// Fallforge — the bootstrap: the world object, the game loop, mouse and
// keyboard input, save/load, and the screenshot modes (?shot=) that build a
// scene, run it forward, and raise window.__shotReady for the capture tool.
// Everything the other modules need hangs off one shared `world`.

import { Grid, GRID_W, GRID_H } from './grid.js';
import { Balls } from './balls.js';
import { Renderer } from './render.js';
import { SoundBank } from './audio.js';
import { UIManager } from './ui.js';
import { GoalTracker } from './goals.js';
import { buildScene } from './scenes.js';
import { paintDisc, eraseDisc, detonateAt, igniteAt, gust, spawnBallAt } from './tools.js';
import { PALETTE, HOTKEYS, BY_ID } from './materials.js';
import { makeRng, hashSeed } from './random.js';

const canvas = document.getElementById('game');
const params = new URLSearchParams(location.search);
const seedParam = params.get('seed');
const rng = seedParam ? makeRng(hashSeed(seedParam)) : Math.random;

const grid = new Grid();
const balls = new Balls(grid);
const renderer = new Renderer(canvas);
const sound = new SoundBank();

const world = {
  grid, balls, renderer, sound,
  rng, gravity: 1, gravityScale: 1, wind: 0, windUntil: 0, rain: 0,
  paused: false, shake: 0, destroyedTotal: 0,
  events: [], selectedMat: 7, tool: 'paint',
  brushSize: 8, brushFlow: 7, started: false, frame: 0,
};
grid.spawnDebris = (x, y, mat, vx, vy) => balls.spawnDebris(x, y, mat, vx, vy);
grid.onDestroyed = (n) => { world.destroyedTotal += n; };

const goals = new GoalTracker((goal) => {
  sound.goal();
  ui.toast(`🏆 Goal complete: ${goal.name}!`);
  document.getElementById('status').textContent = `Goal complete: ${goal.name}`;
});
world.goals = goals;

const ui = new UIManager(world, {
  soundClick: () => sound.click(),
  togglePause: () => setPaused(!world.paused),
  flipGravity: () => flipGravity(),
  shake: () => shakeWorld(),
  save: () => saveGame(),
  load: () => loadGame(),
  clear: () => clearWorld(),
  toggleSound: () => toggleSound(),
  play: () => startPlaying(),
  buildScene: (id) => {
    buildScene(grid, balls, id, rng);
    goals.reset();
    ui.toast(`Built the ${id} scene — now break it, or play with it.`);
    sound.pop();
  },
});
world.ui = ui;

function setPaused(paused) {
  world.paused = paused;
  ui.setPaused(paused);
}

function flipGravity() {
  world.gravity *= -1;
  ui.setGravityFlipped(world.gravity < 0);
  ui.toast(world.gravity < 0 ? '🙃 Gravity flipped — everything falls up!' : '🌍 Gravity is normal again.');
  sound.pop();
}

function shakeWorld() {
  world.shake = 18;
  for (let i = 0; i < 40; i++) {
    const x = Math.floor(rng() * GRID_W);
    const y = GRID_H - 2 - Math.floor(rng() * 20);
    if (grid.cell[grid.idx(x, y)] !== 0) grid.set(x, y, 0);
  }
  // Loosen powder piles so they slump.
  for (let n = 0; n < 300; n++) {
    const x = Math.floor(rng() * GRID_W);
    const y = Math.floor(rng() * GRID_H);
    const id = grid.cell[grid.idx(x, y)];
    if (id === 7 || id === 8 || id === 19) grid.set(x, y, 0);
  }
  sound.thud(1);
}

function toggleSound() {
  const muted = sound.toggleMute();
  ui.setMuted(muted);
  ui.toast(muted ? '🔇 Sound off' : '🔊 Sound on');
}

function clearWorld() {
  grid.clear();
  balls.clear();
  world.destroyedTotal = 0;
  goals.reset();
  ui.toast('🧹 Sandbox cleared — a blank canvas.');
}

function saveGame() {
  try {
    const data = {
      version: 1,
      grid: grid.serialize(),
      balls: balls.list.map((b) => ({ x: b.x, y: b.y, vx: b.vx, vy: b.vy, kind: b.kind })),
      gravity: world.gravity,
      wind: world.wind,
    };
    localStorage.setItem('fallforge-save-v1', JSON.stringify(data));
    ui.toast('💾 Scene saved in this browser.');
    sound.pop();
  } catch (err) {
    ui.toast('Could not save: ' + err.message);
  }
}

function loadGame() {
  try {
    const raw = localStorage.getItem('fallforge-save-v1');
    if (!raw) { ui.toast('No saved scene yet — press Save first.'); return; }
    const data = JSON.parse(raw);
    grid.deserialize(data.grid || '');
    balls.clear();
    for (const b of data.balls || []) balls.spawn(b.kind, b.x, b.y, b.vx || 0, b.vy || 0);
    world.gravity = data.gravity || 1;
    world.wind = data.wind || 0;
    ui.setGravityFlipped(world.gravity < 0);
    goals.reset();
    ui.toast('📂 Saved scene loaded.');
    sound.pop();
  } catch (err) {
    ui.toast('Could not load the save: ' + err.message);
  }
}

function startPlaying() {
  document.getElementById('start-overlay').classList.add('hidden');
  world.started = true;
  sound.ensure();
  sound.pop();
}

// ---------------- input ----------------

function canvasToGrid(e) {
  const rect = canvas.getBoundingClientRect();
  const sx = canvas.width / rect.width;
  const sy = canvas.height / rect.height;
  return {
    x: Math.floor((e.clientX - rect.left) * sx / 4),
    y: Math.floor((e.clientY - rect.top) * sy / 4),
  };
}

let painting = false;
let paintingButton = 0;
let dragStart = null;

canvas.addEventListener('contextmenu', (e) => e.preventDefault());

canvas.addEventListener('pointerdown', (e) => {
  if (!world.started) return;
  sound.ensure();
  canvas.setPointerCapture(e.pointerId);
  painting = true;
  paintingButton = e.button;
  const p = canvasToGrid(e);
  dragStart = p;
  applyToolAt(p, e);
});

canvas.addEventListener('pointermove', (e) => {
  if (!painting || !world.started) return;
  const p = canvasToGrid(e);
  if (world.tool === 'wind' && dragStart) {
    gust(grid, p.x, p.y, world.brushSize + 6, p.x - dragStart.x, p.y - dragStart.y, world);
    dragStart = p;
    return;
  }
  if (world.tool === 'paint' || world.tool === 'eraser') applyToolAt(p, e);
});

canvas.addEventListener('pointerup', () => { painting = false; dragStart = null; });
canvas.addEventListener('pointercancel', () => { painting = false; dragStart = null; });

function applyToolAt(p, e) {
  const r = world.brushSize;
  if (e && e.button === 2) { eraseDisc(grid, p.x, p.y, r); return; }
  switch (world.tool) {
    case 'paint':
      paintDisc(grid, p.x, p.y, r, world.selectedMat, world.brushFlow, rng);
      break;
    case 'eraser':
      eraseDisc(grid, p.x, p.y, r);
      break;
    case 'ball-rubber': spawnBallAt(balls, 'rubber', p.x, p.y, rng); sound.pop(); painting = false; break;
    case 'ball-steel': spawnBallAt(balls, 'steel', p.x, p.y, rng); sound.thud(0.7); painting = false; break;
    case 'ball-bomb': spawnBallAt(balls, 'bomb', p.x, p.y, rng); sound.pop(); painting = false; break;
    case 'bomb': detonateAt(world, p.x, p.y, 13); sound.boom(true); painting = false; break;
    case 'spark': igniteAt(grid, p.x, p.y, rng); sound.pop(); painting = false; break;
    case 'wind': break; // handled by the drag in pointermove
    default: break;
  }
}

canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  world.brushSize = Math.max(1, Math.min(40, world.brushSize + (e.deltaY < 0 ? 2 : -2)));
  const slider = document.getElementById('brush-size');
  if (slider) slider.value = world.brushSize;
  ui.updateSelectionReadout();
}, { passive: false });

window.addEventListener('keydown', (e) => {
  if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
  const k = e.key.toLowerCase();
  const hot = HOTKEYS.indexOf(k);
  if (hot !== -1 && hot < PALETTE.length) { ui.selectMaterial(PALETTE[hot].id); return; }
  if (k === ' ') { e.preventDefault(); setPaused(!world.paused); }
  else if (k === 'b') ui.selectTool('ball-rubber');
  else if (k === 'x') ui.selectTool('bomb');
  else if (k === 'e') ui.selectTool('eraser');
  else if (k === 'w') ui.selectTool('wind');
  else if (k === 'g') flipGravity();
  else if (k === 's') saveGame();
  else if (k === 'l') loadGame();
  else if (k === 'c') clearWorld();
  else if (k === 'm') toggleSound();
  else if (k === 'h') document.getElementById('help-overlay').classList.toggle('hidden');
});

// ---------------- events from the simulation ----------------

function consumeEvents() {
  const all = world.events.splice(0).concat(grid.events.splice(0));
  for (const ev of all) {
    if (ev.type === 'explosion') {
      world.shake = Math.max(world.shake, ev.big ? 22 : 12);
      sound.boom(ev.big);
    } else if (ev.type === 'hiss') {
      sound.hiss();
    } else if (ev.type === 'sprout') {
      sound.sprout();
    }
  }
  for (const b of balls.list) {
    if (b.impacted) {
      b.impacted = false;
      sound.thud(0.6);
    }
  }
}

// ---------------- screenshot modes ----------------

/** Build a scene, run it forward, and signal the capture tool. */
function runShotMode(shot) {
  world.started = true;
  document.getElementById('start-overlay').classList.add('hidden');
  const steps = {
    start: ['garden', 70, null],
    play: ['tower', 28, 'blast'],
    build: ['bridge', 40, null],
    fire: ['volcano', 55, null],
    end: ['castle', 30, 'blast'],
  }[shot] || ['tower', 60, null];
  const [scene, n, extra] = steps;
  buildScene(grid, balls, scene, rng);
  if (scene === 'volcano') {
    // Crack the crater open so the eruption reads at a glance.
    detonateAt(world, 160, 116, 11);
  }
  if (extra === 'blast') {
    // Set the structure off mid-collapse: a charge at its heart, then let
    // the debris fly for only a few dozen steps before the screenshot, so
    // the wreckage is still in the air and the fire still burning.
    const charge = scene === 'tower' ? [160, 171, 12] : [160, 166, 12];
    detonateAt(world, charge[0], charge[1], charge[2]);
    balls.spawn('rubber', 110, 42, 2.2, 0.5);
    balls.spawn('steel', 210, 30, -1.6, 0.8);
  }
  for (let i = 0; i < n; i++) {
    grid.step(world);
    balls.step(world);
  }
  goals.update(world);
  renderer.render(world, world.frame);
  window.__shotReady = true;
  window.__shotInfo = { shot, scene, steps: n };
}

// ---------------- main loop ----------------

let lastFpsTime = performance.now();
let frames = 0;
let fps = 60;

function loop(now) {
  requestAnimationFrame(loop);
  frames++;
  if (now - lastFpsTime >= 500) {
    fps = Math.round((frames * 1000) / (now - lastFpsTime));
    frames = 0;
    lastFpsTime = now;
    const hot = grid.countAny([13, 15, 18]);
    const tempC = Math.round(20 + Math.min(900, hot) / 12);
    ui.updateStats(fps, tempC);
    ui.updateGoals();
  }
  if (world.windUntil && performance.now() > world.windUntil) {
    world.wind = 0;
    world.windUntil = 0;
    const slider = document.getElementById('wind');
    if (slider) slider.value = 0;
  }
  if (!world.paused) {
    grid.step(world);
    balls.step(world);
    goals.update(world);
    consumeEvents();
    world.frame++;
  }
  renderer.render(world, world.frame);
}

// ---------------- boot ----------------

const shot = params.get('shot');
if (shot) {
  runShotMode(shot);
} else {
  // A welcoming first scene behind the start overlay.
  buildScene(grid, balls, 'garden', rng);
}
ui.selectTool('paint');
ui.selectMaterial(7);
requestAnimationFrame(loop);
window.__fallforge = world;
