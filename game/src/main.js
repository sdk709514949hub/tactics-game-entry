// Bannerfall — game state and turn flow. The player commands four
// specialists through three battlefields; between maps they choose a
// boon. This file owns state and sequencing; maths lives in combat.js,
// enemy decisions in ai.js, drawing in render.js.

import { COLS, ROWS, inBounds, key, manhattan, terrainAt } from './terrain.js';
import { MAPS, BOONS } from './maps.js';
import { abilityOf, alive, classOf, effectiveAtk, effectiveDef, effectiveMove, makeUnit } from './units.js';
import { attackRing, reachableTiles, unitAt } from './pathfinding.js';
import { canHit, forecast, rangeFor, splashTargets, strike } from './combat.js';
import { foeOrder, planFoe } from './ai.js';
import { TILE, drawBoard, drawPortrait } from './render.js';
import { makeRng, seedFromUrl } from './rng.js';
import { setSound, sfx, soundOn } from './audio.js';

const $ = (id) => document.getElementById(id);
const canvas = $('board');
const ctx = canvas.getContext('2d');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const state = {
  seed: seedFromUrl(), rng: null, mapIndex: 0, map: null, units: [],
  phase: 'title', turn: 1, selected: null, mode: 'idle', reach: new Map(),
  highlights: { move: [], attack: [], ability: [], heal: [], path: [] },
  hover: null, cursor: null, floaters: [], busy: false,
  preview: null, undo: null, boosts: { hp: 0, atk: 0, def: 0, move: 0, cdReduce: 0 },
  carryHp: null, kills: 0, losses: 0, shot: new URLSearchParams(location.search).get('shot'),
};
state.rng = makeRng(state.seed);
$('seed-label').textContent = `seed ${state.seed}`;

// ---------------------------------------------------------------- setup
function loadMap(index, { keepHp = false } = {}) {
  state.mapIndex = index;
  state.map = MAPS[index];
  state.turn = 1;
  state.selected = null;
  state.mode = 'idle';
  state.preview = null;
  state.undo = null;
  clearHighlights();
  const allies = state.map.allies.map(([cls, name, x, y], i) => {
    const u = makeUnit(cls, name, x, y, state.boosts);
    if (keepHp && state.carryHp?.[i] != null) {
      u.hp = state.carryHp[i] <= 0 ? Math.ceil(u.maxHp / 2) : Math.min(u.maxHp, state.carryHp[i]);
    }
    return u;
  });
  const foes = state.map.foes.map(([cls, name, x, y]) => makeUnit(cls, name, x, y));
  state.units = [...allies, ...foes];
  $('map-name').textContent = state.map.name;
  $('log').innerHTML = '';
  log(`<b>${state.map.name}</b> — ${state.map.objective}.`);
  updateAll();
}

function clearHighlights() {
  state.highlights = { move: [], attack: [], ability: [], heal: [], path: [] };
}

function allies() { return state.units.filter((u) => u.side === 'ally'); }
function foes() { return state.units.filter((u) => u.side === 'foe'); }

// ------------------------------------------------------------------- ui
function log(html) {
  const li = document.createElement('li');
  li.innerHTML = html;
  const list = $('log');
  list.prepend(li);
  while (list.children.length > 9) list.lastChild.remove();
}

async function showBanner(text, enemy = false, ms = 1050) {
  const banner = $('banner');
  $('banner-text').textContent = text;
  banner.className = enemy ? 'enemy' : '';
  sfx.horn(enemy);
  await sleep(ms);
  banner.className = 'hidden';
}

function updatePhaseLabel() {
  const label = $('phase-label');
  if (state.phase === 'player') { label.textContent = 'PLAYER PHASE'; label.className = ''; }
  else if (state.phase === 'enemy') { label.textContent = 'ENEMY PHASE'; label.className = 'enemy'; }
  else { label.textContent = 'BANNERFALL'; label.className = ''; }
  $('turn-label').textContent = state.map
    ? `Turn ${state.turn} · ${state.map.objective} · Foes left ${foes().filter(alive).length}`
    : '';
  $('btn-end').disabled = state.phase !== 'player' || state.busy;
}

function updateTurnOrder() {
  const wrap = $('turn-order');
  wrap.innerHTML = '';
  const order = [...allies(), ...foeOrder(state.units)];
  for (const u of order) {
    const chip = document.createElement('div');
    chip.className = `chip ${u.side}${state.selected === u ? ' active' : ''}`
      + `${!alive(u) ? ' dead' : u.acted ? ' done' : ''}`;
    const c = document.createElement('canvas');
    c.width = 34; c.height = 34;
    drawPortrait(c, u);
    chip.append(c, document.createTextNode(alive(u) ? `${u.hp}♥` : '✝'));
    chip.title = `${u.name} the ${classOf(u).name}`;
    wrap.append(chip);
  }
}

