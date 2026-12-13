// Board rendering: procedural terrain, silhouette-distinct units, and
// range overlays that tint tiles without hiding them. Everything is
// drawn, nothing is loaded — the game ships zero image files.

import { COLS, ROWS } from './terrain.js';
import { decorRng } from './rng.js';
import { alive } from './units.js';

export const TILE = 64;

const PALETTE = {
  ally: { main: '#2f6fb3', dark: '#1d4a7a', trim: '#e8b64c', cloth: '#dfe9f5' },
  foe: { main: '#a03a30', dark: '#6e241e', trim: '#3a3a3a', cloth: '#e8d5c4' },
};
// Each class wears its own colours, so friend, foe and role all read at a glance.
const CLASS_COLOURS = {
  knight: ['#2f6fb3', '#1d4a7a'], archer: ['#3d6b35', '#2a4d25'],
  mage: ['#5b3a8a', '#402863'], cleric: ['#e6dfc8', '#b8ac8a'],
  raider: ['#8a4a2b', '#5f3018'], slinger: ['#b08a4a', '#7d5f2e'],
  brute: ['#4a4a52', '#2e2e34'], hexer: ['#2e5a5a', '#1d3d3d'],
};

function tileBase(ctx, code, x, y, rng, t) {
  const px = x * TILE, py = y * TILE;
  const checker = (x + y) % 2 === 0;
  const fills = {
    '.': checker ? '#7da95c' : '#74a154', ',': checker ? '#c2a878' : '#b89f6e',
    'f': checker ? '#5d8a4a' : '#557f43', 'h': checker ? '#a8a06a' : '#9d955f',
    'r': checker ? '#9a9484' : '#8f8978', 'w': '#3d7ea6', 'b': '#3d7ea6',
    's': '#6fa8b8', '#': '#6b6257',
  };
  ctx.fillStyle = fills[code] ?? fills['.'];
  ctx.fillRect(px, py, TILE, TILE);

  // speckle so flat tiles still read as ground
  ctx.fillStyle = 'rgba(0,0,0,0.08)';
  for (let i = 0; i < 5; i++) ctx.fillRect(px + rng.int(3, 56), py + rng.int(3, 56), 4, 3);

  if (code === 'w' || code === 's' || code === 'b') {
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      const wy = py + 14 + i * 18 + Math.sin(t / 600 + x + i) * 2;
      ctx.beginPath();
      ctx.moveTo(px + 6, wy);
      ctx.quadraticCurveTo(px + 20, wy - 5, px + 34, wy);
      ctx.quadraticCurveTo(px + 48, wy + 5, px + 58, wy);
      ctx.stroke();
    }
  }
  if (code === 'b') { // bridge planks over the water
    ctx.fillStyle = '#8a6a42';
    ctx.fillRect(px, py + 8, TILE, TILE - 16);
    ctx.fillStyle = '#75572f';
    for (let i = 0; i < 4; i++) ctx.fillRect(px + 4 + i * 16, py + 8, 3, TILE - 16);
    ctx.fillStyle = '#5d4525';
    ctx.fillRect(px, py + 5, TILE, 5); ctx.fillRect(px, py + TILE - 10, TILE, 5);
  }
  if (code === 'f') { // three pines, varied by the decor stream
    for (const [ox, oy, s] of [[16, 30, 1], [42, 24, 0.8], [30, 46, 0.9]]) {
      const jx = ox + rng.int(-3, 3), jy = oy + rng.int(-2, 2);
      ctx.fillStyle = '#5d4525';
      ctx.fillRect(px + jx - 2, py + jy, 4, 8);
      ctx.fillStyle = '#2f5d33';
      for (let tier = 0; tier < 3; tier++) {
        const w = (22 - tier * 6) * s, ty = py + jy - tier * 9;
        ctx.beginPath();
        ctx.moveTo(px + jx - w / 2, ty);
        ctx.lineTo(px + jx + w / 2, ty);
        ctx.lineTo(px + jx, ty - 16 * s);
        ctx.closePath(); ctx.fill();
      }
    }
  }
  if (code === 'h') { // contour rings + a peak
    ctx.strokeStyle = 'rgba(90,80,40,0.55)'; ctx.lineWidth = 2;
    for (const r of [24, 16]) { ctx.beginPath(); ctx.arc(px + 32, py + 36, r, Math.PI, 0); ctx.stroke(); }
    ctx.fillStyle = '#8a7f4e';
    ctx.beginPath(); ctx.moveTo(px + 18, py + 40); ctx.lineTo(px + 46, py + 40); ctx.lineTo(px + 32, py + 16); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#e8e2cc';
    ctx.beginPath(); ctx.moveTo(px + 27, py + 25); ctx.lineTo(px + 37, py + 25); ctx.lineTo(px + 32, py + 16); ctx.closePath(); ctx.fill();
  }
  if (code === 'r') { // broken walls
    ctx.fillStyle = '#7d7768';
    ctx.fillRect(px + 6, py + 34, 30, 22); ctx.fillRect(px + 38, py + 14, 20, 30);
    ctx.fillStyle = '#948e7c';
    ctx.fillRect(px + 6, py + 34, 30, 6); ctx.fillRect(px + 38, py + 14, 20, 6);
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(px + 14, py + 44, 8, 12); ctx.fillRect(px + 44, py + 26, 7, 10);
  }
  if (code === '#') {
    ctx.fillStyle = '#575046';
    ctx.beginPath(); ctx.moveTo(px + 4, py + 58); ctx.lineTo(px + 22, py + 14); ctx.lineTo(px + 40, py + 34); ctx.lineTo(px + 52, py + 10); ctx.lineTo(px + 62, py + 58); ctx.closePath(); ctx.fill();
  }
  if (code === ',') {
    ctx.fillStyle = 'rgba(120,95,55,0.5)';
    for (let i = 0; i < 4; i++) ctx.beginPath(), ctx.arc(px + rng.int(8, 56), py + rng.int(8, 56), 3, 0, 7), ctx.fill();
  }
}

