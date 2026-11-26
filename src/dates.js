// Rad sa datumima. Datumi se čuvaju kao lokalni string "YYYY-MM-DD".

export const MONTHS = ['januar', 'februar', 'mart', 'april', 'maj', 'jun', 'jul', 'avgust', 'septembar', 'oktobar', 'novembar', 'decembar'];
export const MONTHS_SHORT = ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'avg', 'sep', 'okt', 'nov', 'dec'];
// Indeks po JS getDay(): 0 = nedelja
export const WEEKDAYS = ['nedelja', 'ponedeljak', 'utorak', 'sreda', 'četvrtak', 'petak', 'subota'];
export const WEEKDAYS_SHORT = ['Ned', 'Pon', 'Uto', 'Sre', 'Čet', 'Pet', 'Sub'];
export const WEEKDAYS_INSTR = ['nedeljom', 'ponedeljkom', 'utorkom', 'sredom', 'četvrtkom', 'petkom', 'subotom'];

const pad = (n) => String(n).padStart(2, '0');

export function toKey(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function parseKey(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d, 12, 0, 0); // podne — izbegava probleme sa letnjim računanjem vremena
}

export function todayKey() {
  return toKey(new Date());
}

// "Radni" dan za unos počinje u 06:00 — do tada se unos (npr. kalorije posle ponoći) vodi za prethodni dan.
export const DAY_START_HOUR = 6;
export function entryDayKey() {
  const d = new Date();
  if (d.getHours() < DAY_START_HOUR) d.setDate(d.getDate() - 1);
  return toKey(d);
}

export function addDays(key, n) {
  const d = parseKey(key);
  d.setDate(d.getDate() + n);
  return toKey(d);
}

export function diffDays(a, b) {
  // b - a u danima
  return Math.round((parseKey(b) - parseKey(a)) / 86400000);
}

export function weekday(key) {
  return parseKey(key).getDay();
}

// Ponedeljak nedelje kojoj pripada datum
export function weekStart(key) {
  const wd = weekday(key);
  return addDays(key, wd === 0 ? -6 : 1 - wd);
}

export function monthStart(key) {
  return key.slice(0, 8) + '01';
}

export function monthEnd(key) {
  const d = parseKey(monthStart(key));
  d.setMonth(d.getMonth() + 1);
  d.setDate(0);
  return toKey(d);
}

export function addMonths(key, n) {
  const d = parseKey(monthStart(key));
  d.setMonth(d.getMonth() + n);
  return toKey(d);
}

export function daysInRange(start, end) {
  const out = [];
  for (let k = start; k <= end; k = addDays(k, 1)) out.push(k);
  return out;
}

export function fmtShort(key) {
  const d = parseKey(key);
  return `${d.getDate()}.${d.getMonth() + 1}.`;
}

export function fmtLong(key) {
  const d = parseKey(key);
  return `${WEEKDAYS[d.getDay()]}, ${d.getDate()}. ${MONTHS[d.getMonth()]} ${d.getFullYear()}.`;
}

export function fmtMedium(key) {
  const d = parseKey(key);
  return `${d.getDate()}. ${MONTHS_SHORT[d.getMonth()]} ${d.getFullYear()}.`;
}

export function fmtMonth(key) {
  const d = parseKey(key);
  const m = MONTHS[d.getMonth()];
  return `${m[0].toUpperCase()}${m.slice(1)} ${d.getFullYear()}.`;
}

export function fmtWeekRange(start) {
  const end = addDays(start, 6);
  const a = parseKey(start), b = parseKey(end);
  if (a.getMonth() === b.getMonth()) return `${a.getDate()}–${b.getDate()}. ${MONTHS_SHORT[b.getMonth()]} ${b.getFullYear()}.`;
  return `${a.getDate()}. ${MONTHS_SHORT[a.getMonth()]} – ${b.getDate()}. ${MONTHS_SHORT[b.getMonth()]} ${b.getFullYear()}.`;
}

export function relativeLabel(key) {
  const t = todayKey();
  const diff = diffDays(key, t);
  if (diff === 0) return 'Danas';
  if (diff === 1) return 'Juče';
  if (diff === 2) return 'Prekjuče';
  return null;
}

export function nowTime() {
  const d = new Date();
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function timeToHours(t) {
  if (!t || !/^\d{1,2}:\d{2}$/.test(t)) return null;
  const [h, m] = t.split(':').map(Number);
  return h + m / 60;
}

// Pokušava da prepozna datum u raznim formatima (za uvoz)
export function parseFlexibleDate(s) {
  if (!s) return null;
  s = String(s).trim().replace(/\s+/g, '');
  let m = s.match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})\.?$/);
  if (m) return valid(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[-./](\d{1,2})[-./](\d{2,4})\.?$/);
  if (m) {
    let y = +m[3];
    if (y < 100) y += 2000;
    return valid(y, +m[2], +m[1]);
  }
  return null;
}

function valid(y, mo, d) {
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || y < 1990 || y > 2100) return null;
  const dt = new Date(y, mo - 1, d, 12);
  if (dt.getMonth() !== mo - 1) return null;
  return toKey(dt);
}