function updateUnitCard(u) {
  drawPortrait($('unit-portrait'), u);
  if (!u) {
    $('unit-name').textContent = 'Select a unit';
    $('unit-class').textContent = 'Click a blue banner to command it';
    $('unit-hpfill').style.width = '0%';
    $('unit-hptext').textContent = '';
    $('unit-stats').innerHTML = '';
    $('unit-ability').textContent = '';
    return;
  }
  const c = classOf(u);
  $('unit-name').textContent = u.name;
  $('unit-class').textContent = `${c.name} · ${c.weapon} — ${c.blurb}`;
  const frac = Math.max(0, u.hp / u.maxHp);
  const fill = $('unit-hpfill');
  fill.style.width = `${frac * 100}%`;
  fill.className = frac <= 0.25 ? 'crit' : frac <= 0.5 ? 'low' : '';
  $('unit-hptext').textContent = `HP ${u.hp} / ${u.maxHp}`;
  const [lo, hi] = rangeFor(state.map, u);
  $('unit-stats').innerHTML = [
    ['Move', effectiveMove(u)], ['Atk', effectiveAtk(u)],
    ['Def', effectiveDef(u)], ['Range', lo === hi ? lo : `${lo}–${hi}`],
  ].map(([k, v]) => `<div><b>${v}</b>${k}</div>`).join('');
  const ab = abilityOf(u);
  $('unit-ability').innerHTML = `<b>✦ ${ab.name}</b>${u.cooldown > 0 ? ` (ready in ${u.cooldown})` : ' (ready)'} — ${ab.text}`;
}

function updateActions() {
  const u = state.selected;
  const mine = state.phase === 'player' && !state.busy && u && alive(u) && !u.acted && u.side === 'ally';
  $('act-attack').disabled = !(mine && attackTargets(u).length);
  $('act-ability').disabled = !(mine && u.cooldown === 0);
  $('act-ability').textContent = u ? `✦ ${abilityOf(u).name}` : '✦ Ability';
  $('act-wait').disabled = !mine;
  $('act-undo').disabled = !(mine && state.undo && state.undo.unit === u);
}

function updateAll() {
  updatePhaseLabel();
  updateTurnOrder();
  updateUnitCard(state.selected ?? allies().find(alive));
  updateActions();
}

function showPreview(attacker, target, opts = {}) {
  const f = forecast(state.map, attacker, target, opts);
  state.preview = { attacker, target, opts };
  const box = $('preview');
  box.classList.remove('hidden');
  const counter = f.counter
    ? `<div>Counter: <span class="hit">${f.counter.hit}%</span> for <b>${f.counter.damage}</b> dmg</div>`
    : '<div>No counterattack.</div>';
  box.innerHTML = `
    <div class="vs"><span>${attacker.name} ⚔ ${target.name}</span><span class="hit">${f.hit}% hit</span></div>
    <div>Damage <b>${f.damage}–${f.damage + 2}</b>${f.lethal ? ' <span class="kill">— lethal!</span>' : ''}
      ${f.notes.length ? `(${f.notes.join(', ')})` : ''}</div>
    ${counter}
    <button class="confirm" type="button">Confirm attack</button>`;
  box.querySelector('.confirm').addEventListener('click', () => confirmPreview());
}

function hidePreview() {
  state.preview = null;
  $('preview').classList.add('hidden');
}

// ------------------------------------------------------------- selection
function attackTargets(u) {
  return foes().filter((f) => alive(f) && canHit(state.map, u, f));
}

function select(u) {
  if (!u || !alive(u)) return;
  state.selected = u;
  hidePreview();
  sfx.select();
  if (u.side === 'ally' && !u.acted && state.phase === 'player') {
    state.mode = 'move';
    state.reach = reachableTiles(state.map, state.units, u);
    state.highlights.move = [...state.reach.values()];
    // Enemies strikeable from anywhere in the blue: mark their tiles red.
    state.highlights.attack = foes().filter((f) => alive(f)
      && [...state.reach.values()].some((t) => canHit(state.map, u, f, t.x, t.y)))
      .map((f) => ({ x: f.x, y: f.y }));
    state.highlights.ability = [];
    state.highlights.heal = [];
  } else {
    state.mode = 'inspect';
    clearHighlights();
    if (u.side === 'foe') { // show a foe's threat ring when inspected
      state.highlights.attack = attackRing(u.x, u.y, rangeFor(state.map, u))
        .filter((t) => inBounds(t.x, t.y));
    }
  }
  updateAll();
}

