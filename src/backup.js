// Rezervne kopije: ručno dugme + automatski na svakih N dana (pri otvaranju aplikacije).
// Odredišta:
//  - telefon: Documents/CalorieAPP/ (ostaje i ako se aplikacija obriše; čuva se poslednjih KEEP kopija)
//  Kopija je ceo JSON izvoz (unosi, podešavanja, treninzi i plan).
//  - GitHub (opciono): PRIVATNI repozitorijum, fajlovi backup/calorieapp.json i .csv — svaka kopija je novi commit,
//    pa git istorija čuva sve ranije verzije. Token se čuva samo na telefonu i nije deo rezervne kopije.
import { Capacitor } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { exportJson, getState } from './store.js';
import { toCsv } from './io.js';
import { todayKey } from './dates.js';

const META_KEY = 'kalorije-backup-meta';
const GH_KEY = 'kalorije-backup-github';
const FOLDER = 'CalorieAPP';
const KEEP = 12;
const DAY = 86400000;
const RETRY_AFTER = 6 * 3600000; // posle neuspeha automatski pokušaj najranije za 6 h

export const isNative = () => Capacitor.isNativePlatform();

// Ima li šta da se sačuva (unosi, treninzi ili sopstveni plan treninga)
export const hasData = (s) => !!(Object.keys(s.days || {}).length || Object.keys(s.training?.days || {}).length || s.training?.plan);

const DEFAULT_META = { auto: true, intervalDays: 7, phone: true, lastAt: null, lastTry: null, results: null };

export async function getMeta() {
  try {
    const raw = (await Preferences.get({ key: META_KEY })).value;
    return { ...DEFAULT_META, ...(raw ? JSON.parse(raw) : {}) };
  } catch {
    return { ...DEFAULT_META };
  }
}

export async function setMeta(patch) {
  const next = { ...(await getMeta()), ...patch };
  await Preferences.set({ key: META_KEY, value: JSON.stringify(next) });
  return next;
}

export async function getGithub() {
  try {
    const raw = (await Preferences.get({ key: GH_KEY })).value;
    return raw ? JSON.parse(raw) : { repo: '', token: '' };
  } catch {
    return { repo: '', token: '' };
  }
}

export async function setGithub(cfg) {
  if (!cfg || (!cfg.repo && !cfg.token)) await Preferences.remove({ key: GH_KEY });
  else await Preferences.set({ key: GH_KEY, value: JSON.stringify({ repo: cfg.repo.trim(), token: cfg.token.trim() }) });
}

// ---------- telefon (Documents/CalorieAPP) ----------

async function phoneBackup(json) {
  let name = `calorieapp-backup-${todayKey()}.json`;
  const write = (n) => Filesystem.writeFile({ path: `${FOLDER}/${n}`, data: json, directory: Directory.Documents, encoding: Encoding.UTF8, recursive: true });
  try {
    await write(name);
  } catch {
    // npr. fajl istog imena iz ranije instalacije aplikacije (ne može da se prepiše) — upiši pod novim imenom
    name = `calorieapp-backup-${todayKey()}-${Date.now().toString(36)}.json`;
    await write(name);
  }
  // ukloni najstarije kopije (iznad KEEP)
  try {
    const { files } = await Filesystem.readdir({ path: FOLDER, directory: Directory.Documents });
    const ours = files.map((f) => (typeof f === 'string' ? f : f.name)).filter((n) => /^calorieapp-backup-\d{4}-\d{2}-\d{2}.*\.json$/.test(n)).sort();
    for (const old of ours.slice(0, Math.max(0, ours.length - KEEP))) {
      try { await Filesystem.deleteFile({ path: `${FOLDER}/${old}`, directory: Directory.Documents }); } catch { /* tuđi fajl — preskoči */ }
    }
  } catch { /* listanje nije obavezno */ }
  return { ok: true, where: `Documents/${FOLDER}/${name}` };
}

// ---------- GitHub ----------

