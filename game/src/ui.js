// The interface for Fallforge: the material palette, the tool buttons, the
// scene list, the sliders, the goal chips and the toasts. It builds its
// buttons from the same tables the simulation uses, so the toolbar can never
// drift out of sync with the game, and it writes every choice back into the
// shared world object main.js owns.

import { PALETTE, HOTKEYS, BY_ID } from './materials.js';
import { SCENES } from './scenes.js';
import { GOALS } from './goals.js';

export const TOOLS = [
  { id: 'paint', name: '🖌️ Brush', hint: 'Paint the selected material' },
  { id: 'ball-rubber', name: '🔴 Rubber Ball', hint: 'Drop a bouncy ball — click to toss one in' },
  { id: 'ball-steel', name: '⚫ Steel Ball', hint: 'Drop a heavy wrecking ball' },
  { id: 'ball-bomb', name: '💣 Bomb Ball', hint: 'Drop a bomb — it blows up on impact or when its fuse runs out' },
  { id: 'bomb', name: '💥 Detonate', hint: 'Click anywhere to set off an explosion' },
  { id: 'eraser', name: '🧽 Eraser', hint: 'Erase cells (right-drag works too)' },
  { id: 'wind', name: '💨 Wind Gust', hint: 'Drag to shove smoke, fire and powder sideways' },
  { id: 'spark', name: '✨ Spark', hint: 'Light a spark — fire spreads from here' },
];

export class UIManager {
  constructor(world, hooks) {
    this.world = world;
    this.hooks = hooks;
    this.toastTimer = null;
    this.buildPalette();
    this.buildTools();
    this.buildScenes();
    this.wireTopbar();
    this.wireSliders();
    this.updateSelectionReadout();
  }

  $(id) { return document.getElementById(id); }

  buildPalette() {
    const host = this.$('materials');
    host.innerHTML = '';
    PALETTE.forEach((mat, i) => {
      const btn = document.createElement('button');
      btn.className = 'mat';
      btn.dataset.mat = mat.id;
      btn.title = `${mat.name} — ${mat.kind}`;
      const chip = document.createElement('span');
      chip.className = 'chip';
      chip.style.background = `rgb(${mat.colors[0][0]},${mat.colors[0][1]},${mat.colors[0][2]})`;
      btn.appendChild(chip);
      btn.appendChild(document.createTextNode(mat.name));
      if (i < HOTKEYS.length) {
        const key = document.createElement('span');
        key.className = 'key';
        key.textContent = HOTKEYS[i];
        btn.appendChild(key);
      }
      btn.addEventListener('click', () => this.selectMaterial(mat.id));
      host.appendChild(btn);
    });
  }

  buildTools() {
    const host = this.$('tools');
    host.innerHTML = '';
    for (const tool of TOOLS) {
      const btn = document.createElement('button');
      btn.className = 'tool';
      btn.dataset.tool = tool.id;
      btn.textContent = tool.name;
      btn.title = tool.hint;
      btn.addEventListener('click', () => this.selectTool(tool.id));
      host.appendChild(btn);
    }
  }

  buildScenes() {
    const host = this.$('scenes');
    host.innerHTML = '';
    for (const scene of SCENES) {
      const btn = document.createElement('button');
      btn.className = 'scene';
      btn.textContent = scene.name;
      const small = document.createElement('small');
      small.textContent = scene.blurb;
      btn.appendChild(small);
      btn.title = scene.blurb;
      btn.addEventListener('click', () => this.hooks.buildScene(scene.id));
      host.appendChild(btn);
    }
  }

