// Formatiranje brojeva u srpskom stilu (decimalni zarez).

export const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

export function fmtKcal(v, { sign = false } = {}) {
  if (!isNum(v)) return '–';
  const r = Math.round(v);
  const s = Math.abs(r) >= 10000 ? Math.abs(r).toLocaleString('de-DE').replace(/\./g, ' ') : String(Math.abs(r));
  const prefix = r < 0 ? '−' : sign && r > 0 ? '+' : '';
  return prefix + s;
}

export function fmtNum(v, digits = 1, { sign = false } = {}) {
  if (!isNum(v)) return '–';
  const f = Math.abs(v).toFixed(digits).replace('.', ',');
  const isZero = Number(Math.abs(v).toFixed(digits)) === 0;
  const prefix = v < 0 && !isZero ? '−' : sign && v > 0 && !isZero ? '+' : sign && isZero ? '±' : '';
  return prefix + f;
}

export const fmtKg = (v, opts) => fmtNum(v, 1, opts);
export const fmtKg2 = (v, opts) => fmtNum(v, 2, opts);

export function fmtPct(v) {
  if (!isNum(v)) return '–';
  return Math.round(v * 100) + '%';
}

export function fmtHour(h) {
  if (!isNum(h)) return '–';
  const hh = Math.floor(h);
  const mm = Math.round((h - hh) * 60);
  return `${String(hh).padStart(2, '0')}:${String(mm === 60 ? 0 : mm).padStart(2, '0')}`;
}

// Parsira korisnički unos broja ("82,4", "82.4", "2 150")
export function parseNum(s) {
  if (s === null || s === undefined) return null;
  if (typeof s === 'number') return Number.isFinite(s) ? s : null;
  let t = String(s).trim().replace(/\s/g, '');
  if (!t) return null;
  // "2.150" (hiljade) vs "82.4" (decimala): ako ima tačno 3 cifre posle tačke i nema zareza, a broj >= 1000 — hiljade
  if (/^\d{1,2}\.\d{3}$/.test(t) && !t.includes(',')) t = t.replace('.', '');
  t = t.replace(',', '.');
  const v = Number(t);
  return Number.isFinite(v) ? v : null;
}

export function plural(n, one, few, many) {
  const a = Math.abs(n) % 100;
  const b = a % 10;
  if (a >= 11 && a <= 14) return many;
  if (b === 1) return one;
  if (b >= 2 && b <= 4) return few;
  return many;
}

export const daysWord = (n) => `${n} ${plural(n, 'dan', 'dana', 'dana')}`;
export const weeksWord = (n) => `${n} ${plural(n, 'nedelja', 'nedelje', 'nedelja')}`;