function deselect() {
  state.selected = null;
  state.mode = 'idle';
  clearHighlights();
  hidePreview();
  updateAll();
}

function afterAction(u) {
  u.acted = true;
  state.undo = null;
  clearHighlights();
  hidePreview();
  if (checkBattleEnd()) return;
  const next = allies().find((a) => alive(a) && !a.acted);
  if (next) select(next);
  else {
    state.selected = null;
    state.mode = 'idle';
    log('All banners have acted — <b>End Turn</b> when ready.');
    updateAll();
  }
}

// -------------------------------------------------------------- movement
async function animateMove(u, path) {
  sfx.move();
  for (const step of path.slice(1)) {
    const fromX = u.animX, fromY = u.animY;
    for (let i = 1; i <= 6; i++) {
      u.animX = fromX + ((step.x - fromX) * i) / 6;
      u.animY = fromY + ((step.y - fromY) * i) / 6;
      await sleep(26);
    }
  }
  u.x = path[path.length - 1].x;
  u.y = path[path.length - 1].y;
  u.animX = u.x; u.animY = u.y;
  u.moved = true;
}

async function moveSelectedTo(tile) {
  const u = state.selected;
  const node = state.reach.get(key(tile.x, tile.y));
  if (!node || (tile.x === u.x && tile.y === u.y)) return;
  state.busy = true;
  state.undo = { unit: u, x: u.x, y: u.y };
  clearHighlights();
  await animateMove(u, node.path);
  state.busy = false;
  state.mode = 'action';
  state.highlights.attack = attackTargets(u).map((f) => ({ x: f.x, y: f.y }));
  const ground = terrainAt(state.map, u.x, u.y);
  log(`<b>${u.name}</b> moves to ${ground.name.toLowerCase()}${ground.cover > 0 ? ` (+${ground.cover}% evade)` : ''}.`);
  updateAll();
}

// ---------------------------------------------------------------- combat
function floater(x, y, text, color, big = false) {
  state.floaters.push({ x, y, text, color, big, age: 0 });
}

async function lunge(u, target) {
  u.lungeDx = Math.sign(target.x - u.x);
  u.lungeDy = Math.sign(target.y - u.y);
  for (const v of [0.4, 0.8, 1, 0.6, 0.25, 0]) { u.lunge = v; await sleep(42); }
}

function weaponSfx(u) {
  if (u.classId === 'archer' || u.classId === 'slinger') sfx.bow();
  else if (u.classId === 'mage' || u.classId === 'hexer' || u.classId === 'cleric') sfx.spell();
  else sfx.sword();
}

async function resolveStrike(attacker, defender, opts = {}) {
  weaponSfx(attacker);
  await lunge(attacker, defender);
  const r = strike(state.map, state.rng, attacker, defender, opts);
  if (r.hit) {
    floater(defender.x, defender.y, `-${r.dealt}`, defender.side === 'ally' ? '#ff9a8a' : '#ffd23c', r.killed);
    log(`<b>${attacker.name}</b> hits <b>${defender.name}</b> for ${r.dealt}${r.notes.length ? ` despite ${r.notes.join(', ')}` : ''}.`);
    for (const extra of splashTargets(state.units, defender, attacker)) {
      const splash = Math.ceil(r.dealt / 2);
      extra.hp = Math.max(0, extra.hp - splash);
      extra.flash = 1;
      floater(extra.x, extra.y, `-${splash}`, '#ffb35e');
      log(`Ember splash scorches <b>${extra.name}</b> for ${splash}.`);
      if (!alive(extra)) await onDeath(extra);
    }
  } else {
    sfx.miss();
    floater(defender.x, defender.y, 'MISS', '#ffffff');
    log(`<b>${attacker.name}</b> misses <b>${defender.name}</b> (${r.hit}%${r.notes.length ? `, ${r.notes.join(', ')}` : ''}).`);
  }
  updateAll();
  if (r.killed) await onDeath(defender);
  return r;
}

async function onDeath(u) {
  sfx.death();
  floater(u.x, u.y, '✝', '#ffffff', true);
  log(u.side === 'foe'
    ? `<span class="good"><b>${u.name}</b> falls!</span>`
    : `<span class="bad"><b>${u.name}</b> is carried from the field!</span>`);
  if (u.side === 'foe') state.kills++; else state.losses++;
  await sleep(420);
  updateAll();
}

async function resolveAttack(attacker, defender, opts = {}) {
  const r = await resolveStrike(attacker, defender, opts);
  if (!opts.noCounter && alive(defender) && alive(attacker) && canHit(state.map, defender, attacker)) {
    await sleep(240);
    log(`<b>${defender.name}</b> counterattacks!`);
    await resolveStrike(defender, attacker, { noCounter: true });
  }
  return r;
}

