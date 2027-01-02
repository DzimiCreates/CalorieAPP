// Trening: katalog vežbi, nedeljni plan (oprema teretane Kočović, Miljakovac), napredovanje i analiza.
// Podaci: state.training = { days: { [datum]: { w, ex: { [mesto]: vežba } } }, plan: null | { w, custom, preset?, pv? } }
//   preset = id gotovog plana, pv = verzija gotovog plana kad je postavljen (vidi PRESET_V)
//   cardio = true: urađeno zagrevanje, kardio od 100 kcal
//   w  = id treninga za taj dan ('R' = odmor); bez w važi trening iz plana za taj dan u nedelji
//   ex = { x: id vežbe, done: true|false, t: cilj, kg, sets: [ponavljanja], setKg?: [kilaža serije ili null = kao kg],
//          feel: 'l'|'o'|'t', next: { t, kg } }
import { addDays, diffDays, weekday, weekStart, todayKey } from './dates.js';
import { isNum, fmtNum, plural } from './format.js';

// Vrste: sip = šipka, buc = bučice, mas = mašina ili sajla, tel = telesna težina, sek = na vreme
export const CATALOG = {
  hang_clean: ['Nabačaj iz visa', 'sip', 'Olimpijska'],
  power_clean: ['Nabačaj sa poda', 'sip', 'Olimpijska'],
  hang_snatch: ['Trzaj iz visa', 'sip', 'Olimpijska'],
  high_pull: ['Visoko povlačenje šipke', 'sip', 'Olimpijska'],
  db_clean: ['Nabačaj bučicama', 'buc', 'Olimpijska'],
  thruster: ['Traster šipkom', 'sip', 'Traster i potisci'],
  db_thruster: ['Traster bučicama', 'buc', 'Traster i potisci'],
  push_press: ['Potisak sa zamahom iz nogu', 'sip', 'Traster i potisci'],
  ohp: ['Vojnički potisak', 'sip', 'Traster i potisci'],
  db_ohp: ['Potisak bučicama iznad glave', 'buc', 'Traster i potisci'],
  sh_machine: ['Potisak za ramena na mašini', 'mas', 'Traster i potisci'],
  front_squat: ['Prednji čučanj', 'sip', 'Noge'],
  back_squat: ['Zadnji čučanj', 'sip', 'Noge'],
  goblet: ['Goblet čučanj', 'mas', 'Noge'],
  leg_press: ['Nožna presa 45°, kilaža diskova', 'mas', 'Noge'],
  bulgarian: ['Bugarski čučanj', 'buc', 'Noge'],
  lunge: ['Iskorak bučicama', 'buc', 'Noge'],
  leg_ext: ['Ekstenzija nogu na mašini', 'mas', 'Noge'],
  leg_curl: ['Fleksija nogu na mašini', 'mas', 'Noge'],
  calf: ['Listovi', 'mas', 'Noge'],
  deadlift: ['Mrtvo dizanje', 'sip', 'Mrtvo i zadnja loža'],
  hex_dl: ['Mrtvo dizanje, heksagonalna šipka', 'mas', 'Mrtvo i zadnja loža'],
  rdl: ['Rumunsko mrtvo dizanje', 'sip', 'Mrtvo i zadnja loža'],
  db_rdl: ['Rumunsko mrtvo bučicama', 'buc', 'Mrtvo i zadnja loža'],
  hip_thrust: ['Podizanje kukova sa šipkom', 'sip', 'Mrtvo i zadnja loža'],
  hip_machine: ['Podizanje kukova na mašini', 'mas', 'Mrtvo i zadnja loža'],
  hyper: ['Hiperekstenzija', 'tel', 'Mrtvo i zadnja loža'],
  bench: ['Bench press', 'sip', 'Grudi'],
  db_bench: ['Potisak bučicama na ravnoj klupi', 'buc', 'Grudi'],
  incline: ['Kosi potisak bučicama', 'buc', 'Grudi'],
  chest_press: ['Potisak za grudi na mašini', 'mas', 'Grudi'],
  pec: ['Razvlačenje na mašini', 'mas', 'Grudi'],
  dips: ['Propadanja', 'tel', 'Grudi'],
  pullup: ['Zgibovi', 'tel', 'Leđa'],
  lat: ['Lat mašina', 'mas', 'Leđa'],
  lat_plate: ['Lat mašina sa diskovima', 'mas', 'Leđa'],
  pullover: ['Pulover na Nautilus mašini', 'mas', 'Leđa'],
  bb_row: ['Veslanje šipkom u pretklonu', 'sip', 'Leđa'],
  db_row: ['Veslanje bučicom', 'buc', 'Leđa'],
  cable_row: ['Veslanje na sajli, sedeći', 'mas', 'Leđa'],
  mach_row: ['Veslanje na mašini', 'mas', 'Leđa'],
  lateral: ['Odručenje bučicama', 'buc', 'Ramena, sitno'],
  face_pull: ['Povlačenje sajle ka licu', 'mas', 'Ramena, sitno'],
  rev_fly: ['Zadnje rame na mašini', 'mas', 'Ramena, sitno'],
  curl: ['Biceps šipkom', 'sip', 'Ruke'],
  db_curl: ['Biceps bučicama', 'buc', 'Ruke'],
  hammer: ['Čekić pregib', 'buc', 'Ruke'],
  pushdown: ['Triceps na sajli', 'mas', 'Ruke'],
  oh_tri: ['Triceps iza glave na sajli', 'mas', 'Ruke'],
  plank: ['Plank', 'sek', 'Trup'],
  leg_raise: ['Podizanje nogu u visu', 'tel', 'Trup'],
  cable_crunch: ['Pregib trupa na sajli', 'mas', 'Trup'],
  farmer: ['Farmerov hod', 'sek', 'Trup'],
  sled: ['Guranje sanki, dužine staze', 'mas', 'Kondicija'],
};
export const KINDS = { mas: 'Mašina ili sajla', sip: 'Šipka', buc: 'Bučice', tel: 'Telesna težina', sek: 'Na vreme' };
export const KG_LABEL = { sip: 'Kilaža ukupno, sa šipkom', buc: 'Kilaža po bučici', mas: 'Kilaža', tel: 'Dodatna kilaža (opciono)' };
const STEP = { sip: 2.5, buc: 2.5, mas: 5, tel: 2.5, sek: 5 };
const BAR_KG = 20;

