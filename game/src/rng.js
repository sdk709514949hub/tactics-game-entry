// Seeded randomness: every battle is reproducible from its seed, so a
// screenshot staging and a real playthrough roll the same dice.
// mulberry32 — tiny, fast, good enough for hit rolls and AI tie-breaks.

export function makeRng(seed) {
  let state = (seed >>> 0) || 1;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (lo, hi) => lo + Math.floor(next() * (hi - lo + 1)),
    chance: (pct) => next() * 100 < pct,
    pick: (arr) => arr[Math.floor(next() * arr.length)],
    shuffle: (arr) => {
      const a = [...arr];
      for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
      }
      return a;
    },
  };
}

// A second, independent stream for decoration (tree shapes, tile speckle)
// so cosmetic choices never change combat rolls.
export function decorRng(seed) {
  return makeRng((seed ^ 0x9e3779b9) >>> 0);
}

export function seedFromUrl() {
  const raw = new URLSearchParams(location.search).get('seed');
  const n = raw === null ? NaN : Number.parseInt(raw, 10);
  return Number.isFinite(n) ? n : 20261214;
}