async function confirmPreview() {
  if (!state.preview || state.busy) return;
  const { attacker, target, opts } = state.preview;
  hidePreview();
  state.busy = true;
  clearHighlights();
  updateAll();
  await resolveAttack(attacker, target, opts);
  state.busy = false;
  if (attacker.side === 'ally') afterAction(attacker);
  updateAll();
}

// -------------------------------------------------------------- abilities
function abilityTiles(u) {
  const ab = abilityOf(u);
  if (ab.target === 'self') return [{ x: u.x, y: u.y }];
  const ring = attackRing(u.x, u.y, ab.range).filter((t) => inBounds(t.x, t.y));
  if (ab.target === 'enemy') {
    return ring.filter((t) => { const v = unitAt(state.units, t.x, t.y); return v && v.side !== u.side; });
  }
  if (ab.target === 'ally') {
    return ring.filter((t) => { const v = unitAt(state.units, t.x, t.y); return v && v.side === u.side; });
  }
  return ring; // tile-targeted (nova)
}

function startAbility() {
  const u = state.selected;
  if (!u || u.cooldown > 0 || state.busy) return;
  const ab = abilityOf(u);
  if (ab.target === 'self') { void useAbility(u, { x: u.x, y: u.y }); return; }
  state.mode = 'ability';
  hidePreview();
  state.highlights.move = [];
  state.highlights.attack = [];
  state.highlights.ability = ab.target === 'ally' ? [] : abilityTiles(u);
  state.highlights.heal = ab.target === 'ally' ? abilityTiles(u) : [];
  log(`<b>${u.name}</b> readies <b>${ab.name}</b> — choose a target.`);
  updateAll();
}

async function useAbility(u, tile) {
  const ab = abilityOf(u);
  state.busy = true;
  clearHighlights();
  hidePreview();
  u.cooldown = Math.max(1, ab.cooldown - (u.side === 'ally' ? state.boosts.cdReduce : 0));
  const target = unitAt(state.units, tile.x, tile.y);

  if (ab.id === 'shieldwall') {
    u.statuses.shieldwall = 1;
    sfx.spell();
    floater(u.x, u.y, '🛡 +5 DEF', '#9fd0ff');
    log(`<b>${u.name}</b> braces behind his shield — raiders will come to him.`);
  } else if (ab.id === 'volley' && target) {
    log(`<b>${u.name}</b> looses a piercing volley at <b>${target.name}</b>!`);
    await resolveAttack(u, target, { pierce: true, noCounter: true, bonus: 2 });
  } else if (ab.id === 'nova') {
    sfx.spell();
    floater(tile.x, tile.y, '💥', '#ffb35e', true);
    log(`<b>${u.name}</b> calls down an ember nova!`);
    await sleep(300);
    for (const v of state.units.filter((w) => alive(w) && w !== u
      && Math.abs(w.x - tile.x) <= 1 && Math.abs(w.y - tile.y) <= 1)) {
      v.hp = Math.max(0, v.hp - 8);
      v.flash = 1;
      floater(v.x, v.y, '-8', '#ffb35e');
      log(`Fire washes over <b>${v.name}</b> for 8.`);
      if (!alive(v)) await onDeath(v);
    }
  } else if (ab.id === 'mend' && target) {
    const healed = Math.min(12, target.maxHp - target.hp);
    target.hp += healed;
    sfx.heal();
    floater(target.x, target.y, `+${healed}`, '#9fe87e', true);
    log(`<b>${u.name}</b> mends <b>${target.name}</b> for ${healed} HP.`);
  }
  state.busy = false;
  if (u.side === 'ally') afterAction(u);
  updateAll();
}

// ---------------------------------------------------------------- phases
function tickSide(side) {
  for (const u of state.units.filter((w) => w.side === side && alive(w))) {
    u.acted = false;
    u.moved = false;
    if (u.cooldown > 0) u.cooldown--;
    for (const k of Object.keys(u.statuses)) {
      u.statuses[k]--;
      if (u.statuses[k] <= 0) delete u.statuses[k];
    }
  }
}

async function endTurn() {
  if (state.phase !== 'player' || state.busy) return;
  deselect();
  state.phase = 'enemy';
  tickSide('foe');
  updateAll();
  await showBanner('ENEMY PHASE', true);
  for (const foe of foeOrder(state.units)) {
    if (!alive(foe) || state.phase !== 'enemy') continue;
    state.selected = foe;
    updateAll();
    await sleep(320);
    await runFoe(foe);
    foe.acted = true;
    updateAll();
    if (checkBattleEnd()) return;
    await sleep(200);
  }
  state.turn++;
  state.phase = 'player';
  tickSide('ally');
  updateAll();
  await showBanner(`TURN ${state.turn}`, false, 800);
  const first = allies().find((a) => alive(a) && !a.acted);
  if (first) select(first);
}