const S = (id, x, n, lo, hi, rest, more) => ({ id, x, n, lo, hi, rest, ...more });
const PAIR = { ss: true }; // u paru sa sledećom vežbom: serija jedne, serija druge, pa pauza
// Plan za nekog ko već trenira: 30–45 min tegova dnevno, teška vežba prva, pomoćne u paru da se uštedi vreme.
// v se povećava kad se podrazumevani plan promeni, da bi se onome ko ima svoj plan ponudio novi.
// day: 1 = ponedeljak … 7 = nedelja, 0 = bez dana
export const DEFAULT_PLAN = {
  v: 2,
  w: [
    { id: 'A', name: 'Nabačaj i noge', day: 1, s: [S('a1', 'hang_clean', 5, 3, 5, '2 min'), S('a2', 'front_squat', 4, 5, 8, '2 min'), S('a3', 'leg_press', 3, 10, 12, '75 s', { step: 10, ...PAIR }), S('a5', 'calf', 3, 12, 15, '75 s'), S('a4', 'leg_curl', 3, 10, 12, '60 s')] },
    { id: 'B', name: 'Grudi i leđa, teško', day: 2, s: [S('b1', 'bench', 5, 4, 6, '2 min'), S('b2', 'bb_row', 4, 6, 10, '90 s'), S('b3', 'incline', 3, 8, 12, '90 s', PAIR), S('b4', 'pullup', 3, 5, 10, '90 s'), S('b6', 'pushdown', 3, 10, 15, '45 s', { step: 2.5 })] },
    { id: 'E', name: 'Ramena i ruke', day: 3, s: [S('e7', 'push_press', 4, 5, 8, '2 min'), S('e2', 'lateral', 3, 12, 15, '60 s', { step: 1, ...PAIR }), S('e4', 'db_curl', 3, 8, 12, '60 s'), S('e5', 'oh_tri', 3, 10, 15, '60 s', { step: 2.5, ...PAIR }), S('e8', 'face_pull', 3, 12, 15, '60 s', { step: 2.5 }), S('e3', 'rev_fly', 3, 12, 15, '45 s')] },
    { id: 'C', name: 'Mrtvo dizanje', day: 4, s: [S('c1', 'deadlift', 5, 3, 5, '2–3 min', { step: 5 }), S('c2', 'bulgarian', 3, 8, 10, '90 s'), S('c4', 'leg_ext', 3, 10, 15, '60 s'), S('c6', 'leg_raise', 3, 8, 15, '60 s')] },
    { id: 'D', name: 'Traster i sanke', day: 5, s: [S('d1', 'thruster', 5, 5, 8, '2 min'), S('d6', 'sled', 4, 2, 4, '90 s', { step: 10, ...PAIR }), S('d7', 'farmer', 4, 30, 60, '90 s'), S('d8', 'cable_crunch', 3, 12, 15, '45 s')] },
    { id: 'F', name: 'Grudi i leđa, mašine', day: 6, s: [S('f1', 'chest_press', 4, 8, 12, '90 s', PAIR), S('f2', 'lat_plate', 4, 8, 12, '90 s'), S('f3', 'pec', 3, 12, 15, '75 s', PAIR), S('f4', 'mach_row', 3, 10, 15, '75 s'), S('f6', 'dips', 3, 6, 12, '75 s'), S('f5', 'pullover', 3, 10, 15, '45 s')] },
    { id: 'G', name: 'Ruke i trup', day: 7, note: 'Noge i donja leđa danas odmaraju, jer su sutra nabačaj i čučanj. Radi umereno, bez serija do otkaza.', s: [S('g3', 'hammer', 3, 10, 12, '60 s', PAIR), S('g4', 'lateral', 3, 12, 15, '60 s', { step: 1 }), S('g5', 'pushdown', 3, 12, 15, '45 s', { step: 2.5 }), S('g1', 'face_pull', 3, 15, 20, '45 s', { step: 2.5 }), S('g2', 'plank', 3, 40, 75, '60 s', PAIR), S('g6', 'hyper', 3, 10, 15, '60 s')] },
  ],
  custom: {},
};