// One unit, drawn from shapes so each class reads by silhouette alone.
export function drawUnitFigure(ctx, unit, cx, cy, scale = 1) {
  const p = PALETTE[unit.side];
  const s = scale * (unit.classId === 'brute' ? 1.22 : 1);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(s, s);
  // shadow + banner-coloured base ring
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath(); ctx.ellipse(0, 20, 17, 6, 0, 0, 7); ctx.fill();
  ctx.strokeStyle = p.main; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.ellipse(0, 20, 17, 6, 0, 0, 7); ctx.stroke();

  // robe / body, narrower than the shoulders so the head stays visible
  const [cloth, clothDark] = CLASS_COLOURS[unit.classId] ?? [p.main, p.dark];
  ctx.fillStyle = cloth;
  ctx.beginPath();
  ctx.moveTo(-11, 20); ctx.lineTo(-8, -6); ctx.quadraticCurveTo(0, -11, 8, -6); ctx.lineTo(11, 20);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = clothDark;
  ctx.fillRect(-11, 14, 22, 6);
  ctx.fillStyle = p.trim;
  ctx.fillRect(-8, 2, 16, 3); // belt / sash in banner colours
  // head
  ctx.fillStyle = '#e8c39a';
  ctx.beginPath(); ctx.arc(0, -15, 8, 0, 7); ctx.fill();

  const ink = '#26221c';
  switch (unit.classId) {
    case 'knight': // great helm, plume, tower shield, sword
      ctx.fillStyle = '#c8ccd4'; ctx.fillRect(-8, -26, 16, 18);
      ctx.fillStyle = ink; ctx.fillRect(-6, -19, 12, 3);
      ctx.fillStyle = '#e8b64c'; ctx.beginPath(); ctx.moveTo(0, -26); ctx.quadraticCurveTo(12, -34, 14, -22); ctx.quadraticCurveTo(6, -26, 0, -23); ctx.fill();
      ctx.fillStyle = '#2f6fb3'; ctx.beginPath(); ctx.moveTo(-20, -6); ctx.lineTo(-6, -6); ctx.lineTo(-6, 12); ctx.lineTo(-13, 20); ctx.lineTo(-20, 12); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#e8b64c'; ctx.lineWidth = 2; ctx.stroke();
      ctx.strokeStyle = '#dfe3ea'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(13, 8); ctx.lineTo(24, -14); ctx.stroke();
      break;
    case 'archer': // hood + longbow
      ctx.fillStyle = '#3d6b35'; ctx.beginPath(); ctx.moveTo(-10, -10); ctx.lineTo(0, -28); ctx.lineTo(10, -10); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#8a6a42'; ctx.lineWidth = 3.5;
      ctx.beginPath(); ctx.arc(14, -2, 17, -1.25, 1.25); ctx.stroke();
      ctx.strokeStyle = '#f3e9d2'; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(19, -18); ctx.lineTo(19, 14); ctx.stroke();
      break;
    case 'mage': // tall pointed hat + ember staff
      ctx.fillStyle = '#5b3a8a'; ctx.beginPath(); ctx.moveTo(-11, -20); ctx.lineTo(3, -42); ctx.lineTo(11, -20); ctx.closePath(); ctx.fill();
      ctx.fillRect(-13, -22, 26, 4);
      ctx.strokeStyle = '#6e4f2a'; ctx.lineWidth = 3.5;
      ctx.beginPath(); ctx.moveTo(15, 20); ctx.lineTo(17, -20); ctx.stroke();
      ctx.fillStyle = '#ff9a3c'; ctx.beginPath(); ctx.arc(17, -24, 6, 0, 7); ctx.fill();
      ctx.fillStyle = '#ffd23c'; ctx.beginPath(); ctx.arc(17, -24, 3, 0, 7); ctx.fill();
      break;
    case 'cleric': // white robe, sun disc
      ctx.fillStyle = '#f0ead8'; ctx.beginPath(); ctx.moveTo(-13, 20); ctx.lineTo(-9, -8); ctx.lineTo(9, -8); ctx.lineTo(13, 20); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#e8b64c'; ctx.beginPath(); ctx.arc(0, 2, 7, 0, 7); ctx.fill();
      ctx.strokeStyle = '#e8b64c'; ctx.lineWidth = 2.4;
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        ctx.beginPath(); ctx.moveTo(Math.cos(a) * 9, 2 + Math.sin(a) * 9); ctx.lineTo(Math.cos(a) * 13, 2 + Math.sin(a) * 13); ctx.stroke();
      }
      ctx.fillStyle = '#f0ead8'; ctx.beginPath(); ctx.arc(0, -15, 9, Math.PI, 0); ctx.fill();
      break;
    case 'raider': // horned helm + axe
      ctx.fillStyle = '#4a4a52'; ctx.beginPath(); ctx.arc(0, -17, 9, Math.PI, 0); ctx.fill();
      ctx.strokeStyle = '#e8dcc0'; ctx.lineWidth = 3.5;
      ctx.beginPath(); ctx.moveTo(-8, -20); ctx.quadraticCurveTo(-17, -26, -16, -14); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(8, -20); ctx.quadraticCurveTo(17, -26, 16, -14); ctx.stroke();
      ctx.strokeStyle = '#6e4f2a'; ctx.lineWidth = 3.5;
      ctx.beginPath(); ctx.moveTo(13, 14); ctx.lineTo(20, -12); ctx.stroke();
      ctx.fillStyle = '#c8ccd4'; ctx.beginPath(); ctx.moveTo(20, -16); ctx.quadraticCurveTo(30, -8, 21, -2); ctx.closePath(); ctx.fill();
      break;
    case 'slinger': // headband + whirling sling
      ctx.fillStyle = '#a03a30'; ctx.fillRect(-8, -21, 16, 5);
      ctx.strokeStyle = '#e8dcc0'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(16, -16, 9, 0, 7); ctx.stroke();
      ctx.fillStyle = '#8a8a92'; ctx.beginPath(); ctx.arc(24, -22, 4, 0, 7); ctx.fill();
      break;
    case 'brute': // huge pauldrons + anchor maul
      ctx.fillStyle = '#4a4a52';
      ctx.beginPath(); ctx.arc(-14, -8, 9, 0, 7); ctx.fill();
      ctx.beginPath(); ctx.arc(14, -8, 9, 0, 7); ctx.fill();
      ctx.fillStyle = '#26221c'; ctx.fillRect(-6, -19, 12, 3);
      ctx.strokeStyle = '#6e4f2a'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(16, 16); ctx.lineTo(24, -14); ctx.stroke();
      ctx.fillStyle = '#5a5a62'; ctx.fillRect(16, -24, 17, 11);
      break;
    case 'hexer': // antler hood + tide orb
      ctx.fillStyle = '#2e4a4a'; ctx.beginPath(); ctx.moveTo(-11, -8); ctx.lineTo(0, -27); ctx.lineTo(11, -8); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#d8cbb0'; ctx.lineWidth = 2.6;
      for (const dir of [-1, 1]) {
        ctx.beginPath(); ctx.moveTo(dir * 5, -24); ctx.lineTo(dir * 13, -34); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(dir * 9, -29); ctx.lineTo(dir * 15, -30); ctx.stroke();
      }
      ctx.fillStyle = '#57c8c0'; ctx.beginPath(); ctx.arc(15, -6, 6, 0, 7); ctx.fill();
      ctx.fillStyle = '#c8fff8'; ctx.beginPath(); ctx.arc(13, -8, 2.2, 0, 7); ctx.fill();
      break;
  }
  ctx.restore();
}

