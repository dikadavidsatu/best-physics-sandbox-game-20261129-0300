// Neighbour reactions for Fallforge: what happens when two materials touch.
// Called once per cell per step from grid.js, so every check here is a cheap
// neighbour scan with a small probability — a pile of gunpowder still goes up
// in a chain, but the sim never blows its whole budget on one frame.
//
// The rules, in one place:
//   fire / ember / lava  -> ignite wood, oil, gunpowder, plant, seed
//   lava + water          -> stone + steam (both cells change)
//   lava + ice / snow     -> water
//   fire + water          -> steam (the water boils away)
//   acid                  -> eats stone, metal, glass, wood, a little at a time
//   heat                  -> melts ice and snow into water
//   seed + water          -> sprouts into a plant; plants grow upward when wet
//   salt + water          -> the salt dissolves
//   gunpowder + heat      -> explodes, and the blast can set off its neighbours

import { BY_ID } from './materials.js';

const FLAMMABLE = new Set([3, 12, 20, 21, 22]); // wood, oil, gunpowder, seed, plant
const ACID_FOOD = new Set([2, 3, 4, 5]);         // stone, wood, glass, metal
const HOT = new Set([13, 15, 18]);               // lava, fire, ember

/** The eight neighbours of (x, y) that are inside the grid, as [x, y, id]. */
function neighbours(grid, x, y) {
  const out = [];
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      const nx = x + dx, ny = y + dy;
      if (grid.inBounds(nx, ny)) out.push([nx, ny, grid.cell[grid.idx(nx, ny)]]);
    }
  }
  return out;
}

function randomNeighbour(grid, x, y, rng) {
  const dx = Math.floor(rng() * 3) - 1;
  const dy = Math.floor(rng() * 3) - 1;
  if (dx === 0 && dy === 0) return null;
  const nx = x + dx, ny = y + dy;
  if (!grid.inBounds(nx, ny)) return null;
  return [nx, ny, grid.cell[grid.idx(nx, ny)]];
}

export function reactCell(grid, world, x, y, id, mat, rng) {
  // --- Gunpowder: any hot neighbour sets it off. ---
  if (id === 20) {
    const n = randomNeighbour(grid, x, y, rng);
    if (n && HOT.has(n[2])) {
      grid.blast(x, y, 11, rng);
      world.events.push({ type: 'explosion', x, y, r: 11 });
    }
    return;
  }

  // --- Fire: spreads, boils water, melts ice. ---
  if (id === 15) {
    if (rng() < 0.12) {
      const n = randomNeighbour(grid, x, y, rng);
      if (n) {
        const [, , nid] = n;
        if (FLAMMABLE.has(nid) && rng() < 0.55) grid.set(n[0], n[1], 15);
        else if (nid === 11 && rng() < 0.2) grid.set(n[0], n[1], 17); // boil
        else if ((nid === 6 || nid === 10) && rng() < 0.3) grid.set(n[0], n[1], 11);
      }
    }
    return;
  }

  // --- Ember: a flying spark that lights what it lands on. ---
  if (id === 18) {
    const n = randomNeighbour(grid, x, y, rng);
    if (n && FLAMMABLE.has(n[2]) && rng() < 0.25) grid.set(n[0], n[1], 15);
    return;
  }

  // --- Lava: the hottest thing in the sandbox. ---
  if (id === 13) {
    if (rng() < 0.25) {
      const n = randomNeighbour(grid, x, y, rng);
      if (n) {
        const [nx, ny, nid] = n;
        if (nid === 11) {
          grid.set(nx, ny, 2);            // water -> stone
          grid.set(x, y, 17);             // lava -> steam
          world.events.push({ type: 'hiss', x, y });
        } else if (nid === 6 || nid === 10) {
          grid.set(nx, ny, 11);
        } else if (FLAMMABLE.has(nid) && rng() < 0.5) {
          grid.set(nx, ny, 15);
        }
      }
    }
    return;
  }

  // --- Acid: slowly eats stone, metal, glass and wood. ---
  if (id === 14) {
    if (rng() < 0.05) {
      const n = randomNeighbour(grid, x, y, rng);
      if (n && ACID_FOOD.has(n[2])) {
        grid.set(n[0], n[1], rng() < 0.3 ? 16 : 0);
        if (rng() < 0.2) grid.set(x, y, 0); // the acid is spent
      }
    }
    return;
  }

  // --- Ice and snow: melt next to anything hot. ---
  if (id === 6 || id === 10) {
    if (rng() < 0.08) {
      const n = randomNeighbour(grid, x, y, rng);
      if (n && HOT.has(n[2])) grid.set(x, y, 11);
    }
    return;
  }

  // --- Water: boils next to fire, dissolves salt. ---
  if (id === 11) {
    if (rng() < 0.06) {
      const n = randomNeighbour(grid, x, y, rng);
      if (!n) return;
      if (n[2] === 15) grid.set(x, y, 17);
      else if (n[2] === 9) grid.set(n[0], n[1], 0); // salt dissolves
    }
    return;
  }

  // --- Oil: catches fire from any hot neighbour. ---
  if (id === 12) {
    if (rng() < 0.1) {
      const n = randomNeighbour(grid, x, y, rng);
      if (n && HOT.has(n[2])) grid.set(x, y, 15);
    }
    return;
  }

  // --- Seed: drinks nearby water and sprouts. ---
  if (id === 21) {
    if (rng() < 0.1) {
      const n = randomNeighbour(grid, x, y, rng);
      if (n && n[2] === 11) {
        grid.set(x, y, 22);
        if (rng() < 0.5) grid.set(n[0], n[1], 0); // the water is drunk
        world.events.push({ type: 'sprout', x, y });
      }
    }
    return;
  }

  // --- Plant: grows upward while water is near, burns when lit. ---
  if (id === 22) {
    if (rng() < 0.05) {
      const n = randomNeighbour(grid, x, y, rng);
      if (!n) return;
      if (n[2] === 11 && grid.isEmpty(x, y - 1) && rng() < 0.4) {
        grid.set(x, y - 1, 22);
      } else if (HOT.has(n[2]) && rng() < 0.3) {
        grid.set(x, y, 15);
      }
    }
    return;
  }

  // --- Wood: catches fire from hot neighbours. ---
  if (id === 3) {
    if (rng() < 0.06) {
      const n = randomNeighbour(grid, x, y, rng);
      if (n && HOT.has(n[2])) grid.set(x, y, 15);
    }
    return;
  }
}