// ---------- full body planovi (3–4 treninga nedeljno) ----------
// Po videu „Why Almost Everyone Is Wasting Their Time In The Gym” (Built With Science, eksperiment na 200 ljudi,
// 10 nedelja): 3 treninga nedeljno sa ~10 serija po mišiću dala su praktično isti rast kao 6 treninga sa ~20;
// najbolje je prošao full body 3× sa supersetovima. Važnije od broja serija je koliko je svaka teška.
// Tabela iz videa: 8–15 serija po mišiću nedeljno za dobar odnos rezultata i vremena, 15–30 za maksimalan rast.
// Zato: svaki mišić 3–4 puta nedeljno, teške višezglobne vežbe prve, suprotni pokreti u supersetu
// (potisak + povlačenje) da trening bude kraći, a svaka serija blizu otkaza.
const RIR = 'Svaka radna serija teška: poslednja 1–2 ponavljanja moraju biti znatno sporija. Kod čučnja i mrtvog dizanja ostavi 1–2 u rezervi zbog tehnike, a na mašinama i pomoćnim vežbama idi do 0–1. U paru: serija prve, serija druge, pa pauza.';
const FB = {
  A: { id: 'FA', name: 'Full body A: čučanj i bench', note: RIR, s: [
    S('fa1', 'back_squat', 3, 6, 8, '2–3 min'), S('fa2', 'bench', 3, 6, 8, '2 min', PAIR), S('fa3', 'lat', 3, 8, 12, '2 min'),
    S('fa4', 'rdl', 3, 8, 10, '2 min'), S('fa5', 'lateral', 3, 12, 15, '60 s', { step: 1, ...PAIR }), S('fa6', 'curl', 2, 8, 12, '60 s'),
    S('fa7', 'calf', 3, 10, 15, '60 s')] },
  B: { id: 'FB', name: 'Full body B: presa i ramena', note: RIR, s: [
    S('fb1', 'leg_press', 3, 8, 12, '2 min', { step: 10 }), S('fb2', 'ohp', 3, 6, 8, '2 min', PAIR), S('fb3', 'pullup', 3, 5, 10, '2 min'),
    S('fb4', 'incline', 3, 8, 12, '90 s'), S('fb5', 'leg_curl', 3, 10, 12, '60 s', PAIR), S('fb8', 'calf', 3, 10, 15, '60 s'),
    S('fb6', 'face_pull', 2, 12, 15, '60 s', { step: 2.5, ...PAIR }), S('fb7', 'pushdown', 2, 10, 15, '60 s', { step: 2.5 })] },
  C: { id: 'FC', name: 'Full body C: mrtvo dizanje', note: RIR, s: [
    S('fc1', 'deadlift', 3, 4, 6, '2–3 min', { step: 5 }), S('fc2', 'db_bench', 3, 8, 10, '2 min', PAIR), S('fc3', 'bb_row', 3, 6, 10, '2 min'),
    S('fc4', 'bulgarian', 2, 8, 10, '90 s'), S('fc5', 'lateral', 3, 12, 15, '60 s', { step: 1, ...PAIR }), S('fc6', 'hammer', 2, 10, 12, '60 s'),
    S('fc7', 'cable_crunch', 2, 12, 15, '60 s')] },
  // Vikend, dan posle petka (mrtvo dizanje): sve na mašinama, bez šipke i opterećenja donjih leđa
  D: { id: 'FD', name: 'Full body D: vikend, mašine', note: 'Dan posle mrtvog dizanja: sve na mašinama, bez šipke, da se donja leđa odmore. Serije i dalje teške, do 0–1 ponavljanja u rezervi. U paru: serija prve, serija druge, pa pauza.', s: [
    S('fd8', 'leg_press', 3, 10, 15, '2 min', { step: 10 }), S('fd2', 'chest_press', 3, 8, 12, '90 s', PAIR), S('fd3', 'lat_plate', 3, 8, 12, '90 s'),
    S('fd9', 'sh_machine', 2, 8, 12, '90 s', PAIR), S('fd10', 'leg_ext', 2, 12, 15, '60 s'), S('fd6', 'rev_fly', 2, 12, 15, '45 s', PAIR),
    S('fd7', 'oh_tri', 2, 10, 15, '60 s', { step: 2.5 })] },
  // Dodatni dan van rasporeda (uto, čet, ned): lakše, da ne smeta sledećem glavnom treningu
  E: { id: 'FE', name: 'Full body E: dodatni dan', note: 'Za dan van rasporeda (utorak, četvrtak ili nedelja). Lakše nego glavni treninzi: mašine, 2 serije, ostavi 2 ponavljanja u rezervi, da ne smeta sledećem treningu. Ako nemaš vremena, uradi prve četiri vežbe.', s: [
    S('fe1', 'leg_ext', 2, 12, 15, '60 s', PAIR), S('fe2', 'leg_curl', 2, 10, 12, '60 s'), S('fe3', 'pec', 2, 12, 15, '60 s', PAIR),
    S('fe4', 'cable_row', 2, 10, 12, '60 s'), S('fe5', 'lateral', 2, 12, 15, '60 s', { step: 1, ...PAIR }), S('fe6', 'face_pull', 2, 12, 15, '60 s', { step: 2.5 }),
    S('fe7', 'db_curl', 2, 10, 12, '60 s', PAIR), S('fe8', 'pushdown', 2, 10, 15, '45 s', { step: 2.5 }), S('fe9', 'plank', 2, 40, 75, '60 s')] },
};
const withDay = (w, day) => ({ ...structuredClone(w), day });
// Verzija gotovih planova: kad se promene, onome ko je plan već izabrao nudi se nova verzija (changes)
export const PRESET_V = 2;
const EXTRA = 'Treninzi bez dana su u „Trening za ovaj dan”: E je lakši, za dan kad odeš van rasporeda.';
export const PRESETS = {
  fb3: {
    name: 'Full body 3× nedeljno', short: 'pon · sre · pet',
    desc: `Oko 9–12 radnih serija po mišiću nedeljno (najbolji odnos rezultata i vremena). ${EXTRA} D (mašine) je za četvrti put.`,
    changes: 'Trening D je sada ceo na mašinama (presa umesto prednjeg čučnja), i dodat je lakši trening E za dodatni dan.',
    w: () => [withDay(FB.A, 1), withDay(FB.B, 3), withDay(FB.C, 5), withDay(FB.D, 0), withDay(FB.E, 0)],
  },
  fb4: {
    name: 'Full body 4× nedeljno', short: 'pon · sre · pet · sub',
    desc: `Tri glavna treninga radnim danima i vikend trening na mašinama, oko 12–16 radnih serija po mišiću nedeljno. Subota jer posle nje ide dan odmora; za nedelju promeni dan ispod. ${EXTRA}`,
    changes: 'Dani su sada pon · sre · pet · sub. Subota (D) je ceo trening na mašinama, bez šipke, jer dolazi dan posle mrtvog dizanja, i dodat je lakši trening E za dodatni dan.',
    w: () => [withDay(FB.A, 1), withDay(FB.B, 3), withDay(FB.C, 5), withDay(FB.D, 6), withDay(FB.E, 0)],
  },
  fb3s: {
    name: 'Full body 3× kratko (2 serije)', short: 'pon · sre · pet',
    desc: `Iste vežbe, ali 2 teške serije po vežbi umesto 3 (savet iz videa za gušće nedelje ili kad napredak stane), oko 35–40 min. Probaj blok od 4–6 nedelja i prati da li kilaže rastu. ${EXTRA}`,
    changes: 'Trening D je sada ceo na mašinama, i dodat je lakši trening E za dodatni dan.',
    w: () => [withDay(FB.A, 1), withDay(FB.B, 3), withDay(FB.C, 5), withDay(FB.D, 0), withDay(FB.E, 0)].map((w) => ({ ...w, name: w.name.replace('Full body', 'Kratki'), s: w.s.map((q) => ({ ...q, n: 2 })) })),
  },
  split: {
    name: 'Plan po danima (7 treninga)', short: 'svaki dan druga grupa',
    desc: 'Stari plan po mišićnim grupama, nije full body: teška vežba prva, 30–45 min dnevno.',
    w: () => structuredClone(DEFAULT_PLAN.w),
  },
};
// Gotov plan kome je izašla nova verzija (null ako nije)
export const presetUpdate = (plan) => (plan?.preset && PRESETS[plan.preset]?.changes && (plan.pv || 1) < PRESET_V ? PRESETS[plan.preset] : null);
// Imena treninga iz svih planova, za dane urađene po ranijem planu
const KNOWN_W = Object.fromEntries([...DEFAULT_PLAN.w, ...Object.values(FB)].map((q) => [q.id, q.name]));

// ---------- čišćenje podataka (učitavanje, rezervna kopija) ----------

const pos = (v) => (isNum(v) && v >= 0 ? v : null);
const text = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

function cleanEx(e) {
  if (!isObj(e) || typeof e.x !== 'string' || !e.x) return null;
  const out = { x: e.x };
  if (typeof e.done === 'boolean') out.done = e.done;
  if (pos(e.t)) out.t = e.t;
  if (pos(e.kg) !== null) out.kg = e.kg;
  if (Array.isArray(e.sets) && e.sets.length) out.sets = e.sets.slice(0, 20).map((v) => pos(v) ?? 0);
  if (out.sets && Array.isArray(e.setKg) && e.setKg.some((v) => pos(v) !== null)) out.setKg = out.sets.map((_, i) => pos(e.setKg[i]));
  if (e.feel === 'l' || e.feel === 't') out.feel = e.feel;
  if (isObj(e.next) && pos(e.next.t)) out.next = { t: e.next.t, kg: pos(e.next.kg) };
  return out;
}

function cleanTDay(d) {
  const out = {};
  if (typeof d?.w === 'string' && d.w) out.w = d.w;
  if (d?.cardio === true) out.cardio = true;
  const ex = {};
  if (isObj(d?.ex)) for (const [id, e] of Object.entries(d.ex)) { const c = cleanEx(e); if (c) ex[id] = c; }
  if (Object.keys(ex).length) out.ex = ex;
  return out;
}

