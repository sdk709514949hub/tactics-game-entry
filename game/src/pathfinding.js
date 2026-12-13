// Movement: Dijkstra over terrain costs. You may pass through allies,
// never through enemies, and you may not end on an occupied tile —
// the rule that makes a knight on a bridge a wall.

import { key, neighbours, passable, terrainAt } from './terrain.js';
import { alive, effectiveMove } from './units.js';

export function unitAt(units, x, y) {
  return units.find((u) => alive(u) && u.x === x && u.y === y) ?? null;
}

// Returns Map<key, {x, y, cost, path:[{x,y}...]}> for every tile the unit
// can end its move on, including its own tile at cost 0.
export function reachableTiles(map, units, unit) {
  const budget = effectiveMove(unit);
  const best = new Map();
  const queue = [{ x: unit.x, y: unit.y, cost: 0, path: [{ x: unit.x, y: unit.y }] }];
  best.set(key(unit.x, unit.y), queue[0]);

  while (queue.length) {
    queue.sort((a, b) => a.cost - b.cost);
    const cur = queue.shift();
    if (cur.cost > best.get(key(cur.x, cur.y)).cost) continue;
    for (const [nx, ny] of neighbours(cur.x, cur.y)) {
      if (!passable(map, nx, ny)) continue;
      const occupant = unitAt(units, nx, ny);
      if (occupant && occupant.side !== unit.side) continue; // enemies block
      const cost = cur.cost + terrainAt(map, nx, ny).cost;
      if (cost > budget) continue;
      const seen = best.get(key(nx, ny));
      if (seen && seen.cost <= cost) continue;
      const node = { x: nx, y: ny, cost, path: [...cur.path, { x: nx, y: ny }] };
      best.set(key(nx, ny), node);
      queue.push(node);
    }
  }

  // Strip tiles another living unit is standing on (start tile stays).
  for (const [k, node] of [...best]) {
    const occupant = unitAt(units, node.x, node.y);
    if (occupant && occupant !== unit) best.delete(k);
  }
  return best;
}

// Tiles a unit could attack from a given square, ignoring who stands
// there: the red fringe shown while a move is being chosen.
export function attackRing(x, y, range) {
  const tiles = [];
  for (let dx = -range[1]; dx <= range[1]; dx++) {
    for (let dy = -range[1]; dy <= range[1]; dy++) {
      const d = Math.abs(dx) + Math.abs(dy);
      if (d >= range[0] && d <= range[1]) tiles.push({ x: x + dx, y: y + dy });
    }
  }
  return tiles;
}
