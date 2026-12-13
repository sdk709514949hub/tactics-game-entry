// Unit classes. The banner company fields four specialists who cover each
// other's weaknesses; the raiders answer with numbers, bulk and one hexer.
// Range is [min, max] in tiles (Manhattan). Every class carries exactly
// one ability on a cooldown, so a turn is move + attack-or-ability.

export const CLASSES = {
  // ---- the banner company (player) ----
  knight: {
    name: 'Knight', side: 'ally', hp: 32, move: 4, atk: 11, def: 4, range: [1, 1], speed: 6,
    weapon: 'longsword', blurb: 'Armoured anchor of the line.',
    ability: { id: 'shieldwall', name: 'Shield Wall', cooldown: 3, target: 'self',
      text: 'Brace: +5 defence and draw enemy attacks until next turn.' },
  },
  archer: {
    name: 'Archer', side: 'ally', hp: 20, move: 4, atk: 10, def: 1, range: [2, 3], speed: 8,
    weapon: 'longbow', blurb: 'Kills from the treeline; helpless up close.',
    ability: { id: 'volley', name: 'Piercing Volley', cooldown: 3, target: 'enemy', range: [2, 4],
      text: 'A shot that ignores cover and defence.' },
  },
  mage: {
    name: 'Ember Mage', side: 'ally', hp: 20, move: 3, atk: 13, def: 0, range: [1, 2], speed: 5,
    weapon: 'ember staff', blurb: 'Glass cannon. Splashes fire onto neighbours.',
    ability: { id: 'nova', name: 'Ember Nova', cooldown: 4, target: 'tile', range: [1, 3],
      text: 'Blast a 3×3 patch for 8 fire damage, friend or foe.' },
  },
  cleric: {
    name: 'Cleric', side: 'ally', hp: 22, move: 4, atk: 8, def: 2, range: [1, 2], speed: 7,
    weapon: 'sun mace', blurb: 'Keeps the company standing.',
    ability: { id: 'mend', name: 'Mend', cooldown: 2, target: 'ally', range: [0, 3],
      text: 'Restore 12 HP to an ally (or herself).' },
  },

  // ---- the reef raiders (enemy) ----
  raider: {
    name: 'Raider', side: 'foe', hp: 20, move: 5, atk: 9, def: 1, range: [1, 1], speed: 7,
    weapon: 'boarding axe', blurb: 'Fast, reckless, first through the gap.',
    ability: { id: 'frenzy', name: 'Frenzy', cooldown: 3, target: 'self',
      text: '+4 attack this turn, -2 defence.' },
  },
  slinger: {
    name: 'Slinger', side: 'foe', hp: 16, move: 4, atk: 9, def: 0, range: [2, 3], speed: 8,
    weapon: 'lead sling', blurb: 'Picks at your wounded from the back rank.',
    ability: { id: 'hamstring', name: 'Hamstring', cooldown: 3, target: 'enemy', range: [2, 3],
      text: 'Damage and -2 movement next turn.' },
  },
  brute: {
    name: 'Brute', side: 'foe', hp: 32, move: 3, atk: 13, def: 3, range: [1, 1], speed: 3,
    weapon: 'anchor maul', blurb: 'A walking siege engine. Do not trade blows.',
    ability: { id: 'quake', name: 'Quake Slam', cooldown: 4, target: 'self',
      text: '6 damage to every adjacent enemy.' },
  },
  hexer: {
    name: 'Hexer', side: 'foe', hp: 16, move: 3, atk: 11, def: 0, range: [1, 2], speed: 6,
    weapon: 'tide hex', blurb: 'Curses armour away before the axes land.',
    ability: { id: 'hex', name: 'Wither', cooldown: 3, target: 'enemy', range: [1, 3],
      text: 'Target loses 3 defence for 2 turns.' },
  },
};

let nextId = 1;

export function makeUnit(classId, name, x, y, boosts = {}) {
  const c = CLASSES[classId];
  const maxHp = c.hp + (boosts.hp ?? 0);
  return {
    id: nextId++, classId, name, side: c.side, x, y,
    hp: maxHp, maxHp,
    move: c.move + (boosts.move ?? 0),
    atk: c.atk + (boosts.atk ?? 0),
    def: c.def + (boosts.def ?? 0),
    range: [...c.range], speed: c.speed,
    acted: false, moved: false, cooldown: 0,
    statuses: {}, // shieldwall / frenzy / slowed / withered -> turns left
    animX: x, animY: y, flash: 0, lunge: 0, lungeDx: 0, lungeDy: 0,
  };
}

export const alive = (u) => u.hp > 0;
export const classOf = (u) => CLASSES[u.classId];
export const abilityOf = (u) => CLASSES[u.classId].ability;

export function effectiveDef(u) {
  let d = u.def;
  if (u.statuses.shieldwall) d += 5;
  if (u.statuses.frenzy) d -= 2;
  if (u.statuses.withered) d -= 3;
  return Math.max(0, d);
}

export function effectiveAtk(u) {
  return u.atk + (u.statuses.frenzy ? 4 : 0);
}

export function effectiveMove(u) {
  return Math.max(1, u.move - (u.statuses.slowed ? 2 : 0));
}
