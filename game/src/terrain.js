// Terrain table: what each kind of ground costs to cross and how it
// protects (or exposes) the unit standing on it. Maps are drawn with the
// single-letter codes below, so a battlefield reads like a sketch.

export const TERRAIN = {
  '.': { name: 'Meadow',    cost: 1,        cover: 0,  note: 'Open ground. No cover.' },
  ',': { name: 'Road',      cost: 1,        cover: 0,  note: 'Packed earth. Fast, exposed.' },
  'f': { name: 'Pinewood',  cost: 2,        cover: 20, note: 'Trees break sight lines: +20% evade, costs 2 to enter.' },
  'h': { name: 'Hill',      cost: 2,        cover: 10, high: true,
         note: 'High ground: +10% evade, +10% hit and +1 range for bows. Costs 2 to climb.' },
  'r': { name: 'Ruins',     cost: 2,        cover: 30, note: 'Broken walls: +30% evade, costs 2 to enter.' },
  'w': { name: 'River',     cost: Infinity, cover: 0,  note: 'Too deep to wade. Cross at a bridge or ford.' },
  'b': { name: 'Bridge',    cost: 1,        cover: 0,  note: 'A narrow crossing. Hold it and the river fights for you.' },
  's': { name: 'Shallows',  cost: 2,        cover: -10, note: 'A ford: costs 2, and you are exposed mid-stream (-10% evade).' },
  '#': { name: 'Cliff',     cost: Infinity, cover: 0,  note: 'Sheer rock. Impassable.' },
};

export const COLS = 12;
export const ROWS = 9;

export function inBounds(x, y) {
  return x >= 0 && y >= 0 && x < COLS && y < ROWS;
}

export function terrainAt(map, x, y) {
  return TERRAIN[map.rows[y][x]] ?? TERRAIN['.'];
}

export function passable(map, x, y) {
  return inBounds(x, y) && terrainAt(map, x, y).cost !== Infinity;
}

export const key = (x, y) => `${x},${y}`;
export const manhattan = (ax, ay, bx, by) => Math.abs(ax - bx) + Math.abs(ay - by);

export function neighbours(x, y) {
  return [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]].filter(([nx, ny]) => inBounds(nx, ny));
}