function cleanPlan(p) {
  if (!isObj(p) || !Array.isArray(p.w) || !p.w.length) return null;
  const whole = (v, d) => Math.max(1, Math.round(pos(v) || d));
  const w = p.w.filter((q) => isObj(q) && typeof q.id === 'string' && Array.isArray(q.s)).map((q) => ({
    id: q.id, name: text(q.name, 60), day: Number.isInteger(q.day) && q.day >= 0 && q.day <= 7 ? q.day : 0,
    ...(q.note ? { note: text(q.note, 300) } : {}),
    s: q.s.filter((s) => isObj(s) && typeof s.id === 'string' && typeof s.x === 'string').map((s) => {
      const lo = whole(s.lo, 8);
      return { id: s.id, x: s.x, n: Math.min(12, whole(s.n, 3)), lo, hi: Math.max(lo, whole(s.hi, 12)), rest: text(s.rest, 20), ...(pos(s.step) ? { step: s.step } : {}), ...(s.ss === true ? { ss: true } : {}) };
    }),
  }));
  if (!w.length) return null;
  const custom = {};
  if (isObj(p.custom)) for (const [id, c] of Object.entries(p.custom)) if (isObj(c) && c.n) custom[id] = { n: String(c.n).slice(0, 60), k: STEP[c.k] ? c.k : 'mas' };
  const preset = typeof p.preset === 'string' && PRESETS[p.preset] ? { preset: p.preset, ...(Number.isInteger(p.pv) && p.pv > 0 ? { pv: p.pv } : {}) } : {};
  return { v: whole(p.v, 1), w, custom, ...preset };
}

export function cleanTraining(t) {
  const days = {};
  if (isObj(t?.days)) {
    for (const [k, d] of Object.entries(t.days)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(k)) continue;
      const c = cleanTDay(d);
      if (Object.keys(c).length) days[k] = c;
    }
  }
  return { days, plan: cleanPlan(t?.plan) };
}

// ---------- čitanje ----------

export const planOf = (tr) => tr.plan || DEFAULT_PLAN;
export const wdOf = (key) => weekday(key) || 7;

export function exInfo(tr, id) {
  const c = planOf(tr).custom?.[id];
  if (c) return { name: c.n, kind: c.k, group: 'Moje vežbe' };
  const q = CATALOG[id];
  return q ? { name: q[0], kind: q[1], group: q[2] } : { name: 'Obrisana vežba', kind: 'mas', group: 'Ostalo' };
}

export const stepOf = (sl, kind) => pos(sl.step) || STEP[kind];

// Kilaža po seriji: setKg[i] kad je upisana, inače glavna kilaža vežbe (kg)
export const setKgOf = (e, i) => (isNum(e.setKg?.[i]) ? e.setKg[i] : e.kg);
export const variedKg = (e) => Array.isArray(e.setKg) && (e.sets || []).some((_, i) => isNum(e.setKg[i]) && e.setKg[i] !== e.kg);
// Radne serije = serije sa glavnom kilažom; lakše (zagrevanje) ili drugačije serije ne ulaze u cilj, napredovanje i test napora
export function workReps(e) {
  const s = e.sets || [];
  if (!variedKg(e)) return s;
  const w = s.filter((_, i) => setKgOf(e, i) === e.kg);
  return w.length ? w : s;
}
const n2s = (v) => String(Math.round(v * 100) / 100).replace('.', ',');
export function setsText(e, kind) {
  const s = e.sets || [];
  if (kind === 'sek') return `${s.map(n2s).join(', ')} s`;
  if (!variedKg(e)) return `${s.map(n2s).join(', ')}${e.kg ? ` sa ${n2s(e.kg)} kg` : ''}`;
  return `${s.map((r, i) => `${n2s(r)}×${n2s(setKgOf(e, i) ?? 0)}`).join(', ')} kg`;
}

// Test 2 iz videa: kad je serija zaista teška, ponavljanja sa istom kilažom padaju iz serije u seriju
// (npr. 12 → 11 → 9). Ista ili veća ponavljanja znače da prve serije nisu bile dovoljno blizu otkaza.
// t = cilj; ako su sve serije tačno na cilju (verovatno nedirnut predlog), ne zaključuje se ništa.
export function effortCheck(e, t, kind) {
  const sets = workReps(e).filter((v) => isNum(v) && v > 0);
  if (kind === 'sek' || e.x === 'sled' || sets.length < 2) return null;
  const first = sets[0], last = sets[sets.length - 1];
  const rising = sets.every((v, i) => i === 0 || v >= sets[i - 1]);
  if (rising && sets.every((v) => v === t)) return null;
  if (rising) return { level: 'flat', text: last > first ? 'Poslednja serija je imala više ponavljanja od prve, pa prve nisu bile dovoljno teške.' : 'Ista ponavljanja u svim serijama: verovatno si stao prerano. Kad je serija blizu otkaza, broj ponavljanja malo pada (npr. 12 → 11 → 9).' };
  const drop = (first - last) / first;
  if (drop > 0.4) return { level: 'steep', text: 'Ponavljanja su mnogo pala. Možda je prva serija bila do potpunog otkaza ili je pauza bila kratka.' };
  return { level: 'good', text: 'Dobar napor: ponavljanja padaju iz serije u seriju.' };
}
const exOf = (tr, key) => Object.values(tr.days[key]?.ex || {});
export const doneOf = (tr, key) => exOf(tr, key).filter((e) => e.done === true);
export const hit = (e) => workReps(e).length > 0 && workReps(e).every((v) => v >= (e.t || 0));

export function workoutOf(tr, key) {
  const d = tr.days[key];
  const w = d?.w;
  if (w === 'R') return null;
  const p = planOf(tr).w;
  if (w) {
    const f = p.find((q) => q.id === w);
    if (f) return f;
    // dan urađen po ranijem planu: ostaje pod starim imenom, sa vežbama koje su stvarno urađene
    if (Object.values(d.ex || {}).some((e) => e.done === true)) return { id: w, name: KNOWN_W[w] || 'Trening iz ranijeg plana', day: 0, s: [], old: true };
  }
  return p.find((q) => q.day === wdOf(key)) || null;
}

const planSlotFor = (tr, x) => planOf(tr).w.flatMap((w) => w.s).find((s) => s.x === x) || null;

// Mesta u treningu za dan; urađene vežbe ostaju vidljive i kad ih više nema u planu
export function slotsOf(tr, key) {
  const out = (workoutOf(tr, key)?.s || []).slice();
  for (const [id, e] of Object.entries(tr.days[key]?.ex || {})) {
    if (e.done !== true || out.some((s) => s.id === id)) continue;
    const p = planSlotFor(tr, e.x);
    const lo = p?.lo ?? e.t ?? 5;
    out.push({ id, x: e.x, n: e.sets?.length || 3, lo, hi: p?.hi ?? lo + 3, ...(p?.step ? { step: p.step } : {}) });
  }
  return out;
}