function b64encode(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

class GhError extends Error {}

async function gh(token, path, { method = 'GET', body, raw } = {}) {
  let res;
  try {
    res = await fetch(`https://api.github.com${path}`, {
      method,
      headers: {
        Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'X-GitHub-Api-Version': '2022-11-28',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      cache: 'no-store',
    });
  } catch {
    throw new GhError('Nema veze sa internetom.');
  }
  return res;
}

function ghMessage(status) {
  if (status === 401) return 'GitHub token nije ispravan ili je istekao.';
  if (status === 403) return 'Token nema dozvolu — treba mu „Contents: Read and write” za ovaj repozitorijum.';
  if (status === 404) return 'Repozitorijum ne postoji ili token nema pristup do njega.';
  if (status === 409 || status === 422) return 'GitHub je odbio upis (pokušaj ponovo).';
  return `GitHub greška ${status}.`;
}

const repoPath = (repo) => repo.split('/').map(encodeURIComponent).join('/');
const normRepo = (repo) => repo.trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\.git$/i, '').replace(/\/+$/, '');

export async function testGithub({ repo, token }) {
  const r = normRepo(repo || '');
  if (!/^[\w.-]+\/[\w.-]+$/.test(r)) return { ok: false, msg: 'Repozitorijum upiši kao vlasnik/ime, npr. DzimiCreates/CalorieAPP-backup.' };
  if (!token?.trim()) return { ok: false, msg: 'Nedostaje token.' };
  try {
    const res = await gh(token.trim(), `/repos/${repoPath(r)}`);
    if (!res.ok) return { ok: false, msg: ghMessage(res.status) };
    const info = await res.json();
    if (!info.private) return { ok: false, msg: 'Repozitorijum je JAVAN — za lične zdravstvene podatke koristi privatni repozitorijum.' };
    return { ok: true, repo: r };
  } catch (e) {
    return { ok: false, msg: e.message };
  }
}

async function putFile(token, repo, path, content, message) {
  const p = `/repos/${repoPath(repo)}/contents/${path}`;
  let sha;
  const cur = await gh(token, p);
  if (cur.status === 200) sha = (await cur.json()).sha;
  else if (cur.status !== 404) throw new GhError(ghMessage(cur.status));
  const put = await gh(token, p, { method: 'PUT', body: { message, content: b64encode(content), ...(sha ? { sha } : {}) } });
  if (!put.ok) throw new GhError(ghMessage(put.status));
}

async function githubBackup(cfg, json, csv, reason) {
  const repo = normRepo(cfg.repo);
  const msg = `Rezervna kopija ${todayKey()}${reason === 'auto' ? ' (automatski)' : ''}`;
  try {
    await putFile(cfg.token, repo, 'backup/calorieapp.json', json, msg);
    await putFile(cfg.token, repo, 'backup/calorieapp.csv', csv, msg);
    return { ok: true, where: `github.com/${repo}/backup` };
  } catch (e) {
    return { ok: false, msg: e.message };
  }
}

export async function fetchGithubBackup(cfg) {
  const repo = normRepo(cfg.repo || '');
  const res = await gh(cfg.token, `/repos/${repoPath(repo)}/contents/backup/calorieapp.json`, { raw: true });
  if (!res.ok) throw new GhError(res.status === 404 ? 'U repozitorijumu još nema rezervne kopije.' : ghMessage(res.status));
  const data = JSON.parse(await res.text());
  if (!data || typeof data.days !== 'object') throw new GhError('Fajl na GitHub-u nije ispravna rezervna kopija.');
  return data;
}

// ---------- pokretanje ----------

export async function runBackup(reason = 'manual') {
  const state = getState();
  if (!hasData(state)) return { skipped: 'empty' };
  const meta = await getMeta();
  const cfg = await getGithub();
  const json = exportJson();
  const results = {};
  if (meta.phone && isNative()) {
    try { results.phone = await phoneBackup(json); } catch (e) { results.phone = { ok: false, msg: 'Upis na telefon nije uspeo: ' + (e?.message || e) }; }
  }
  if (cfg.repo && cfg.token) results.github = await githubBackup(cfg, json, toCsv(state.days), reason);
  if (!Object.keys(results).length) return { skipped: 'no-target' };
  const anyOk = Object.values(results).some((r) => r.ok);
  const now = Date.now();
  await setMeta({ lastTry: now, ...(anyOk ? { lastAt: now } : {}), results: { ...results, at: now } });
  return { results, anyOk, allOk: Object.values(results).every((r) => r.ok) };
}

// Poziva se pri pokretanju i povratku u aplikaciju
export async function maybeAutoBackup() {
  const meta = await getMeta();
  if (!meta.auto) return null;
  if (!hasData(getState())) return null;
  const now = Date.now();
  if (meta.lastAt && now - meta.lastAt < meta.intervalDays * DAY) return null;
  if (meta.lastTry && meta.lastTry !== meta.lastAt && now - meta.lastTry < RETRY_AFTER) return null;
  const cfg = await getGithub();
  if (!(meta.phone && isNative()) && !(cfg.repo && cfg.token)) return null;
  return runBackup('auto');
}