async function runFoe(foe) {
  const plan = planFoe(state.map, state.units, foe, state.rng);
  state.busy = true;
  if (plan.dest && (plan.dest.x !== foe.x || plan.dest.y !== foe.y)) {
    await animateMove(foe, plan.dest.path);
  }
  const ab = abilityOf(foe);
  if (plan.kind === 'attack' && plan.target && alive(plan.target)) {
    if (plan.frenzy) {
      foe.statuses.frenzy = 1;
      foe.cooldown = ab.cooldown;
      floater(foe.x, foe.y, '🔥 FRENZY', '#ffb35e');
      log(`<b>${foe.name}</b> flies into a frenzy!`);
      await sleep(300);
    }
    await resolveAttack(foe, plan.target);
  } else if (plan.kind === 'ability') {
    foe.cooldown = ab.cooldown;
    if (ab.id === 'quake') {
      sfx.sword();
      floater(foe.x, foe.y, '💥 QUAKE', '#ffb35e', true);
      log(`<b>${foe.name}</b> slams the ground — the earth itself attacks!`);
      await sleep(320);
      for (const v of plan.targets.filter(alive)) {
        v.hp = Math.max(0, v.hp - 6);
        v.flash = 1;
        floater(v.x, v.y, '-6', '#ff9a8a');
        if (!alive(v)) await onDeath(v);
      }
    } else if (ab.id === 'hex' && plan.target) {
      plan.target.statuses.withered = 2;
      sfx.spell();
      floater(plan.target.x, plan.target.y, '☠ WITHERED', '#c8a8ff');
      log(`<b>${foe.name}</b> withers <b>${plan.target.name}</b>'s armour (-3 def).`);
      await sleep(380);
    } else if (ab.id === 'hamstring' && plan.target) {
      log(`<b>${foe.name}</b> slings at <b>${plan.target.name}</b>'s legs!`);
      const r = await resolveStrike(foe, plan.target, { noCounter: true });
      if (r.hit && alive(plan.target)) {
        plan.target.statuses.slowed = 2;
        floater(plan.target.x, plan.target.y, '🐌 SLOWED', '#c8a8ff');
      }
    }
  } else {
    log(`<b>${foe.name}</b> advances, looking for an opening.`);
    await sleep(220);
  }
  state.busy = false;
  updateAll();
}

// ------------------------------------------------------------ battle end
function checkBattleEnd() {
  if (state.phase === 'over') return true;
  if (!foes().some(alive)) { void battleWon(); return true; }
  if (!allies().some(alive)) { void battleLost(); return true; }
  return false;
}

async function battleWon() {
  state.phase = 'over';
  deselect();
  updateAll();
  sfx.victory();
  state.carryHp = allies().map((a) => a.hp);
  await showBanner('VICTORY!', false, 1300);
  if (state.mapIndex >= MAPS.length - 1) return campaignWon();
  showBoonChoice();
}

async function battleLost() {
  state.phase = 'over';
  deselect();
  updateAll();
  sfx.defeat();
  await showBanner('DEFEAT', true, 1300);
  showOverlay(`
    <h2>THE BANNER FALLS</h2>
    <p>The company is scattered on ${state.map.name.replace(/^[IVX]+ · /, '')}.
    But banners can be raised again — the ground has not changed,
    and now you know where they hide.</p>
    <button class="big-btn" id="ov-retry" type="button">Retry this battle</button>`);
  $('ov-retry').addEventListener('click', () => {
    hideOverlay();
    loadMap(state.mapIndex, { keepHp: true });
    state.phase = 'player';
    void showBanner('PLAYER PHASE', false, 800).then(() => select(allies().find(alive)));
  });
}

function showBoonChoice() {
  const picks = state.rng.shuffle(BOONS).slice(0, 3);
  const squad = allies().map((a) => `${a.name} ${Math.max(0, a.hp)}/${a.maxHp}♥`).join(' · ');
  showOverlay(`
    <h2>${state.map.name.split('·')[1].trim().toUpperCase()} IS YOURS</h2>
    <p>The company catches its breath. ${squad}.<br>Choose one boon before marching on:</p>
    <div class="cards">${picks.map((b) => `
      <div class="card" data-boon="${b.id}"><h3>${b.title}</h3><p>${b.text}</p></div>`).join('')}
    </div>`);
  for (const card of document.querySelectorAll('[data-boon]')) {
    card.addEventListener('click', () => {
      applyBoon(card.dataset.boon);
      hideOverlay();
      loadMap(state.mapIndex + 1, { keepHp: true });
      state.phase = 'player';
      showIntro();
    });
  }
}