export function dayProgress(tr, key) {
  const slots = slotsOf(tr, key);
  const ex = tr.days[key]?.ex || {};
  return {
    total: slots.length,
    done: slots.filter((s) => ex[s.id]?.done === true).length,
    marked: slots.filter((s) => typeof ex[s.id]?.done === 'boolean').length,
  };
}

// ---------- napredovanje: prvo ponavljanja do vrha raspona, pa veća kilaža ----------

export function suggest(tr, e, sl) {
  const kind = exInfo(tr, e.x).kind;
  const secs = kind === 'sek';
  const st = stepOf(sl, kind);
  const t = e.t || sl.lo;
  const kg = secs ? null : e.kg ?? null;
  const sets = workReps(e);
  if (!sets.length) return { t, kg, why: 'Isti cilj.' };
  const min = Math.min(...sets);
  const sum = sets.reduce((a, b) => a + b, 0);
  if (min >= t) {
    if (e.feel === 't') return { t, kg, why: 'Cilj je ispunjen, ali je bilo teško. Još jednom isto, pa napred.' };
    if (e.feel === 'l' && kg && min < sl.hi) return { t: Math.max(t, min), kg: kg + st, why: 'Bilo je lako, pa odmah ide veća kilaža.' };
    // ponavljanja nisu padala, a sve serije su bar 2 iznad cilja: kilaža je preniska
    if (kg && min >= t + 2 && min < sl.hi && effortCheck(e, t, kind)?.level === 'flat') return { t: Math.max(t, min), kg: kg + st, why: 'Ponavljanja nisu padala i bila su iznad cilja, pa ide veća kilaža.' };
    const n = Math.max(t, min) + (e.feel === 'l' ? 2 : 1) * (secs ? 5 : 1);
    if (n > sl.hi && kg) return { t: sl.lo, kg: kg + st, why: `Vrh raspona je dostignut (${sl.hi}). Veća kilaža, a ponavljanja kreću od ${sl.lo}.` };
    return { t: n, kg, why: e.feel === 'l' ? 'Bilo je lako, pa cilj raste brže.' : secs ? 'Cilj je ispunjen. Dodaj 5 sekundi.' : 'Cilj je ispunjen. Dodaj po jedno ponavljanje.' };
  }
  if (sum < t * sets.length * 0.8) {
    if (!kg) return { t: Math.max(1, Math.round(sum / sets.length)), kg, why: 'Cilj je spušten na ono što je sad realno.' };
    const down = Math.max(Math.min(st, kg), Math.round((kg * 0.07) / st) * st);
    return kg - down > 0
      ? { t, kg: kg - down, why: 'Falilo je dosta ponavljanja. Malo lakše, pa opet napred.' }
      : { t, kg, why: 'Falilo je dosta ponavljanja. Isti cilj još jednom.' };
  }
  return { t, kg, why: 'Malo je falilo. Isti cilj još jednom.' };
}

export function nextOf(tr, e, sl) {
  const s = suggest(tr, e, sl);
  return e.next ? { t: e.next.t, kg: e.next.kg ?? s.kg, why: 'Cilj koji si ručno podesio.', manual: true } : s;
}

export function lastOf(tr, x, before) {
  for (const key of Object.keys(tr.days).sort().reverse()) {
    if (key >= before) continue;
    const e = doneOf(tr, key).find((q) => q.x === x);
    if (e) return { key, e };
  }
  return null;
}

export function targetOf(tr, sl, x, key) {
  const prev = lastOf(tr, x, key);
  return prev ? { ...nextOf(tr, prev.e, sl), prev } : { t: sl.lo, kg: null, prev: null };
}

// Kardio od 100 kcal kao zagrevanje
export const CARDIO_KCAL = 100;
export const cardioDays = (tr, start, end) => Object.keys(tr.days).filter((k) => k >= start && k <= end && tr.days[k].cardio).length;

// Vežbe grupisane u parove (ss = naizmenično sa sledećom)
export function groupSlots(slots) {
  const out = [];
  let open = false;
  for (const s of slots) {
    if (open) out[out.length - 1].push(s); else out.push([s]);
    open = s.ss === true;
  }
  return out;
}

// Procena trajanja tegova u minutima (bez kardija): rad, pauze, prelazak između vežbi i lakše serije pre teških
const restSec = (r) => {
  const a = (String(r || '').match(/\d+/g) || [60]).map(Number);
  return (a.reduce((s, v) => s + v, 0) / a.length) * (/min/.test(r) ? 60 : 1);
};
export function durationOf(tr, slots) {
  if (!slots.length) return 0;
  let sec = 0, bars = 0;
  for (const g of groupSlots(slots)) {
    sec += 60; // prelazak i nameštanje
    for (const s of g) {
      const kind = exInfo(tr, s.x).kind, mid = (s.lo + s.hi) / 2;
      const work = kind === 'sek' ? mid : s.x === 'sled' ? mid * 15 : Math.max(20, mid * 4 * (['bulgarian', 'lunge', 'db_row'].includes(s.x) ? 2 : 1));
      sec += s.n * (work + (s === g[g.length - 1] ? restSec(s.rest) : 15));
      if (kind === 'sip') bars++;
    }
  }
  sec += bars ? 180 + (bars - 1) * 60 : 60;
  return Math.round(sec / 60);
}

const n2 = (v) => String(Math.round(v * 100) / 100).replace('.', ',');
export const goalText = (kind, n, t, kg) => (kind === 'sek' ? `${n} × ${n2(t)} s` : `${n} × ${n2(t)}${kg ? ` sa ${n2(kg)} kg` : ''}`);

// Diskovi po strani za šipku od 20 kg
export function platesFor(kg) {
  if (!isNum(kg) || kg < BAR_KG) return null;
  let r = (kg - BAR_KG) / 2;
  const out = [];
  for (const p of [25, 20, 15, 10, 5, 2.5, 1.25]) while (r >= p - 1e-9) { out.push(p); r -= p; }
  return out;
}

export function history(tr) {
  const h = {};
  for (const key of Object.keys(tr.days).sort()) for (const e of doneOf(tr, key)) (h[e.x] ??= []).push({ key, e });
  return h;
}

export const planSlotOr = (tr, e) => planSlotFor(tr, e.x) || { lo: e.t || 5, hi: (e.t || 5) + 3, n: e.sets?.length || 3 };

