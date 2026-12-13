// Combat maths. One function, forecast(), feeds both the damage preview
// the player reads before confirming and the roll that resolves the blow,
// so the numbers on screen are always the numbers in the dice.

import { manhattan, terrainAt } from './terrain.js';
import { alive, classOf, effectiveAtk, effectiveDef } from './units.js';

export function rangeFor(map, unit) {
  const [lo, hi] = unit.range;
  // A longbow on high ground reaches one tile further.
  const bonus = unit.classId === 'archer' && terrainAt(map, unit.x, unit.y).high ? 1 : 0;
  return [lo, hi + bonus];
}

export function canHit(map, attacker, defender, fromX = attacker.x, fromY = attacker.y) {
  const [lo, hi] = rangeFor(map, { ...attacker, x: fromX, y: fromY });
  const d = manhattan(fromX, fromY, defender.x, defender.y);
  return d >= lo && d <= hi;
}

// Why a shot is hard, in words the log and preview can quote.
export function forecast(map, attacker, defender, opts = {}) {
  const ground = terrainAt(map, defender.x, defender.y);
  const pierce = opts.pierce ?? false;
  let hit = 88;
  const notes = [];
  if (!pierce && ground.cover > 0) { hit -= ground.cover; notes.push(`${ground.name} cover`); }
  if (!pierce && ground.cover < 0) { hit -= ground.cover; notes.push('exposed in the shallows'); }
  if (terrainAt(map, attacker.x, attacker.y).high && !ground.high) { hit += 10; notes.push('high ground'); }
  if (attacker.classId === 'mage') { hit += 6; notes.push('ember seeks flesh'); }
  hit = Math.max(35, Math.min(100, hit));

  const raw = effectiveAtk(attacker) + (opts.bonus ?? 0);
  const damage = Math.max(1, raw - (pierce ? 0 : effectiveDef(defender)));

  let counter = null;
  if (!opts.noCounter && alive(defender) && canHit(map, defender, attacker)) {
    const cGround = terrainAt(map, attacker.x, attacker.y);
    let cHit = 88 - Math.max(0, cGround.cover);
    if (terrainAt(map, defender.x, defender.y).high && !cGround.high) cHit += 10;
    counter = {
      hit: Math.max(35, Math.min(100, cHit)),
      damage: Math.max(1, effectiveAtk(defender) - effectiveDef(attacker)),
    };
  }
  return { hit, damage, notes, counter, lethal: damage >= defender.hp };
}

// Resolve one strike. Returns a report the caller animates and logs.
export function strike(map, rng, attacker, defender, opts = {}) {
  const f = forecast(map, attacker, defender, opts);
  const roll = rng.int(1, 100);
  const hit = roll <= f.hit;
  let dealt = 0;
  if (hit) {
    dealt = f.damage + rng.int(0, 2); // a little variance, preview shows the floor
    defender.hp = Math.max(0, defender.hp - dealt);
    defender.flash = 1;
  }
  return { ...f, roll, hit, dealt, killed: hit && defender.hp <= 0 };
}

// The mage's normal attack splashes: neighbours of the target take half.
export function splashTargets(units, defender, attacker) {
  if (attacker.classId !== 'mage') return [];
  return units.filter((u) => alive(u) && u !== defender && u.side !== attacker.side
    && manhattan(u.x, u.y, defender.x, defender.y) === 1);
}