function applyBoon(id) {
  if (id === 'feast') state.carryHp = state.carryHp.map((hp, i) => Math.min(allies()[i].maxHp, Math.max(hp, 1) + 14));
  if (id === 'whetstone') state.boosts.atk += 2;
  if (id === 'plating') { state.boosts.hp += 6; state.boosts.def += 1; state.carryHp = state.carryHp.map((hp) => hp + 6); }
  if (id === 'boots') state.boosts.move += 1;
  if (id === 'banner') { state.boosts.cdReduce += 1; state.carryHp = state.carryHp.map((hp) => hp + 6); }
}

function campaignWon() {
  const survivors = allies().filter(alive).map((a) => a.name).join(', ');
  showOverlay(`
    <h2>🏳 THE BELL RINGS AGAIN</h2>
    <p>Three battlefields, one banner still flying. ${survivors} stand in the
    keep yard as the bell tolls the raiders' retreat. The road is open,
    the ford is yours, and the company marches home.</p>
    <p>Turns taken on the last field: ${state.turn} · Raiders felled: ${state.kills}
    · Banners carried off: ${state.losses}</p>
    <button class="big-btn" id="ov-again" type="button">Play again (new seed)</button>`);
  $('ov-again').addEventListener('click', () => location.search = `?seed=${state.rng.int(1, 999999)}`);
}

function showOverlay(html) {
  const ov = $('overlay');
  ov.innerHTML = html;
  ov.classList.remove('hidden');
}
function hideOverlay() { $('overlay').classList.add('hidden'); }

function showIntro() {
  showOverlay(`
    <h2>${state.map.name.toUpperCase()}</h2>
    <p>${state.map.intro}</p>
    <p><b>Objective:</b> ${state.map.objective} — ${foes().length} raiders against your four.</p>
    <button class="big-btn" id="ov-begin" type="button">To battle ▸</button>`);
  $('ov-begin').addEventListener('click', async () => {
    hideOverlay();
    await showBanner('PLAYER PHASE', false, 850);
    select(allies().find(alive));
  });
}

function showTitle() {
  showOverlay(`
    <h2>BANNERFALL</h2>
    <p>Four specialists. Three battlefields. One banner that must not fall.</p>
    <p><b>Bram</b> the knight holds ground · <b>Sella</b> the archer kills from cover ·
    <b>Odric</b> the ember mage splashes fire · <b>Miren</b> the cleric keeps them standing.</p>
    <p>Blue tiles are movement, red tiles are attacks. Forests, ruins and hills
    make units harder to hit — every attack shows its odds before you commit.</p>
    <button class="big-btn" id="ov-begin" type="button">Raise the banner ▸</button>`);
  $('ov-begin').addEventListener('click', () => {
    hideOverlay();
    state.phase = 'player';
    showIntro();
  });
}

// ----------------------------------------------------------------- input
function tileFromEvent(e) {
  const rect = canvas.getBoundingClientRect();
  const x = Math.floor(((e.clientX - rect.left) / rect.width) * COLS);
  const y = Math.floor(((e.clientY - rect.top) / rect.height) * ROWS);
  return inBounds(x, y) ? { x, y } : null;
}

async function clickTile(tile) {
  if (!tile || state.busy || state.phase !== 'player') return;
  const clicked = unitAt(state.units, tile.x, tile.y);
  const u = state.selected;

  // Confirming a preview by clicking the target again.
  if (state.preview && clicked === state.preview.target) return confirmPreview();

  if (state.mode === 'ability' && u) {
    const valid = [...state.highlights.ability, ...state.highlights.heal]
      .some((t) => t.x === tile.x && t.y === tile.y);
    if (valid) return useAbility(u, tile);
    select(u); // clicked elsewhere: back to move mode
    return;
  }

  if (clicked?.side === 'ally' && !clicked.acted) return select(clicked);
  if (clicked?.side === 'ally' && clicked.acted) return select(clicked);

  if (u && u.side === 'ally' && !u.acted) {
    if (clicked?.side === 'foe') {
      if (canHit(state.map, u, clicked)) { showPreview(u, clicked); updateAll(); return; }
      // Out of range from here: if some blue tile brings it in range, hint.
      const staging = [...state.reach.values()].find((t) => canHit(state.map, u, clicked, t.x, t.y));
      if (staging && state.mode === 'move') {
        log(`Move <b>${u.name}</b> into the blue first — then strike <b>${clicked.name}</b>.`);
        state.highlights.path = staging.path;
        return;
      }
      return select(clicked);
    }
    if (state.mode === 'move' && state.reach.has(key(tile.x, tile.y))) {
      return moveSelectedTo(tile);
    }
  }
  if (clicked) return select(clicked);
  deselect();
}