// Previše teških ili nedovršenih vežbi u poslednjih 7 dana pre datog dana
export function fatigue(tr, key) {
  const es = [];
  for (let i = 1; i <= 7; i++) es.push(...doneOf(tr, addDays(key, -i)));
  const bad = es.filter((e) => e.feel === 't' || !hit(e)).length;
  return es.length >= 10 && bad / es.length >= 0.4 ? { bad, total: es.length } : null;
}

export function trainingStats(tr, start, end) {
  let sessions = 0, exercises = 0, hits = 0;
  for (let k = start; k <= end; k = addDays(k, 1)) {
    const d = doneOf(tr, k);
    if (d.length) sessions++;
    exercises += d.length;
    hits += d.filter(hit).length;
  }
  return { sessions, exercises, hits };
}

// Procena snage: najbolja serija preračunata na jedno ponavljanje (Epley)
const strength = (e) => {
  const v = (e.sets || []).map((r, i) => (setKgOf(e, i) ? setKgOf(e, i) * (1 + r / 30) : 0));
  return v.length && Math.max(...v) > 0 ? Math.max(...v) : null;
};

// Promena snage u poslednjih 6 nedelja za vežbe sa kilažom, rađene bar 3 puta
export function strengthChanges(tr, windowDays = 42) {
  const from = addDays(todayKey(), -windowDays);
  const out = [];
  for (const [x, all] of Object.entries(history(tr))) {
    if (exInfo(tr, x).kind === 'sek' || x === 'sled') continue;
    const a = all.filter((q) => q.key >= from).map((q) => ({ key: q.key, v: strength(q.e), kg: q.e.kg })).filter((q) => q.v);
    if (a.length < 3 || diffDays(a[0].key, a[a.length - 1].key) < 13) continue;
    const first = a[0], last = a[a.length - 1];
    out.push({ x, name: exInfo(tr, x).name, n: a.length, from: first.kg, to: last.kg, pct: last.v / first.v - 1 });
  }
  return out.sort((a, b) => b.pct - a.pct);
}

export const workoutsWord = (n) => `${n} ${plural(n, 'trening', 'treninga', 'treninga')}`;
export const exercisesWord = (n) => `${n} ${plural(n, 'vežba', 'vežbe', 'vežbi')}`;

// Kratak opis za razgovor sa Claude-om
export function trainingContext(tr, key) {
  if (!Object.keys(tr.days).length) return '';
  const parts = [];
  const w = workoutOf(tr, key), p = dayProgress(tr, key);
  const done = doneOf(tr, key).map((e) => `${exInfo(tr, e.x).name} ${setsText(e, exInfo(tr, e.x).kind)}`);
  parts.push(w ? `Trening tog dana: ${w.name}, urađeno ${p.done} od ${p.total} vežbi${done.length ? ` (${done.join('; ')})` : ''}.` : `Tog dana nema treninga u planu${done.length ? `, urađeno: ${done.join('; ')}` : ''}.`);
  const s = trainingStats(tr, addDays(key, -6), key);
  if (tr.days[key]?.cardio) parts.push(`Urađeno i zagrevanje, kardio oko ${CARDIO_KCAL} kcal.`);
  parts.push(`Poslednjih 7 dana: ${workoutsWord(s.sessions)}, ${exercisesWord(s.exercises)}.`);
  return parts.join(' ');
}

// ---------- zaključci ----------

export function insightTraining(model) {
  const title = 'Trening i snaga';
  const tr = model.training;
  const keys = tr ? Object.keys(tr.days).filter((k) => doneOf(tr, k).length) : [];
  if (!keys.length) return { id: 'training', title, need: 'Pojavljuje se kada na ekranu „Trening” označiš prve urađene vežbe.' };
  const t = todayKey();
  const s = trainingStats(tr, addDays(t, -27), t);
  const lines = [`Poslednjih 28 dana: ${workoutsWord(s.sessions)}, ${exercisesWord(s.exercises)}${s.exercises ? `, cilj ispunjen u ${Math.round((s.hits / s.exercises) * 100)}% vežbi` : ''}.`];
  const ch = strengthChanges(tr);
  let level = 'info', table = null;
  if (ch.length) {
    const up = ch.filter((c) => c.pct > 0.01).length, down = ch.filter((c) => c.pct < -0.01).length;
    lines.push(`Snaga u poslednjih 6 nedelja: raste u ${up}, pada u ${down} od ${exercisesWord(ch.length)} sa dovoljno podataka.`);
    const end = model.trendLast, start = end ? addDays(end, -28) : null;
    const dw = end && start >= model.trendFirst && diffDays(end, t) <= 14 ? model.trend.get(end) - model.trend.get(start) : null;
    if (isNum(dw)) {
      const kg = `${fmtNum(dw, 1, { sign: true })} kg za 4 nedelje`;
      if (dw < -0.3 && up > down) { lines.push(`Težina pada (${kg}), a snaga raste. To je znak da gubiš mast i čuvaš mišiće.`); level = 'good'; }
      else if (dw < -0.3 && down > up) { lines.push(`Težina pada (${kg}), ali pada i snaga. Manjak kalorija je možda prevelik ili nedostaje proteina i odmora.`); level = 'warn'; }
      else if (dw > 0.3 && up > down) lines.push(`I težina (${kg}) i snaga rastu. Deo dobitka mogu biti mišići, ali za topljenje masti treba manji unos.`);
    }
    table = { head: ['Vežba', 'Kilaža', 'Snaga'], rows: ch.slice(0, 12).map((c) => [c.name, c.from === c.to ? n2(c.to) : `${n2(c.from)} → ${n2(c.to)}`, { v: `${fmtNum(c.pct * 100, 0, { sign: true })}%`, cls: c.pct > 0.01 ? 'down-good' : c.pct < -0.01 ? 'up-bad' : 'dim' }]) };
  } else lines.push('Promena snage se računa kada neku vežbu sa kilažom uradiš bar 3 puta u razmaku od dve nedelje.');
  // testovi iz videa: pad ponavljanja (napor) i napredak glavnih vežbi za 8–12 nedelja
  const recent = []; for (let i = 0; i < 28; i++) recent.push(...doneOf(tr, addDays(t, -i)));
  const checks = recent.map((e) => effortCheck(e, e.t || 0, exInfo(tr, e.x).kind)).filter(Boolean);
  if (checks.length >= 6) {
    const flat = checks.filter((c) => c.level === 'flat').length / checks.length;
    if (flat >= 0.4) { lines.push(`U ${Math.round(flat * 100)}% vežbi ponavljanja nisu padala iz serije u seriju: serije verovatno nisu dovoljno teške. Poslednja 1–2 ponavljanja treba da budu znatno sporija.`); if (level === 'info') level = 'warn'; }
    else lines.push(`Napor je dobar: u ${Math.round((1 - flat) * 100)}% vežbi ponavljanja padaju iz serije u seriju.`);
  }
  const MAIN = ['back_squat', 'front_squat', 'leg_press', 'deadlift', 'hex_dl', 'rdl', 'bench', 'db_bench', 'incline', 'chest_press', 'ohp', 'db_ohp', 'push_press', 'bb_row', 'cable_row', 'mach_row', 'lat', 'lat_plate', 'pullup', 'hip_thrust', 'thruster', 'hang_clean', 'power_clean'];
  const main = strengthChanges(tr, 84).filter((c) => MAIN.includes(c.x));
  if (main.length >= 2) {
    const upM = main.filter((c) => c.pct > 0.02).length;
    const perWeek = trainingStats(tr, addDays(t, -27), t).sessions / 4;
    if (upM / main.length >= 0.5) lines.push(`Test napretka: u poslednjih 12 nedelja raste ${upM} od ${main.length} glavnih vežbi. Program radi svoj posao.`);
    else lines.push(`Test napretka: u poslednjih 12 nedelja raste samo ${upM} od ${main.length} glavnih vežbi.${perWeek >= 4.5 ? ' Uz 5+ treninga nedeljno, probaj blok sa manje treninga i serija (npr. Full body 3× kratko) i jačim naporom po seriji.' : ' Proveri napor (poslednja ponavljanja sporija, ponavljanja padaju iz serije u seriju), san i proteine.'}`);
  }
  return { id: 'training', title, level, lines, table, note: table ? 'Snaga = procena maksimuma za jedno ponavljanje iz najbolje serije, pa se računaju i kilaža i ponavljanja.' : null };
}