  wireTopbar() {
    this.$('btn-pause').addEventListener('click', () => this.hooks.togglePause());
    this.$('btn-gravity').addEventListener('click', () => this.hooks.flipGravity());
    this.$('btn-shake').addEventListener('click', () => this.hooks.shake());
    this.$('btn-save').addEventListener('click', () => this.hooks.save());
    this.$('btn-load').addEventListener('click', () => this.hooks.load());
    this.$('btn-clear').addEventListener('click', () => this.hooks.clear());
    this.$('btn-sound').addEventListener('click', () => this.hooks.toggleSound());
    this.$('btn-help').addEventListener('click', () => this.$('help-overlay').classList.remove('hidden'));
    this.$('btn-close-help').addEventListener('click', () => this.$('help-overlay').classList.add('hidden'));
    this.$('btn-play').addEventListener('click', () => this.hooks.play());
  }

  wireSliders() {
    const world = this.world;
    this.$('brush-size').addEventListener('input', (e) => { world.brushSize = Number(e.target.value); });
    this.$('brush-flow').addEventListener('input', (e) => { world.brushFlow = Number(e.target.value); });
    this.$('gravity').addEventListener('input', (e) => { world.gravityScale = Number(e.target.value) / 100; });
    this.$('wind').addEventListener('input', (e) => { world.wind = Number(e.target.value); world.windUntil = 0; });
    this.$('rain').addEventListener('input', (e) => { world.rain = Number(e.target.value); });
  }

  selectMaterial(id) {
    this.world.selectedMat = id;
    this.selectTool('paint');
    this.updateSelectionReadout();
    this.hooks.soundClick();
  }

  selectTool(id) {
    this.world.tool = id;
    document.querySelectorAll('#tools .tool').forEach((b) => {
      b.classList.toggle('sel', b.dataset.tool === id);
    });
    this.updateSelectionReadout();
    this.hooks.soundClick();
  }

  updateSelectionReadout() {
    const world = this.world;
    document.querySelectorAll('#materials .mat').forEach((b) => {
      b.classList.toggle('sel', Number(b.dataset.mat) === world.selectedMat && world.tool === 'paint');
    });
    const tool = TOOLS.find((t) => t.id === world.tool);
    const mat = BY_ID.get(world.selectedMat);
    const read = this.$('selread');
    if (world.tool === 'paint') read.textContent = `${mat.name} · brush ${world.brushSize}`;
    else read.textContent = tool ? tool.name : world.tool;
    const hint = this.$('hint');
    if (world.tool === 'paint') hint.textContent = `Painting ${mat.name} — drag to pour · right-drag erases · scroll resizes the brush`;
    else if (tool) hint.textContent = tool.hint;
  }

  setPaused(paused) {
    this.$('btn-pause').textContent = paused ? '▶ Resume' : '⏸ Pause';
    this.$('btn-pause').classList.toggle('on', paused);
  }

  setMuted(muted) {
    this.$('btn-sound').textContent = muted ? '🔇 Muted' : '🔊 Sound';
  }

  setGravityFlipped(flipped) {
    this.$('btn-gravity').classList.toggle('on', flipped);
  }

  toast(msg, ms = 2600) {
    const el = this.$('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => el.classList.remove('show'), ms);
  }

  updateGoals() {
    for (const g of GOALS) {
      const el = this.$(`goal-${g.id}`);
      if (!el) continue;
      const done = this.world.goals.done[g.id];
      const value = Math.min(this.world.goals.progress[g.id], g.target);
      el.classList.toggle('done', done);
      const bar = el.querySelector('.bar i');
      if (bar) bar.style.width = `${Math.round((value / g.target) * 100)}%`;
      const count = el.querySelector('b');
      if (count) count.textContent = done ? '✓ done' : `${value}/${g.target}`;
    }
  }

  updateStats(fps, tempC) {
    this.$('stat-fps').textContent = fps;
    this.$('stat-cells').textContent = this.world.grid.countAny([7, 8, 9, 10, 11, 12, 13, 14, 19, 20, 21, 23]).toLocaleString('en-US');
    this.$('stat-balls').textContent = this.world.balls.list.length;
    this.$('stat-temp').textContent = `${tempC}°C`;
  }
}