canvas.addEventListener('click', (e) => void clickTile(tileFromEvent(e)));
canvas.addEventListener('mousemove', (e) => {
  const tile = tileFromEvent(e);
  state.hover = tile;
  if (!tile) return;
  const ground = terrainAt(state.map, tile.x, tile.y);
  const occupant = unitAt(state.units, tile.x, tile.y);
  $('terrain-card').innerHTML = `<b>${ground.name}</b> — ${ground.note}`
    + (occupant ? `<br><b>${occupant.name}</b> the ${classOf(occupant).name}, ${occupant.hp}/${occupant.maxHp} HP.` : '');
  if (state.mode === 'move' && state.reach.has(key(tile.x, tile.y))) {
    state.highlights.path = state.reach.get(key(tile.x, tile.y)).path;
  } else if (state.mode !== 'move') {
    state.highlights.path = [];
  }
});
canvas.addEventListener('mouseleave', () => { state.hover = null; });

$('act-attack').addEventListener('click', () => {
  const u = state.selected;
  if (!u) return;
  state.mode = 'action';
  state.highlights.move = [];
  state.highlights.attack = attackTargets(u).map((f) => ({ x: f.x, y: f.y }));
  log(`Choose a target for <b>${u.name}</b> — odds show before you commit.`);
});
$('act-ability').addEventListener('click', startAbility);
$('act-wait').addEventListener('click', () => {
  const u = state.selected;
  if (!u || state.busy) return;
  log(`<b>${u.name}</b> holds position.`);
  afterAction(u);
});
$('act-undo').addEventListener('click', () => {
  const u = state.selected;
  if (!u || !state.undo) return;
  u.x = state.undo.x; u.y = state.undo.y;
  u.animX = u.x; u.animY = u.y;
  u.moved = false;
  state.undo = null;
  select(u);
});
$('btn-end').addEventListener('click', () => void endTurn());
$('btn-restart').addEventListener('click', () => location.reload());
$('btn-sound').addEventListener('click', (e) => {
  setSound(!soundOn());
  e.target.textContent = soundOn() ? 'Sound on' : 'Sound off';
});
$('btn-help').addEventListener('click', () => {
  showOverlay(`
    <h2>HOW TO COMMAND</h2>
    <p><b>Click</b> a banner, then a blue tile to move. Red tiles are enemies
    you can strike — clicking one shows hit chance, damage and the counter
    before you confirm. Each unit moves once and acts once per turn.</p>
    <p>Terrain matters: pinewood +20% evade, ruins +30%, hills +10% and
    longer bow range, shallows expose you. Abilities recharge over turns.
    Win all three battlefields; between them, choose a boon.</p>
    <p>Keys: <b>Tab</b> next unit · <b>Arrows + Enter</b> command ·
    <b>A</b> attack · <b>F</b> ability · <b>Space</b> wait · <b>E</b> end turn · <b>Esc</b> cancel.</p>
    <button class="big-btn" id="ov-close" type="button">Back to battle</button>`);
  $('ov-close').addEventListener('click', hideOverlay);
});

document.addEventListener('keydown', (e) => {
  if (state.phase !== 'player' || state.busy) return;
  const ready = allies().filter((a) => alive(a) && !a.acted);
  if (e.key === 'Tab') {
    e.preventDefault();
    const i = ready.indexOf(state.selected);
    if (ready.length) select(ready[(i + 1) % ready.length]);
  } else if (e.key.startsWith('Arrow')) {
    e.preventDefault();
    const cur = state.cursor ?? (state.selected ? { x: state.selected.x, y: state.selected.y } : { x: 0, y: 0 });
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    state.cursor = { x: Math.max(0, Math.min(COLS - 1, cur.x + d[0])), y: Math.max(0, Math.min(ROWS - 1, cur.y + d[1])) };
    state.hover = state.cursor;
  } else if (e.key === 'Enter' && state.cursor) {
    void clickTile(state.cursor);
  } else if (e.key === 'Escape') {
    if (state.preview) hidePreview();
    else if (state.selected && !state.selected.acted) select(state.selected);
    else deselect();
  } else if (e.key === 'e' || e.key === 'E') void endTurn();
  else if (e.key === ' ') { e.preventDefault(); $('act-wait').click(); }
  else if (e.key === 'a' || e.key === 'A') $('act-attack').click();
  else if (e.key === 'f' || e.key === 'F') startAbility();
});