// Šta najviše pomaže: upoređuje nedelje sa više i sa manje svakog faktora
export function insightFactors(model, weeklyRows) {
  const title = 'Šta pomaže da težina pada';
  const thisWeek = weekStart(todayKey());
  const rows = weeklyRows(model).filter((w) => w.start < thisWeek && isNum(w.ratePerWeek) && w.span >= 6).slice(-26);
  if (rows.length < 6) return { id: 'factors', title, need: `Potrebno je bar 6 celih nedelja sa merenjem težine (sada ${rows.length}).` };
  const tr = model.training;
  const hasTr = tr && Object.keys(tr.days).length;
  const trKeys = hasTr ? Object.keys(tr.days).filter((k) => doneOf(tr, k).length).sort() : [];
  const firstTr = trKeys.length ? weekStart(trKeys[0]) : null;
  const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;
  const r0 = (v) => String(Math.round(v));
  const defs = [
    ['Manje kalorija', (w) => (w.nEaten >= 4 ? w.avgEaten : null), (v) => `${r0(v)} kcal`, -1],
    ['Više proteina', (w) => (w.nProtein >= 4 ? w.avgProtein : null), (v) => `${r0(v)} g`, 1],
    ['Više bicikla', (w) => (w.nBike >= 4 ? w.avgBike : null), (v) => `${r0(v)} kcal`, 1],
    // pre prvog upisanog treninga nema podataka, pa se te nedelje ne računaju kao "bez treninga"
    ['Više treninga', (w) => (firstTr && w.start >= firstTr ? trainingStats(tr, w.start, w.end).exercises : null), (v) => `${r0(v)} vežbi`, 1],
  ];
  const found = [], waiting = [];
  for (const [name, get, unit, dir] of defs) {
    const a = rows.map((w) => ({ v: get(w), r: w.ratePerWeek })).filter((q) => isNum(q.v)).sort((p, q) => p.v - q.v);
    if (a.length < 6) { waiting.push(name.replace(/^\S+ /, '')); continue; }
    const h = Math.floor(a.length / 2);
    const lo = a.slice(0, h), hi = a.slice(-h);
    const A = mean(lo.map((q) => q.v)), B = mean(hi.map((q) => q.v));
    if (B - A < Math.max(1, B * 0.08)) { waiting.push(name.replace(/^\S+ /, '')); continue; }
    const more = dir > 0 ? hi : lo, less = dir > 0 ? lo : hi;
    found.push({ name, a: unit(dir > 0 ? B : A), b: unit(dir > 0 ? A : B), ra: mean(more.map((q) => q.r)), rb: mean(less.map((q) => q.r)) });
  }
  if (!found.length) return { id: 'factors', title, need: 'Nedelje su za sada previše slične da bi se videlo šta pravi razliku.' };
  found.sort((p, q) => (p.ra - p.rb) - (q.ra - q.rb));
  const top = found[0], diff = top.rb - top.ra;
  const kg = (v) => fmtNum(v, 2, { sign: true });
  const lines = [
    diff >= 0.1
      ? `Najveća razlika: ${top.name.toLowerCase()}. U takvim nedeljama (oko ${top.a}) težina se menjala ${kg(top.ra)} kg nedeljno, a u ostalim (oko ${top.b}) ${kg(top.rb)} kg.`
      : 'Nijedna navika za sada ne pravi jasnu razliku u brzini kojom težina pada.',
  ];
  if (waiting.length) lines.push(`Još se ne vidi za: ${waiting.join(', ')}.`);
  return {
    id: 'factors', title, lines,
    table: { head: ['Navika', 'Kad da', 'Kad ne', 'Razlika'], rows: found.map((q) => [q.name, `${kg(q.ra)} kg`, `${kg(q.rb)} kg`, { v: kg(q.ra - q.rb), cls: q.ra - q.rb < -0.05 ? 'down-good' : q.ra - q.rb > 0.05 ? 'up-bad' : 'dim' }]) },
    note: `Na osnovu ${rows.length} nedelja; kg nedeljno po trendu. To je veza, ne dokaz: kad se menja više stvari odjednom, ne vidi se koja je presudila.`,
  };
}

