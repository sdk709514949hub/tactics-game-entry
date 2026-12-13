// Enemy brain. Each raider scores every tile it can reach against every
// banner it could strike from there: expected damage, a fat bonus for a
// kill, a preference for wounded and valuable targets, a penalty for the
// counterattack it would eat, and a small love of cover. If nothing is in
// reach it advances on the nearest banner, ending in cover if it can.
// The knight's Shield Wall genuinely taunts: raiders prefer him.

import { manhattan, terrainAt } from './terrain.js';
import { reachableTiles } from './pathfinding.js';
import { canHit, forecast } from './combat.js';
import { abilityOf, alive, effectiveDef } from './units.js';

const TARGET_VALUE = { cleric: 14, mage: 12, archer: 9, knight: 4 };

function scoreStrike(map, foe, dest, target) {
  const ghost = { ...foe, x: dest.x, y: dest.y };
  const f = forecast(map, ghost, target);
  let score = (f.damage * f.hit) / 10;
  if (f.lethal) score += 60;
  score += (1 - target.hp / target.maxHp) * 26;          // finish the wounded
  score += TARGET_VALUE[target.classId] ?? 6;            // hunt the healers
  if (target.statuses.shieldwall) score += 30;           // taunted
  if (f.counter) score -= (f.counter.damage * f.counter.hit) / 14;
  score += terrainAt(map, dest.x, dest.y).cover / 6;     // end in cover
  if (foe.classId === 'mage') score += 4;
  return score;
}

function abilityPlan(map, units, foe, reach) {
  const ability = abilityOf(foe);
  if (foe.cooldown > 0) return null;
  const banners = units.filter((u) => alive(u) && u.side === 'ally');

  if (ability.id === 'quake') {
    let best = null;
    for (const dest of reach.values()) {
      const adjacent = banners.filter((b) => manhattan(dest.x, dest.y, b.x, b.y) === 1);
      const score = adjacent.length * 22 + adjacent.filter((b) => b.hp <= 6).length * 40;
      if (adjacent.length >= 2 && (!best || score > best.score)) {
        best = { kind: 'ability', dest, targets: adjacent, score };
      }
    }
    return best;
  }
  if (ability.id === 'hex' || ability.id === 'hamstring') {
    let best = null;
    for (const dest of reach.values()) {
      for (const target of banners) {
        const d = manhattan(dest.x, dest.y, target.x, target.y);
        if (d < ability.range[0] || d > ability.range[1]) continue;
        if (ability.id === 'hex' && (target.statuses.withered || effectiveDef(target) < 2)) continue;
        if (ability.id === 'hamstring' && target.statuses.slowed) continue;
        const score = ability.id === 'hex'
          ? 30 + effectiveDef(target) * 7
          : 26 + (target.classId === 'knight' ? 14 : 0);
        if (!best || score > best.score) best = { kind: 'ability', dest, target, score };
      }
    }
    return best;
  }
  return null; // frenzy is folded into the attack plan below
}

// Plan one foe's whole activation. Pure: reads state, returns an order.
export function planFoe(map, units, foe, rng) {
  const reach = reachableTiles(map, units, foe);
  const banners = units.filter((u) => alive(u) && u.side === 'ally');
  if (!banners.length) return { kind: 'wait', dest: reach.get(`${foe.x},${foe.y}`) };

  let best = abilityPlan(map, units, foe, reach);

  for (const dest of reach.values()) {
    for (const target of banners) {
      if (!canHit(map, foe, target, dest.x, dest.y)) continue;
      let score = scoreStrike(map, foe, dest, target) + rng.next() * 2;
      const useFrenzy = foe.classId === 'raider' && foe.cooldown === 0 && score > 18;
      if (useFrenzy) score += 9;
      if (!best || score > best.score) {
        best = { kind: 'attack', dest, target, score, frenzy: useFrenzy };
      }
    }
  }
  if (best) return best;

  // Nothing in reach: close the distance, preferring cover and keeping
  // ranged units at their preferred standoff.
  let advance = null;
  for (const dest of reach.values()) {
    const nearest = Math.min(...banners.map((b) => manhattan(dest.x, dest.y, b.x, b.y)));
    let score = -nearest * 10 + terrainAt(map, dest.x, dest.y).cover / 4;
    if (foe.range[0] >= 2 && nearest < 2) score -= 25; // slingers hate melee
    if (!advance || score > advance.score) advance = { kind: 'advance', dest, score };
  }
  return advance;
}

// Order foes act in: hexers soften first, brutes last.
export function foeOrder(units) {
  const rank = { hexer: 0, slinger: 1, raider: 2, brute: 3 };
  return units
    .filter((u) => alive(u) && u.side === 'foe')
    .sort((a, b) => (rank[a.classId] - rank[b.classId]) || (b.speed - a.speed));
}
