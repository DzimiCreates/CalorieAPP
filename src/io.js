// Uvoz i izvoz podataka (CSV / JSON).
import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { parseFlexibleDate, todayKey } from './dates.js';
import { parseNum, isNum } from './format.js';

// ---------- izvoz ----------

export function toCsv(days) {
  const head = 'datum;uneto_kcal;proteini_g;bicikl_kcal;tezina_kg;vreme_merenja;napomena';
  const rows = Object.keys(days).sort().map((k) => {
    const e = days[k];
    const w = isNum(e.weight) ? String(e.weight).replace('.', ',') : '';
    const note = (e.note || '').replace(/[;\n\r]/g, ' ');
    return [k, isNum(e.eaten) ? e.eaten : '', isNum(e.protein) ? e.protein : '', isNum(e.bike) ? e.bike : '', w, e.wtime || '', note].join(';');
  });
  return [head, ...rows].join('\n') + '\n';
}

export async function shareFile(filename, content, mime) {
  if (!Capacitor.isNativePlatform()) {
    const blob = new Blob([content], { type: mime });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    return 'downloaded';
  }
  const res = await Filesystem.writeFile({ path: filename, data: content, directory: Directory.Cache, encoding: Encoding.UTF8 });
  await Share.share({ title: filename, files: [res.uri], dialogTitle: 'Sačuvaj ili pošalji' });
  return 'shared';
}

// Snima direktno u javni folder Documents na telefonu
export async function saveToDocuments(filename, content) {
  if (!Capacitor.isNativePlatform()) return shareFile(filename, content, 'text/plain');
  try {
    await Filesystem.writeFile({ path: `CalorieAPP/${filename}`, data: content, directory: Directory.Documents, encoding: Encoding.UTF8, recursive: true });
    return `Documents/CalorieAPP/${filename}`;
  } catch (e) {
    throw new Error('Snimanje u Documents nije uspelo: ' + (e?.message || e));
  }
}

export const backupName = (ext) => `calorieapp-${todayKey()}.${ext}`;

// ---------- uvoz ----------

// Polja koja mogu da se uvezu (redosled = podrazumevani redosled kolona kada tabela nema zaglavlje)
export const IMPORT_FIELDS = [
  ['date', 'datum'],
  ['eaten', 'uneto kcal'],
  ['protein', 'proteini g'],
  ['bike', 'bicikl kcal'],
  ['weight', 'težina kg'],
  ['time', 'vreme merenja'],
  ['note', 'napomena'],
];

// Prepoznavanje kolona po zaglavlju (redosled provere je bitan)
const COLS = [
  ['date', /^(dat|date|dan$|day)/i],
  ['time', /(vreme|time|^sat)/i],
  ['protein', /(prot|belan)/i],
  ['bike', /(bic|bajs|bike|cikl|potro|burn|trening|sport)/i],
  ['weight', /(tez|tež|weight|vaga|masa|^kg)/i],
  ['note', /(napom|note|bele|komentar)/i],
  ['eaten', /(unet|unos|pojed|eaten|intake|hrana|kalor|kcal|food)/i],
];

function detectDelimiter(lines) {
  const sample = lines.slice(0, 10).join('\n');
  if (sample.includes('\t')) return '\t';
  if (sample.includes(';')) return ';';
  return ',';
}

function normTime(t) {
  if (!t) return null;
  const m = String(t).trim().match(/^(\d{1,2})[:.h](\d{2})/);
  if (!m) return null;
  const h = +m[1], mi = +m[2];
  if (h > 23 || mi > 59) return null;
  return `${String(h).padStart(2, '0')}:${String(mi).padStart(2, '0')}`;
}

// Vraća { entries: {datum: {...}}, count, errors: [], map, ncols, header, sample, json? }
// override: { polje: indeksKolone } — ručno izabrane kolone (ima prednost nad automatskim prepoznavanjem)
export function parseImport(text, override = null) {
  text = (text || '').replace(/^﻿/, '').trim();
  if (!text) return { entries: {}, count: 0, errors: ['Prazan unos.'] };

  if (text.startsWith('{')) {
    try {
      const data = JSON.parse(text);
      if (!data.days || typeof data.days !== 'object') throw new Error('nema polja "days"');
      return { json: data, entries: data.days, count: Object.keys(data.days).length, errors: [] };
    } catch (e) {
      return { entries: {}, count: 0, errors: ['Neispravan JSON: ' + e.message] };
    }
  }

  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  const delim = detectDelimiter(lines);
  const split = (l) => l.split(delim).map((c) => c.trim().replace(/^"|"$/g, ''));
  const rowsAll = lines.map(split);
  const ncols = Math.max(...rowsAll.slice(0, 20).map((r) => r.length));

  // zaglavlje?
  const first = rowsAll[0];
  const hasHeader = !parseFlexibleDate(first[0]) && first.some((c) => /[a-zšđčćž]/i.test(c));
  const start = hasHeader ? 1 : 0;

  let map = {};
  if (override) {
    map = { ...override };
  } else if (hasHeader) {
    first.forEach((h, i) => {
      const hit = COLS.find(([key, re]) => !(key in map) && re.test(h));
      if (hit) map[hit[0]] = i;
    });
    if (!('date' in map)) map.date = 0;
  } else {
    IMPORT_FIELDS.forEach(([key], i) => { if (i < ncols) map[key] = i; });
  }

  const entries = {};
  const errors = [];
  if (!('date' in map)) errors.push('Nije izabrana kolona sa datumom.');
  for (let li = start; li < rowsAll.length && 'date' in map; li++) {
    const c = rowsAll[li];
    const key = parseFlexibleDate(c[map.date]);
    if (!key) {
      errors.push(`Red ${li + 1}: nepoznat datum „${c[map.date] ?? ''}”`);
      continue;
    }
    const e = {};
    const get = (f) => (f in map ? c[map[f]] : undefined);
    const eaten = parseNum(get('eaten'));
    const protein = parseNum(get('protein'));
    const bike = parseNum(get('bike'));
    const weight = parseNum(get('weight'));
    if (isNum(eaten)) { if (eaten >= 0 && eaten <= 15000) e.eaten = Math.round(eaten); else errors.push(`Red ${li + 1}: kalorije van opsega (${eaten})`); }
    if (isNum(protein)) { if (protein >= 0 && protein <= 600) e.protein = Math.round(protein); else errors.push(`Red ${li + 1}: proteini van opsega (${protein})`); }
    if (isNum(bike)) { if (bike >= 0 && bike <= 6000) e.bike = Math.round(bike); else errors.push(`Red ${li + 1}: bicikl van opsega (${bike})`); }
    if (isNum(weight)) { if (weight >= 25 && weight <= 400) e.weight = Math.round(weight * 100) / 100; else errors.push(`Red ${li + 1}: težina van opsega (${weight})`); }
    const t = normTime(get('time'));
    if (t) e.wtime = t;
    const note = get('note');
    if (note) e.note = note.slice(0, 200);
    if (Object.keys(e).length) entries[key] = { ...(entries[key] || {}), ...e };
  }
  return {
    entries, count: Object.keys(entries).length, errors, map, ncols, delim,
    header: hasHeader ? first : null,
    sample: rowsAll.slice(start, start + 3),
  };
}