function drawHpBar(ctx, unit, px, py) {
  const w = 46, frac = Math.max(0, unit.hp / unit.maxHp);
  ctx.fillStyle = 'rgba(0,0,0,0.65)';
  ctx.fillRect(px - w / 2 - 1, py - 1, w + 2, 9);
  ctx.fillStyle = frac > 0.5 ? '#7fc76a' : frac > 0.25 ? '#e8a64c' : '#e0574f';
  ctx.fillRect(px - w / 2, py, w * frac, 7);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 11px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText(String(unit.hp), px, py + 7);
}

const STATUS_ICON = { shieldwall: '🛡', frenzy: '🔥', slowed: '🐌', withered: '☠' };

export function drawBoard(ctx, state, t) {
  const { map, units, highlights, hover, selected, cursor, floaters, seed } = state;
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      tileBase(ctx, map.rows[y][x], x, y, decorRng(seed + x * 131 + y * 977), t);
    }
  }
  // grid lines
  ctx.strokeStyle = 'rgba(20,16,10,0.28)';
  ctx.lineWidth = 1;
  for (let x = 0; x <= COLS; x++) { ctx.beginPath(); ctx.moveTo(x * TILE, 0); ctx.lineTo(x * TILE, ROWS * TILE); ctx.stroke(); }
  for (let y = 0; y <= ROWS; y++) { ctx.beginPath(); ctx.moveTo(0, y * TILE); ctx.lineTo(COLS * TILE, y * TILE); ctx.stroke(); }

  // range overlays: tint + edge, never opaque
  const paint = (tiles, fill, edge) => {
    for (const { x, y } of tiles) {
      if (x < 0 || y < 0 || x >= COLS || y >= ROWS) continue;
      ctx.fillStyle = fill;
      ctx.fillRect(x * TILE + 1, y * TILE + 1, TILE - 2, TILE - 2);
      ctx.strokeStyle = edge; ctx.lineWidth = 2;
      ctx.strokeRect(x * TILE + 2, y * TILE + 2, TILE - 4, TILE - 4);
    }
  };
  paint(highlights.attack, 'rgba(224,87,79,0.30)', 'rgba(255,120,110,0.9)');
  paint(highlights.move, 'rgba(79,155,224,0.34)', 'rgba(140,200,255,0.95)');
  paint(highlights.ability, 'rgba(186,120,255,0.34)', 'rgba(214,170,255,0.95)');
  paint(highlights.heal, 'rgba(127,199,106,0.36)', 'rgba(170,240,150,0.95)');

  // planned path dots
  if (highlights.path?.length > 1) {
    ctx.fillStyle = '#fff';
    for (const step of highlights.path.slice(1)) {
      ctx.beginPath(); ctx.arc(step.x * TILE + 32, step.y * TILE + 32, 5, 0, 7); ctx.fill();
    }
  }
  if (hover) {
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3;
    ctx.strokeRect(hover.x * TILE + 2, hover.y * TILE + 2, TILE - 4, TILE - 4);
  }
  if (cursor) {
    ctx.strokeStyle = '#e8b64c'; ctx.lineWidth = 3; ctx.setLineDash([7, 5]);
    ctx.strokeRect(cursor.x * TILE + 4, cursor.y * TILE + 4, TILE - 8, TILE - 8);
    ctx.setLineDash([]);
  }

  // units, back row first so fronts overlap correctly
  const sorted = units.filter(alive).sort((a, b) => a.animY - b.animY);
  for (const unit of sorted) {
    const bob = unit.acted ? 0 : Math.sin(t / 420 + unit.id * 1.7) * 1.6;
    const cx = unit.animX * TILE + 32 + unit.lungeDx * unit.lunge * 18;
    const cy = unit.animY * TILE + 36 + bob + unit.lungeDy * unit.lunge * 18;
    ctx.save();
    if (unit.acted && unit.side === 'ally') ctx.globalAlpha = 0.55;
    if (selected === unit) {
      ctx.strokeStyle = '#e8b64c'; ctx.lineWidth = 3.5;
      ctx.beginPath(); ctx.ellipse(cx, cy + 20, 24, 9, 0, 0, 7); ctx.stroke();
      ctx.fillStyle = '#e8b64c';
      ctx.beginPath(); ctx.moveTo(cx - 7, cy - 52); ctx.lineTo(cx + 7, cy - 52); ctx.lineTo(cx, cy - 42); ctx.closePath(); ctx.fill();
    }
    drawUnitFigure(ctx, unit, cx, cy);
    if (unit.flash > 0) {
      ctx.globalAlpha = unit.flash * 0.55;
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(cx, cy - 8, 24, 0, 7); ctx.fill();
      ctx.globalAlpha = 1;
    }
    ctx.restore();
    drawHpBar(ctx, unit, cx, cy - 46);
    const icons = Object.keys(unit.statuses).map((k) => STATUS_ICON[k]).filter(Boolean).join('');
    if (icons) {
      ctx.font = '14px serif'; ctx.textAlign = 'left';
      ctx.fillText(icons, cx + 16, cy - 38);
    }
    if (unit.side === 'ally' && !unit.acted && state.phase === 'player') {
      ctx.fillStyle = '#ffe9a8';
      ctx.font = 'bold 15px Georgia, serif'; ctx.textAlign = 'center';
      ctx.fillText('!', cx - 22, cy - 38);
    }
  }

  // floating combat text
  for (const f of floaters) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, 1 - f.age / 1100);
    ctx.font = `bold ${f.big ? 30 : 23}px Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.75)';
    const fy = f.y * TILE + 18 - f.age / 16;
    ctx.strokeText(f.text, f.x * TILE + 32, fy);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, f.x * TILE + 32, fy);
    ctx.restore();
  }
}

export function drawPortrait(canvas, unit) {
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!unit) return;
  const grad = ctx.createRadialGradient(canvas.width/2, canvas.height*0.4, 6, canvas.width/2, canvas.height/2, canvas.width*0.7);
  grad.addColorStop(0, unit.side === 'ally' ? '#33506e' : '#5e2e28');
  grad.addColorStop(1, '#191611');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  drawUnitFigure(ctx, unit, canvas.width / 2, canvas.height * 0.62, canvas.width / 72);
}