// ---------- procena potrošnje kalorija na treningu ----------
// Aktivna potrošnja (iznad mirovanja), gruba procena (±30%), za svaku urađenu vežbu:
//  1) rad: svako ponavljanje pomera spoljnu kilažu i deo tela za određeni put; mišići pretvaraju oko 15%
//     energije u rad, a spuštanje tereta dodaje još ~40%  →  ≈ 0,022 kcal po kilogram-metru;
//  2) vreme: serije, pauze i prelasci uz povišen metabolizam (≈2 MET iznad mirovanja × telesna težina);
//  3) +10% za povišenu potrošnju posle treninga (EPOC).
// re = put spoljne kilaže po ponavljanju (m); fb = telesna masa × put (deo težine tela koji se pomera);
// n = broj bučica/tegova koji se broje (kilaža je po bučici); sides = vežba se radi za svaku stranu posebno.
const EXP = {
  hang_clean: { re: 0.9, fb: 0.27 }, power_clean: { re: 1.1, fb: 0.35 }, hang_snatch: { re: 1.2, fb: 0.3 }, high_pull: { re: 0.8, fb: 0.2 },
  db_clean: { re: 0.9, fb: 0.27, n: 2 }, thruster: { re: 1.3, fb: 0.38 }, db_thruster: { re: 1.3, fb: 0.38, n: 2 },
  push_press: { re: 0.6, fb: 0.1 }, ohp: { re: 0.55 }, db_ohp: { re: 0.5, n: 2 }, sh_machine: { re: 0.4 },
  front_squat: { re: 0.55, fb: 0.42 }, back_squat: { re: 0.55, fb: 0.42 }, goblet: { re: 0.55, fb: 0.42 }, leg_press: { re: 0.35, fb: 0.05 },
  bulgarian: { re: 0.45, fb: 0.36, n: 2, sides: 2 }, lunge: { re: 0.45, fb: 0.36, n: 2, sides: 2 }, leg_ext: { re: 0.35, fb: 0.03 },
  leg_curl: { re: 0.3, fb: 0.02 }, calf: { re: 0.08, fb: 0.05 },
  deadlift: { re: 0.55, fb: 0.18 }, hex_dl: { re: 0.55, fb: 0.18 }, rdl: { re: 0.45, fb: 0.15 }, db_rdl: { re: 0.45, fb: 0.15, n: 2 },
  hip_thrust: { re: 0.25, fb: 0.09 }, hip_machine: { re: 0.25, fb: 0.05 }, hyper: { re: 0.4, fb: 0.2 },
  bench: { re: 0.4 }, db_bench: { re: 0.4, n: 2 }, incline: { re: 0.45, n: 2 }, chest_press: { re: 0.35 }, pec: { re: 0.3 },
  dips: { re: 0.35, fb: 0.32 }, pullup: { re: 0.5, fb: 0.48 }, lat: { re: 0.5 }, lat_plate: { re: 0.45 }, pullover: { re: 0.35 },
  bb_row: { re: 0.4, fb: 0.05 }, db_row: { re: 0.4, sides: 2 }, cable_row: { re: 0.45 }, mach_row: { re: 0.4 },
  lateral: { re: 0.5, n: 2 }, face_pull: { re: 0.4 }, rev_fly: { re: 0.35 },
  curl: { re: 0.45 }, db_curl: { re: 0.45, n: 2 }, hammer: { re: 0.45, n: 2 }, pushdown: { re: 0.35 }, oh_tri: { re: 0.4 },
  plank: { met: 2.8 }, leg_raise: { re: 0.5, fb: 0.18 }, cable_crunch: { re: 0.3 }, farmer: { met: 5.5 },
};
const EXP_KIND = { sip: { re: 0.5, fb: 0.1 }, buc: { re: 0.45, n: 2 }, mas: { re: 0.4 }, tel: { re: 0.4, fb: 0.4 }, sek: { met: 3 } };
const KCAL_PER_KGM = (9.81 * 1.4) / 0.15 / 4184;
const TIME_MET = 2;
const EPOC = 1.1;
export const DEFAULT_BW = 80;

// e: zapis vežbe za dan (x, kg, sets), slot: mesto u planu (pauza), paired: u paru i nije poslednja u paru
export function exerciseKcal(tr, e, slot, bw, paired = false) {
  // serije sa kilažom svake serije (setKg) ili glavnom kilažom
  const rows = (e.sets || []).map((r, i) => ({ r, kg: isNum(setKgOf(e, i)) ? setKgOf(e, i) : 0 })).filter((q) => isNum(q.r) && q.r > 0);
  if (!rows.length) return { kcal: 0, sec: 0, noKg: false };
  const sets = rows.map((q) => q.r);
  const kind = exInfo(tr, e.x).kind;
  const p = EXP[e.x] || EXP_KIND[kind] || EXP_KIND.mas;
  const total = sets.reduce((a, b) => a + b, 0);
  let work, workSec;
  if (kind === 'sek' || p.met) {
    work = (p.met || 3) * bw * (total / 3600);
    workSec = total;
  } else if (e.x === 'sled') {
    work = rows.reduce((a, q) => a + q.r * (0.09 * q.kg + 0.025 * bw), 0);
    workSec = total * 15;
  } else {
    const sides = p.sides || 1;
    work = rows.reduce((a, q) => a + q.r * sides * (q.kg * (p.n || 1) * p.re + bw * (p.fb || 0)), 0) * KCAL_PER_KGM;
    workSec = total * sides * 4;
  }
  const restEach = paired ? 15 : restSec(slot?.rest || '90 s');
  const sec = workSec + sets.length * restEach;
  const time = TIME_MET * bw * (sec / 3600);
  const anyKg = isNum(e.kg) || (e.setKg || []).some(isNum);
  return { kcal: (work + time) * EPOC, sec, noKg: !anyKg && ['sip', 'buc', 'mas'].includes(kind) && e.x !== 'goblet' };
}

// Potrošnja za dan: urađene vežbe (done), i procena celog treninga po ciljevima (planned)
export function workoutKcal(tr, key, bw) {
  const slots = slotsOf(tr, key);
  const ex = tr.days[key]?.ex || {};
  let done = 0, planned = 0, sec = 0, noKg = 0, bars = false, groupsDone = 0;
  const per = {};
  for (const g of groupSlots(slots)) {
    let any = false;
    g.forEach((s, i) => {
      const paired = g.length > 1 && i < g.length - 1;
      const e = ex[s.id];
      if (e?.done === true) {
        const r = exerciseKcal(tr, e, s, bw, paired);
        done += r.kcal; sec += r.sec; per[s.id] = r.kcal; any = true;
        if (r.noKg) noKg++;
        if (exInfo(tr, e.x).kind === 'sip') bars = true;
        planned += r.kcal;
      } else if (e?.done !== false) {
        const t = targetOf(tr, s, e?.x || s.x, key);
        planned += exerciseKcal(tr, { x: e?.x || s.x, kg: t.kg, sets: Array(s.n).fill(t.t) }, s, bw, paired).kcal;
      }
    });
    if (any) groupsDone++;
  }
  // prelazak između vežbi i lakše serije pre teških vežbi sa šipkom
  const extra = (groupsDone * 60 + (bars ? 180 : 0)) / 3600;
  const extraKcal = TIME_MET * bw * extra * EPOC;
  if (done > 0) { done += extraKcal; sec += extra * 3600; }
  const cardio = tr.days[key]?.cardio ? CARDIO_KCAL : 0;
  return { done: Math.round(done), planned: Math.round(planned + (slots.length ? TIME_MET * bw * ((groupSlots(slots).length * 60 + 180) / 3600) * EPOC : 0)), cardio, minutes: Math.round(sec / 60), noKg, per };
}

export function kcalRange(tr, start, end, bwOf) {
  let weights = 0, cardio = 0;
  for (let k = start; k <= end; k = addDays(k, 1)) {
    if (!tr.days[k]) continue;
    const r = workoutKcal(tr, k, bwOf(k));
    weights += r.done; cardio += r.cardio;
  }
  return { weights, cardio, total: weights + cardio };
}