// ------------------------------------------------------- screenshot stagings
// ?shot=cover|battle|boon|victory stages a real mid-campaign moment with
// the game's own state, so screenshots show the game as it truly plays.
function stageShot(kind) {
  hideOverlay();
  if (kind === 'cover') {
    loadMap(1);
    state.phase = 'player';
    state.turn = 4;
    const place = (name, x, y, hp) => {
      const u = state.units.find((w) => w.name === name && (name !== 'Raider' && name !== 'Slinger' || w.x > 5));
      if (u) { u.x = x; u.y = y; u.animX = x; u.animY = y; if (hp) u.hp = hp; }
      return u;
    };
    place('Bram', 5, 4, 24); place('Sella', 3, 5, 20);
    place('Odric', 4, 7, 15); place('Miren', 5, 6, 19);
    const brute = state.units.find((w) => w.classId === 'brute');
    brute.x = 6; brute.y = 4; brute.animX = 6; brute.animY = 4; brute.hp = 29;
    const hexer = state.units.find((w) => w.classId === 'hexer');
    hexer.x = 8; hexer.y = 2; hexer.animX = 8; hexer.animY = 2;
    const raider = state.units.find((w) => w.classId === 'raider');
    raider.x = 6; raider.y = 3; raider.animX = 6; raider.animY = 3; raider.hp = 14;
    log('<b>Hexer</b> withers <b>Bram</b>\'s armour (-3 def).');
    log('<b>Sella</b> hits <b>Raider</b> for 8 despite pinewood cover.');
    log('<b>Bram</b> holds the road. The brute is coming.');
    const bram = state.units.find((w) => w.name === 'Bram');
    bram.statuses.withered = 2;
    select(bram);
    state.hover = { x: 6, y: 4 };
    showPreview(bram, brute);
  } else if (kind === 'battle') {
    loadMap(0);
    state.phase = 'player';
    state.turn = 3;
    const odric = state.units.find((w) => w.name === 'Odric');
    odric.x = 4; odric.y = 4; odric.animX = 4; odric.animY = 4;
    const bram = state.units.find((w) => w.name === 'Bram');
    bram.x = 6; bram.y = 3; bram.animX = 6; bram.animY = 3; bram.hp = 26;
    bram.statuses.shieldwall = 1; bram.acted = true;
    const sella = state.units.find((w) => w.name === 'Sella');
    sella.x = 3; sella.y = 2; sella.animX = 3; sella.animY = 2;
    const miren = state.units.find((w) => w.name === 'Miren');
    miren.x = 4; miren.y = 6; miren.animX = 4; miren.animY = 6; miren.hp = 17;
    const raiders = state.units.filter((w) => w.classId === 'raider');
    raiders[0].x = 8; raiders[0].y = 3; raiders[0].animX = 8; raiders[0].animY = 3; raiders[0].hp = 16;
    raiders[1].x = 9; raiders[1].y = 4; raiders[1].animX = 9; raiders[1].animY = 4;
    raiders[2].x = 8; raiders[2].y = 5; raiders[2].animX = 8; raiders[2].animY = 5; raiders[2].hp = 9;
    log('<b>Bram</b> braces behind his shield — raiders will come to him.');
    select(odric);
    startAbility();
    state.hover = { x: 8, y: 4 };
  } else if (kind === 'boon') {
    loadMap(0);
    state.phase = 'over';
    state.carryHp = [21, 20, 12, 18];
    allies().forEach((a, i) => { a.hp = state.carryHp[i]; });
    state.kills = 5;
    updateAll();
    showBoonChoice();
  } else if (kind === 'victory') {
    loadMap(2);
    state.phase = 'over';
    state.turn = 9;
    state.kills = 17;
    state.losses = 1;
    for (const f of foes()) f.hp = 0;
    const bram = state.units.find((w) => w.name === 'Bram');
    bram.x = 7; bram.y = 4; bram.animX = 7; bram.animY = 4; bram.hp = 14;
    updateAll();
    campaignWon();
  }
  updateAll();
}

// ------------------------------------------------------------------ loop
let last = performance.now();
function frame(now) {
  const dt = now - last;
  last = now;
  for (const u of state.units) if (u.flash > 0) u.flash = Math.max(0, u.flash - dt / 320);
  state.floaters = state.floaters.filter((f) => (f.age += dt) < 1150);
  if (state.map) drawBoard(ctx, state, now);
  requestAnimationFrame(frame);
}

loadMap(0);
if (state.shot) stageShot(state.shot);
else showTitle();
requestAnimationFrame(frame);
