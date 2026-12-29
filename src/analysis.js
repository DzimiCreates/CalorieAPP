// Analiza podataka: trend težine, procena potrošnje (održavanja), periodi gojenja/mršavljenja,
// nedeljne/mesečne tabele i automatski zaključci.
import {
  addDays, diffDays, weekday, weekStart, monthStart, monthEnd, addMonths, todayKey, timeToHours,
  fmtMedium, fmtWeekRange, fmtMonth, WEEKDAYS, WEEKDAYS_SHORT, WEEKDAYS_INSTR,
} from './dates.js';
import { insightTraining, insightFactors } from './training.js';
import { isNum, fmtKcal, fmtKg, fmtKg2, fmtPct, fmtHour, daysWord, fmtNum } from './format.js';

// ---------- statistika ----------

export function mean(a) {
  const v = a.filter(isNum);
  return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null;
}

function std(a) {
  const v = a.filter(isNum);
  if (v.length < 2) return null;
  const m = mean(v);
  return Math.sqrt(v.reduce((s, x) => s + (x - m) ** 2, 0) / (v.length - 1));
}

function median(a) {
  const v = a.filter(isNum).sort((x, y) => x - y);
  if (!v.length) return null;
  const i = Math.floor(v.length / 2);
  return v.length % 2 ? v[i] : (v[i - 1] + v[i]) / 2;
}

export function linreg(xs, ys) {
  const n = xs.length;
  if (n < 2) return null;
  const mx = mean(xs), my = mean(ys);
  let sxx = 0, sxy = 0, syy = 0;
  for (let i = 0; i < n; i++) {
    sxx += (xs[i] - mx) ** 2;
    sxy += (xs[i] - mx) * (ys[i] - my);
    syy += (ys[i] - my) ** 2;
  }
  if (sxx === 0) return null;
  const b = sxy / sxx;
  const a = my - b * mx;
  const r = syy === 0 ? 0 : sxy / Math.sqrt(sxx * syy);
  return { a, b, r, r2: r * r, n };
}

// ---------- trend težine ----------
// Lokalna linearna regresija (tricube težine) oko svakog dana — glatka linija bez kašnjenja,
// otporna na dnevne oscilacije (voda, so, vreme merenja).
function localLinear(points, n, H = 7) {
  const out = new Array(n).fill(null);
  if (!points.length) return out;
  let lo = 0;
  for (let i = 0; i < n; i++) {
    let h = H;
    let sel;
    for (;;) {
      sel = [];
      while (lo < points.length && points[lo].t < i - 30) lo++;
      for (let j = lo; j < points.length && points[j].t <= i + h; j++) {
        if (Math.abs(points[j].t - i) <= h) sel.push(points[j]);
      }
      if (sel.length >= 3 || h >= 21) break;
      h += 4;
    }
    if (!sel.length) continue;
    if (sel.length === 1) {
      out[i] = sel[0].w;
      continue;
    }
    let sw = 0, sx = 0, sy = 0;
    const ws = sel.map((p) => {
      const u = Math.abs(p.t - i) / (h + 1);
      return (1 - u * u * u) ** 3;
    });
    sel.forEach((p, k) => { sw += ws[k]; sx += ws[k] * p.t; sy += ws[k] * p.w; });
    const mx = sx / sw, my = sy / sw;
    let sxx = 0, sxy = 0;
    sel.forEach((p, k) => { sxx += ws[k] * (p.t - mx) ** 2; sxy += ws[k] * (p.t - mx) * (p.w - my); });
    let slope = sxx > 1e-9 ? sxy / sxx : 0;
    // ograniči nagib na ivicama (max ~0,3 kg/dan) da jedan ekstremni dan ne iskrivi kraj linije
    slope = Math.max(-0.3, Math.min(0.3, slope));
    out[i] = my + slope * (i - mx);
  }
  return out;
}

// ---------- model ----------

export function buildModel(days, settings) {
  const kcalPerKg = settings?.kcalPerKg || 7700;
  const keys = Object.keys(days).sort();
  const model = { days, settings, kcalPerKg, keys, empty: keys.length === 0, trend: new Map() };
  if (model.empty) return model;

  model.first = keys[0];
  model.last = keys[keys.length - 1];
  const wKeys = keys.filter((k) => isNum(days[k].weight));
  model.wKeys = wKeys;
  model.eatenKeys = keys.filter((k) => isNum(days[k].eaten));
  if (wKeys.length) {
    const t0 = wKeys[0];
    const pts = wKeys.map((k) => ({ t: diffDays(t0, k), w: days[k].weight }));
    const n = diffDays(t0, wKeys[wKeys.length - 1]) + 1;
    const arr = localLinear(pts, n);
    let k = t0;
    for (let i = 0; i < n; i++) {
      if (arr[i] !== null) model.trend.set(k, arr[i]);
      k = addDays(k, 1);
    }
    model.trendFirst = t0;
    model.trendLast = wKeys[wKeys.length - 1];
  }
  return model;
}

export function netOf(e) {
  if (!e || !isNum(e.eaten)) return null;
  return e.eaten - (isNum(e.bike) ? e.bike : 0);
}

export function trendAt(model, key) {
  const v = model.trend.get(key);
  return isNum(v) ? v : null;
}

// Težina za preračun g/kg: trend tog dana, inače izmerena težina, inače najbliži trend
export function weightRef(model, key) {
  const t = trendAt(model, key);
  if (isNum(t)) return t;
  const w = model.days[key]?.weight;
  if (isNum(w)) return w;
  if (model.trendFirst && key < model.trendFirst) return trendAt(model, model.trendFirst);
  if (model.trendLast && key > model.trendLast) return trendAt(model, model.trendLast);
  return null;
}

// Statistika za period [start, end] (uključivo).
// Promena težine se meri od jutra prvog dana do jutra posle poslednjeg dana
// (jutarnja težina odražava unos prethodnog dana).
export function periodStats(model, start, end) {
  const { days, kcalPerKg } = model;
  const s = {
    start, end, nDays: diffDays(start, end) + 1, nEaten: 0, nBike: 0, nWeight: 0, nRide: 0,
    sumEaten: 0, sumBike: 0, sumNet: 0, weights: [],
    nProtein: 0, sumProtein: 0, nPerKg: 0, sumPerKg: 0, nTargetHit: 0, nPShare: 0, sumPShare: 0,
  };
  const target = model.settings?.proteinTarget ?? 1.6;
  for (let k = start; k <= end; k = addDays(k, 1)) {
    const e = days[k];
    if (!e) continue;
    if (isNum(e.protein)) {
      s.nProtein++; s.sumProtein += e.protein;
      const wRef = weightRef(model, k);
      if (isNum(wRef)) { const pk = e.protein / wRef; s.nPerKg++; s.sumPerKg += pk; if (pk >= target - 1e-9) s.nTargetHit++; }
      if (isNum(e.eaten) && e.eaten > 0) { s.nPShare++; s.sumPShare += (e.protein * 4) / e.eaten; }
    }
    if (isNum(e.eaten)) { s.nEaten++; s.sumEaten += e.eaten; s.sumNet += netOf(e); }
    if (isNum(e.bike)) { s.nBike++; s.sumBike += e.bike; if (e.bike > 0) s.nRide++; }
    if (isNum(e.weight)) { s.nWeight++; s.weights.push(e.weight); }
  }
  s.avgEaten = s.nEaten ? s.sumEaten / s.nEaten : null;
  s.avgBike = s.nBike ? s.sumBike / s.nBike : null;
  s.avgNet = s.nEaten ? s.sumNet / s.nEaten : null;
  s.avgProtein = s.nProtein ? s.sumProtein / s.nProtein : null;
  s.avgProteinPerKg = s.nPerKg ? s.sumPerKg / s.nPerKg : null;
  s.proteinPct = s.nPShare ? s.sumPShare / s.nPShare : null;
  s.proteinHitRate = s.nPerKg ? s.nTargetHit / s.nPerKg : null;
  s.avgWeight = mean(s.weights);
  s.minWeight = s.weights.length ? Math.min(...s.weights) : null;
  s.maxWeight = s.weights.length ? Math.max(...s.weights) : null;
  s.firstWeight = s.weights.length ? s.weights[0] : null;
  s.lastWeight = s.weights.length ? s.weights[s.weights.length - 1] : null;

  if (model.trendFirst) {
    const a = start > model.trendFirst ? start : model.trendFirst;
    const endPlus = addDays(end, 1);
    const b = endPlus < model.trendLast ? endPlus : model.trendLast;
    if (b > a) {
      const ta = trendAt(model, a), tb = trendAt(model, b);
      if (isNum(ta) && isNum(tb)) {
        s.trendStart = ta;
        s.trendEnd = tb;
        s.change = tb - ta;
        s.span = diffDays(a, b);
        s.ratePerWeek = (s.change / s.span) * 7;
        // procena održavanja: prosečan neto unos minus energija sadržana u promeni težine
        let n = 0, sum = 0;
        for (let k = a; k < b; k = addDays(k, 1)) {
          const net = netOf(days[k]);
          if (isNum(net)) { n++; sum += net; }
        }
        s.coverage = n / s.span;
        if (s.span >= 7 && s.coverage >= 0.6) {
          s.maintenance = sum / n - (s.change * kcalPerKg) / s.span;
          s.maintReliable = s.span >= 14 && s.coverage >= 0.8;
        }
      }
    }
  }
  return s;
}

// Procena potrošnje (bez bicikla) za poslednjih `windowDays` dana sa podacima
export function currentMaintenance(model, windowDays = 28) {
  if (!model.trendLast || !model.eatenKeys?.length) return null;
  const lastIntake = model.eatenKeys[model.eatenKeys.length - 1];
  let end = lastIntake < model.trendLast ? lastIntake : addDays(model.trendLast, -1);
  let start = addDays(end, -(windowDays - 1));
  if (start < model.trendFirst) start = model.trendFirst;
  if (diffDays(start, end) < 9) return null;
  const s = periodStats(model, start, end);
  return isNum(s.maintenance) ? s : null;
}

// ---------- tabele po nedeljama / mesecima ----------

export function weeklyRows(model) {
  if (model.empty) return [];
  const rows = [];
  const lastKey = model.last > todayKey() ? model.last : todayKey();
  for (let w = weekStart(model.first); w <= lastKey; w = addDays(w, 7)) {
    const s = periodStats(model, w, addDays(w, 6));
    if (s.nEaten || s.nBike || s.nWeight) rows.push({ ...s, label: fmtWeekRange(w) });
  }
  return rows;
}

export function monthlyRows(model) {
  if (model.empty) return [];
  const rows = [];
  const lastKey = model.last > todayKey() ? model.last : todayKey();
  for (let m = monthStart(model.first); m <= lastKey; m = addMonths(m, 1)) {
    const s = periodStats(model, m, monthEnd(m));
    if (s.nEaten || s.nBike || s.nWeight) rows.push({ ...s, label: fmtMonth(m) });
  }
  return rows;
}

// ---------- periodi gojenja / mršavljenja (zigzag po trendu) ----------

export function trendSegments(model, threshold = 0.5) {
  if (!model.trendFirst) return [];
  const keys = [];
  const vals = [];
  for (let k = model.trendFirst; k <= model.trendLast; k = addDays(k, 1)) {
    const v = trendAt(model, k);
    if (isNum(v)) { keys.push(k); vals.push(v); }
  }
  if (vals.length < 10) return [];
  const pivots = [0];
  let dir = 0, cand = 0, minI = 0, maxI = 0;
  for (let i = 1; i < vals.length; i++) {
    const v = vals[i];
    if (dir === 0) {
      if (v < vals[minI]) minI = i;
      if (v > vals[maxI]) maxI = i;
      if (v - vals[minI] >= threshold) { if (minI !== 0) pivots.push(minI); dir = 1; cand = i; }
      else if (vals[maxI] - v >= threshold) { if (maxI !== 0) pivots.push(maxI); dir = -1; cand = i; }
    } else if (dir === 1) {
      if (v > vals[cand]) cand = i;
      else if (vals[cand] - v >= threshold) { pivots.push(cand); dir = -1; cand = i; }
    } else {
      if (v < vals[cand]) cand = i;
      else if (v - vals[cand] >= threshold) { pivots.push(cand); dir = 1; cand = i; }
    }
  }
  if (dir !== 0 && cand !== pivots[pivots.length - 1]) pivots.push(cand);
  if (pivots[pivots.length - 1] !== vals.length - 1) pivots.push(vals.length - 1);

  const segs = [];
  for (let p = 0; p < pivots.length - 1; p++) {
    const i = pivots[p], j = pivots[p + 1];
    if (j <= i) continue;
    const start = keys[i], end = keys[j];
    const change = vals[j] - vals[i];
    const span = diffDays(start, end);
    const type = change >= threshold ? 'gain' : change <= -threshold ? 'loss' : 'stable';
    const st = span >= 1 ? periodStats(model, start, addDays(end, -1)) : null;
    segs.push({
      start, end, span, change, type,
      ratePerWeek: span ? (change / span) * 7 : 0,
      avgEaten: st?.avgEaten, avgBike: st?.avgBike, avgNet: st?.avgNet, nEaten: st?.nEaten || 0,
      avgProtein: st?.avgProtein, avgProteinPerKg: st?.avgProteinPerKg, nProtein: st?.nProtein || 0,
      maintenance: st && st.nEaten >= span * 0.6 && span >= 7 ? st.avgNet - (change * model.kcalPerKg) / span : null,
      ongoing: j === vals.length - 1,
    });
  }
  return segs;
}

// ---------- zaključci ----------

function lastNDays(model, n) {
  const end = todayKey();
  return { start: addDays(end, -(n - 1)), end };
}

function insightOverview(model) {
  const totalDays = diffDays(model.first, model.last) + 1;
  const all = periodStats(model, model.first, model.last);
  const lines = [];
  lines.push(`Podaci od ${fmtMedium(model.first)} do ${fmtMedium(model.last)} (${daysWord(totalDays)}).`);
  lines.push(`Unos kalorija zabeležen za ${all.nEaten} dana, bicikl za ${all.nBike}, težina za ${all.nWeight}.`);
  if (isNum(all.avgEaten)) lines.push(`Prosečno uneto: ${fmtKcal(all.avgEaten)} kcal/dan, bicikl: ${fmtKcal(all.avgBike)} kcal/dan, neto: ${fmtKcal(all.avgNet)} kcal/dan.`);
  if (isNum(all.avgProtein)) lines.push(`Proteini: prosečno ${Math.round(all.avgProtein)} g/dan${isNum(all.avgProteinPerKg) ? ` (${fmtNum(all.avgProteinPerKg, 1)} g/kg)` : ''}, zabeleženo za ${all.nProtein} dana.`);
  if (isNum(all.change)) {
    lines.push(`Promena težine (po trendu): ${fmtKg(all.change, { sign: true })} kg — od ${fmtKg(all.trendStart)} do ${fmtKg(all.trendEnd)} kg.`);
  }
  if (all.sumBike > 0) lines.push(`Ukupno potrošeno na bicikli: ${fmtKcal(all.sumBike)} kcal ≈ ${fmtKg(all.sumBike / model.kcalPerKg)} kg masti.`);
  return { id: 'overview', title: 'Ukupno', lines };
}

function insightTrend(model) {
  if (!model.trendLast) return { id: 'trend', title: 'Trenutni trend', need: 'Unesi bar 10 jutarnjih merenja težine.' };
  const end = model.trendLast;
  const res = [];
  for (const n of [7, 14, 28, 90]) {
    const start = addDays(end, -n);
    if (start < model.trendFirst) continue;
    const ch = trendAt(model, end) - trendAt(model, start);
    res.push({ n, ch, rate: (ch / n) * 7 });
  }
  if (!res.length) return { id: 'trend', title: 'Trenutni trend', need: 'Potrebno je bar 7 dana merenja težine.' };
  const main = res.find((r) => r.n === 28) || res[res.length - 1];
  const dir = main.rate > 0.1 ? 'gain' : main.rate < -0.1 ? 'loss' : 'stable';
  const lines = [];
  const cur = trendAt(model, end);
  lines.push(`Trend težina: ${fmtKg(cur)} kg (poslednje merenje ${fmtKg(model.days[end].weight)} kg).`);
  lines.push(
    dir === 'gain' ? `U poslednjih ${main.n} dana težina raste ${fmtKg2(main.rate)} kg nedeljno.`
      : dir === 'loss' ? `U poslednjih ${main.n} dana težina pada ${fmtKg2(-main.rate)} kg nedeljno.`
        : `U poslednjih ${main.n} dana težina je stabilna (${fmtKg2(main.rate, { sign: true })} kg nedeljno).`,
  );
  const goal = model.settings?.goalWeight;
  if (isNum(goal) && isNum(cur)) {
    const diff = goal - cur;
    if (Math.abs(diff) < 0.3) lines.push(`Na cilju si (${fmtKg(goal)} kg).`);
    else if (Math.sign(diff) === Math.sign(main.rate) && Math.abs(main.rate) > 0.05) {
      const weeks = diff / main.rate;
      const eta = addDays(end, Math.round(weeks * 7));
      lines.push(`Ovim tempom cilj od ${fmtKg(goal)} kg dostižeš oko ${fmtMedium(eta)} (za ~${Math.round(weeks)} ned.).`);
    } else {
      lines.push(`Cilj ${fmtKg(goal)} kg: trenutni trend ide u suprotnom smeru ili je prespor.`);
    }
  } else if (Math.abs(main.rate) > 0.1) {
    lines.push(`Ako se nastavi ovako, za mesec dana: ~${fmtKg(cur + (main.rate * 30) / 7)} kg.`);
  }
  return {
    id: 'trend', title: 'Trenutni trend', level: dir === 'gain' ? 'warn' : dir === 'loss' ? 'good' : 'info', lines,
    table: { head: ['Period', 'Promena', 'kg/ned.'], rows: res.map((r) => [`${r.n} dana`, fmtKg(r.ch, { sign: true }) + ' kg', fmtKg2(r.rate, { sign: true })]) },
  };
}

function insightMaintenance(model) {
  const m28 = currentMaintenance(model, 28);
  const all = model.trendFirst && model.eatenKeys.length ? periodStats(model, model.first, model.last) : null;
  if (!m28 && !isNum(all?.maintenance)) {
    return { id: 'maint', title: 'Tvoja potrošnja (održavanje)', need: 'Potrebno je bar ~2 nedelje unosa kalorija i merenja težine.' };
  }
  const main = m28 || all;
  const maint = main.maintenance;
  const avgBike = isNum(main.avgBike) ? main.avgBike : 0;
  const lines = [];
  lines.push(`Procena: tvoje telo troši oko ${fmtKcal(maint)} kcal/dan bez bicikla (na osnovu ${daysWord(main.span)}: prosečan neto unos ${fmtKcal(main.avgNet)} kcal, promena težine ${fmtKg(main.change, { sign: true })} kg).`);
  lines.push(`Sa tvojom prosečnom vožnjom (${fmtKcal(avgBike)} kcal) težina bi stajala pri unosu od ~${fmtKcal(maint + avgBike)} kcal/dan.`);
  lines.push(`Za −0,5 kg nedeljno: ~${fmtKcal(maint + avgBike - 0.5 * model.kcalPerKg / 7)} kcal/dan uneto (uz istu vožnju).`);
  if (m28 && isNum(all?.maintenance) && all.span > 45) {
    lines.push(`Za ceo period (${daysWord(all.span)}) procena je ${fmtKcal(all.maintenance)} kcal/dan.`);
  }
  if (!main.maintReliable) lines.push('Procena je okvirna — biće tačnija kada se skupi više dana sa kompletnim unosom.');
  return { id: 'maint', title: 'Tvoja potrošnja (održavanje)', lines };
}

function insightSegments(model) {
  const segs = trendSegments(model, 0.5);
  if (!segs.length) return { id: 'segments', title: 'Kada si se gojio, a kada mršavio', need: 'Potrebno je bar nekoliko nedelja merenja težine.' };
  const all = periodStats(model, model.first, model.last);
  const gains = segs.filter((s) => s.type === 'gain');
  const losses = segs.filter((s) => s.type === 'loss');
  const lines = [];
  if (!gains.length && !losses.length) {
    lines.push('Težina se nije menjala više od 0,5 kg — stabilan period.');
  } else {
    if (gains.length) {
      const g = mean(gains.map((s) => s.avgNet));
      lines.push(`Periodi gojenja: ${gains.length}, ukupno +${fmtKg(gains.reduce((s, x) => s + x.change, 0))} kg.${isNum(g) ? ` Prosečan neto unos tada: ${fmtKcal(g)} kcal/dan.` : ''}`);
    }
    if (losses.length) {
      const l = mean(losses.map((s) => s.avgNet));
      lines.push(`Periodi mršavljenja: ${losses.length}, ukupno ${fmtKg(losses.reduce((s, x) => s + x.change, 0))} kg.${isNum(l) ? ` Prosečan neto unos tada: ${fmtKcal(l)} kcal/dan.` : ''}`);
    }
    if (gains.length && losses.length) {
      const g = mean(gains.map((s) => s.avgNet)), l = mean(losses.map((s) => s.avgNet));
      if (isNum(g) && isNum(l)) lines.push(`Razlika između gojenja i mršavljenja: ~${fmtKcal(g - l)} kcal/dan neto.`);
    }
  }
  const rows = segs.slice().reverse().map((s) => [
    `${fmtMedium(s.start)} → ${s.ongoing ? 'danas' : fmtMedium(s.end)}`,
    (s.type === 'gain' ? '▲ ' : s.type === 'loss' ? '▼ ' : '● ') + fmtKg(s.change, { sign: true }) + ' kg',
    fmtKg2(s.ratePerWeek, { sign: true }),
    fmtKcal(s.avgEaten),
    fmtKcal(s.avgBike),
    isNum(s.avgNet) && isNum(all.avgNet) ? fmtKcal(s.avgNet - all.avgNet, { sign: true }) : '–',
  ]);
  return {
    id: 'segments', title: 'Kada si se gojio, a kada mršavio', lines,
    note: 'Periodi su određeni po trendu težine (promene veće od 0,5 kg). „vs prosek” = neto unos u odnosu na tvoj ukupni prosek.',
    table: { head: ['Period', 'Promena', 'kg/ned.', 'Uneto', 'Bicikl', 'vs prosek'], rows },
    segments: segs,
  };
}

function insightProtein(model) {
  const title = 'Proteini';
  const days = model.keys.filter((k) => isNum(model.days[k].protein));
  if (days.length < 7) return { id: 'protein', title, need: `Potrebno je bar 7 dana sa unetim proteinima (sada ${days.length}).` };
  const target = model.settings?.proteinTarget ?? 1.6;
  const all = periodStats(model, days[0], days[days.length - 1]);
  const lines = [];
  lines.push(`Prosečno ${Math.round(all.avgProtein)} g proteina dnevno${isNum(all.avgProteinPerKg) ? ` = ${fmtNum(all.avgProteinPerKg, 1)} g po kg telesne težine` : ''}${isNum(all.proteinPct) ? `, ${fmtPct(all.proteinPct)} kalorija dolazi iz proteina` : ''}.`);
  const last = periodStats(model, addDays(days[days.length - 1], -29), days[days.length - 1]);
  if (last.nProtein >= 7 && all.nProtein > last.nProtein + 7 && isNum(last.avgProteinPerKg) && isNum(all.avgProteinPerKg)) {
    lines.push(`Poslednjih 30 dana: ${Math.round(last.avgProtein)} g/dan (${fmtNum(last.avgProteinPerKg, 1)} g/kg).`);
  }
  const wNow = weightRef(model, model.trendLast || days[days.length - 1]);
  if (isNum(all.proteinHitRate)) {
    lines.push(`Cilj ${fmtNum(target, 1)} g/kg${isNum(wNow) ? ` (≈ ${Math.round(target * wNow)} g/dan pri sadašnjoj težini)` : ''} dostignut u ${fmtPct(all.proteinHitRate)} dana.`);
  }
  // sitost: dani sa najviše vs najmanje proteina
  let table = null;
  const pairs = days.map((k) => model.days[k]).filter((e) => isNum(e.eaten) && e.eaten > 0).map((e) => ({ p: e.protein, e: e.eaten, other: e.eaten - e.protein * 4 }));
  if (pairs.length >= 21) {
    const sorted = pairs.slice().sort((a, b) => a.p - b.p);
    const third = Math.floor(sorted.length / 3);
    const groups = [
      { name: `≤ ${sorted[third - 1].p} g`, g: sorted.slice(0, third) },
      { name: 'srednje', g: sorted.slice(third, sorted.length - third) },
      { name: `≥ ${sorted[sorted.length - third].p} g`, g: sorted.slice(sorted.length - third) },
    ];
    const lo = groups[0], hi = groups[2];
    const dOther = mean(hi.g.map((x) => x.other)) - mean(lo.g.map((x) => x.other));
    const dTotal = mean(hi.g.map((x) => x.e)) - mean(lo.g.map((x) => x.e));
    if (dOther < -100) lines.push(`U danima sa najviše proteina od ostale hrane uneseš ${fmtKcal(-dOther)} kcal manje nego u danima sa najmanje proteina — proteini te zasićuju i potiskuju ostalo (ukupno ${fmtKcal(dTotal, { sign: true })} kcal).`);
    else if (dOther > 100) lines.push(`Dani sa najviše proteina su kod tebe i dani većeg unosa uopšte: i od ostale hrane uneseš ${fmtKcal(dOther)} kcal više (ukupno ${fmtKcal(dTotal, { sign: true })} kcal). Više proteina tu ne smanjuje ostatak obroka.`);
    else lines.push(`Količina proteina ne menja mnogo koliko pojedeš ostale hrane (razlika ${fmtKcal(dOther, { sign: true })} kcal) — ukupna razlika u kalorijama dolazi uglavnom od samih proteina.`);
    table = {
      head: ['Proteini', 'Dana', 'Uneto', 'Bez prot.'],
      rows: groups.map((gr) => [gr.name, String(gr.g.length), fmtKcal(mean(gr.g.map((x) => x.e))), fmtKcal(mean(gr.g.map((x) => x.other)))]),
    };
  }
  // periodi gojenja vs mršavljenja
  const segs = trendSegments(model, 0.5).filter((x) => x.nProtein >= 5);
  const gain = segs.filter((x) => x.type === 'gain'), loss = segs.filter((x) => x.type === 'loss');
  if (gain.length && loss.length) {
    const g = mean(gain.map((x) => x.avgProteinPerKg)), l = mean(loss.map((x) => x.avgProteinPerKg));
    const gg = mean(gain.map((x) => x.avgProtein)), lg = mean(loss.map((x) => x.avgProtein));
    lines.push(`U periodima mršavljenja: ${Math.round(lg)} g/dan${isNum(l) ? ` (${fmtNum(l, 1)} g/kg)` : ''}; u periodima gojenja: ${Math.round(gg)} g/dan${isNum(g) ? ` (${fmtNum(g, 1)} g/kg)` : ''}.`);
  }
  if (isNum(all.avgProteinPerKg) && all.avgProteinPerKg < target - 0.2) {
    lines.push(`Prosek je ispod cilja — dovoljno proteina pri mršavljenju pomaže da se gubi mast, a ne mišići.`);
  }
  return {
    id: 'protein', title, lines, table,
    level: isNum(all.proteinHitRate) && all.proteinHitRate >= 0.7 ? 'good' : 'info',
    note: 'g/kg se računa prema trendu težine tog dana. „Bez prot.” = kalorije iz ostale hrane (ukupno − proteini × 4).',
  };
}

function insightWeeklyRelation(model) {
  const rows = weeklyRows(model).filter((w) => w.nEaten >= 5 && isNum(w.change) && w.span >= 6);
  if (rows.length < 6) return { id: 'relation', title: 'Veza unosa i promene težine', need: `Potrebno je bar 6 nedelja sa unosom (sada ${rows.length}).` };
  const xs = rows.map((r) => r.avgNet);
  const ys = rows.map((r) => r.ratePerWeek);
  const lr = linreg(xs, ys);
  if (!lr) return null;
  const lines = [];
  const per100 = lr.b * 100;
  const theory = (100 * 7) / model.kcalPerKg;
  lines.push(`Na osnovu ${rows.length} nedelja: svakih +100 kcal/dan neto donose ${fmtKg2(per100, { sign: true })} kg nedeljno (teorijski ${fmtKg2(theory, { sign: true })}).`);
  if (lr.b > 0) {
    const be = -lr.a / lr.b;
    if (be > 800 && be < 5000) lines.push(`Težina ti stoji (nula promene) pri neto unosu od ~${fmtKcal(be)} kcal/dan.`);
  }
  const strength = lr.r2 > 0.5 ? 'jaka' : lr.r2 > 0.25 ? 'umerena' : 'slaba';
  lines.push(`Povezanost je ${strength} (R² = ${lr.r2.toFixed(2).replace('.', ',')}).${lr.r2 <= 0.25 ? ' Na nedeljnom nivou na težinu utiču i voda, so i vreme merenja.' : ''}`);
  const sorted = rows.slice().sort((a, b) => b.ratePerWeek - a.ratePerWeek);
  const top = sorted.slice(0, 3), bottom = sorted.slice(-3).reverse();
  const tRows = [
    ...top.map((w) => ['▲ ' + w.label, fmtKg(w.change, { sign: true }), fmtKcal(w.avgEaten), fmtKcal(w.avgBike), fmtKcal(w.avgNet)]),
    ...bottom.map((w) => ['▼ ' + w.label, fmtKg(w.change, { sign: true }), fmtKcal(w.avgEaten), fmtKcal(w.avgBike), fmtKcal(w.avgNet)]),
  ];
  return {
    id: 'relation', title: 'Veza unosa i promene težine', lines,
    table: { head: ['Najveći rast / pad', 'kg', 'Uneto', 'Bicikl', 'Neto'], rows: tRows },
    scatter: rows.map((r) => ({ x: r.avgNet, y: r.ratePerWeek, label: r.label })), fit: lr,
  };
}

function insightNextMorning(model) {
  const { days } = model;
  const pairs = [];
  for (const k of model.eatenKeys) {
    const n = addDays(k, 1);
    if (isNum(days[k]?.weight) && isNum(days[n]?.weight)) pairs.push({ net: netOf(days[k]), dw: days[n].weight - days[k].weight });
  }
  if (pairs.length < 14) return { id: 'nextday', title: 'Vaga sledećeg jutra', need: `Potrebno je bar 14 dana sa unosom i merenjem dan za danom (sada ${pairs.length}).` };
  const sorted = pairs.slice().sort((a, b) => a.net - b.net);
  const third = Math.floor(sorted.length / 3);
  const low = sorted.slice(0, third), high = sorted.slice(sorted.length - third);
  const lowMax = low[low.length - 1].net, highMin = high[0].net;
  const lines = [];
  lines.push(`Posle dana sa neto unosom ispod ${fmtKcal(lowMax)} kcal, jutarnja težina je u proseku ${fmtKg2(mean(low.map((p) => p.dw)), { sign: true })} kg u odnosu na prethodno jutro.`);
  lines.push(`Posle dana iznad ${fmtKcal(highMin)} kcal: ${fmtKg2(mean(high.map((p) => p.dw)), { sign: true })} kg.`);
  const lr = linreg(pairs.map((p) => p.net), pairs.map((p) => p.dw));
  if (lr) lines.push(`Svakih +500 kcal u jednom danu ≈ ${fmtKg2(lr.b * 500, { sign: true })} kg na vagi sutradan (veći deo je voda i hrana u stomaku, ne mast — 500 kcal viška je ~${fmtKg2(500 / model.kcalPerKg)} kg masti).`);
  return { id: 'nextday', title: 'Vaga sledećeg jutra', lines };
}

function insightWeighTime(model) {
  const pts = [];
  for (const k of model.wKeys || []) {
    const h = timeToHours(model.days[k].wtime);
    const t = trendAt(model, k);
    if (isNum(h) && isNum(t)) pts.push({ h, r: model.days[k].weight - t });
  }
  if (pts.length < 10) return { id: 'wtime', title: 'Vreme merenja', need: `Potrebno je bar 10 merenja sa upisanim vremenom (sada ${pts.length}).` };
  const hs = pts.map((p) => p.h);
  const sd = std(hs);
  const lines = [];
  lines.push(`Prosečno vreme merenja: ${fmtHour(mean(hs))} (najranije ${fmtHour(Math.min(...hs))}, najkasnije ${fmtHour(Math.max(...hs))}).`);
  if (sd < 0.35) {
    lines.push('Meriš se uvek u približno isto vreme — odlično, rezultati su uporedivi.');
    return { id: 'wtime', title: 'Vreme merenja', level: 'good', lines };
  }
  const lr = linreg(hs, pts.map((p) => p.r));
  const buckets = [
    { name: 'pre 8h', f: (h) => h < 8 },
    { name: '8–10h', f: (h) => h >= 8 && h < 10 },
    { name: '10h i kasnije', f: (h) => h >= 10 },
  ].map((b) => {
    const sel = pts.filter((p) => b.f(p.h));
    return { ...b, n: sel.length, r: mean(sel.map((p) => p.r)) };
  }).filter((b) => b.n >= 3);
  if (lr) {
    const eff = lr.b;
    if (Math.abs(eff) >= 0.05) lines.push(`Svaki sat kasnije merenje pokazuje ${fmtKg2(eff, { sign: true })} kg u odnosu na trend.`);
    else lines.push('Vreme merenja (u okviru tvojih navika) nema primetan uticaj na rezultat.');
  }
  lines.push('Za najpouzdanije rezultate meri se odmah posle buđenja, posle toaleta, pre jela i pića.');
  return {
    id: 'wtime', title: 'Vreme merenja', lines,
    table: buckets.length >= 2 ? { head: ['Merenje', 'Br.', 'vs trend'], rows: buckets.map((b) => [b.name, String(b.n), fmtKg2(b.r, { sign: true }) + ' kg']) } : null,
  };
}

function insightWeekdays(model) {
  const by = Array.from({ length: 7 }, () => ({ eaten: [], bike: [], net: [], res: [] }));
  for (const k of model.keys) {
    const e = model.days[k];
    const wd = weekday(k);
    if (isNum(e.eaten)) { by[wd].eaten.push(e.eaten); by[wd].net.push(netOf(e)); }
    if (isNum(e.bike)) by[wd].bike.push(e.bike);
    const t = trendAt(model, k);
    if (isNum(e.weight) && isNum(t)) by[wd].res.push(e.weight - t);
  }
  const minCount = Math.min(...by.map((b) => b.eaten.length));
  if (minCount < 3) return { id: 'weekdays', title: 'Dani u nedelji', need: 'Potrebno je bar 3 nedelje unosa kalorija.' };
  const order = [1, 2, 3, 4, 5, 6, 0];
  const avg = by.map((b) => ({ eaten: mean(b.eaten), bike: mean(b.bike), net: mean(b.net), res: b.res.length >= 3 ? mean(b.res) : null }));
  const hi = order.reduce((a, b) => (avg[b].eaten > avg[a].eaten ? b : a));
  const lo = order.reduce((a, b) => (avg[b].eaten < avg[a].eaten ? b : a));
  const wkEnd = mean([...by[6].eaten, ...by[0].eaten]);
  const wkDay = mean([1, 2, 3, 4, 5].flatMap((d) => by[d].eaten));
  const lines = [];
  lines.push(`Najviše jedeš: ${WEEKDAYS[hi]} (${fmtKcal(avg[hi].eaten)} kcal), najmanje: ${WEEKDAYS[lo]} (${fmtKcal(avg[lo].eaten)} kcal).`);
  if (isNum(wkEnd) && isNum(wkDay)) {
    const d = wkEnd - wkDay;
    if (Math.abs(d) >= 100) lines.push(`Vikendom uneseš ${fmtKcal(Math.abs(d))} kcal ${d > 0 ? 'više' : 'manje'} nego radnim danima — to je ~${fmtKg2((Math.abs(d) * 2) / model.kcalPerKg)} kg nedeljno.`);
    else lines.push('Vikendom i radnim danima jedeš približno isto.');
  }
  const resDays = order.filter((d) => isNum(avg[d].res));
  if (resDays.length >= 5) {
    const heavy = resDays.reduce((a, b) => (avg[b].res > avg[a].res ? b : a));
    if (avg[heavy].res >= 0.15) lines.push(`Na vagi si najteži ${WEEKDAYS_INSTR[heavy]} (${fmtKg2(avg[heavy].res, { sign: true })} kg iznad trenda).`);
  }
  return {
    id: 'weekdays', title: 'Dani u nedelji', lines,
    table: {
      head: ['Dan', 'Uneto', 'Bicikl', 'Neto', 'Vaga'],
      rows: order.map((d) => [WEEKDAYS_SHORT[d], fmtKcal(avg[d].eaten), fmtKcal(avg[d].bike), fmtKcal(avg[d].net), isNum(avg[d].res) ? fmtKg2(avg[d].res, { sign: true }) : '–']),
    },
    note: '„Vaga” = koliko je jutarnja težina tog dana u proseku iznad/ispod trenda.',
  };
}

function insightBike(model) {
  const pairs = model.keys.map((k) => model.days[k]).filter((e) => isNum(e.bike) && isNum(e.eaten));
  const bikes = model.keys.map((k) => model.days[k].bike).filter(isNum);
  if (bikes.length < 7) return { id: 'bike', title: 'Bicikl', need: 'Potrebno je bar 7 dana sa unetim biciklom.' };
  const rides = bikes.filter((b) => b > 0);
  const lines = [];
  lines.push(`Vozio si ${rides.length} od ${bikes.length} zabeleženih dana (${fmtPct(rides.length / bikes.length)}), prosečno ${fmtKcal(mean(rides))} kcal po vožnji.`);
  const last30 = lastNDays(model, 30);
  const s30 = periodStats(model, last30.start, last30.end);
  if (s30.nBike) lines.push(`Poslednjih 30 dana: ${fmtKcal(s30.sumBike)} kcal ukupno ≈ ${fmtKg2(s30.sumBike / model.kcalPerKg)} kg masti.`);
  if (pairs.length >= 14) {
    const med = median(pairs.map((p) => p.bike));
    const hi = pairs.filter((p) => p.bike > med), lo = pairs.filter((p) => p.bike <= med);
    if (hi.length >= 5 && lo.length >= 5) {
      const dB = mean(hi.map((p) => p.bike)) - mean(lo.map((p) => p.bike));
      const dE = mean(hi.map((p) => p.eaten)) - mean(lo.map((p) => p.eaten));
      if (dB > 50) {
        const comp = dE / dB;
        if (dE > 50) lines.push(`Na dane sa više vožnje (> ${fmtKcal(med)} kcal) pojedeš ${fmtKcal(dE)} kcal više — „vratiš” oko ${fmtPct(Math.min(comp, 2))} potrošenih kalorija.`);
        else if (dE < -50) lines.push(`Na dane sa više vožnje (> ${fmtKcal(med)} kcal) pojedeš čak ${fmtKcal(-dE)} kcal manje — vožnja ne podstiče prejedanje.`);
        else lines.push(`Na dane sa više vožnje jedeš približno isto — kalorije sa bicikla su čist minus.`);
      }
    }
  }
  return { id: 'bike', title: 'Bicikl', lines };
}

function insightConsistency(model) {
  const { start, end } = lastNDays(model, 30);
  const s = periodStats(model, start, end);
  const t = todayKey();
  // niz uzastopnih dana sa kompletnim unosom (do juče, ili do danas ako je danas kompletan)
  let streak = 0;
  const complete = (k) => {
    const e = model.days[k];
    return e && isNum(e.eaten) && isNum(e.bike) && isNum(e.weight);
  };
  let k = complete(t) ? t : addDays(t, -1);
  while (complete(k)) { streak++; k = addDays(k, -1); }
  const lines = [
    `Poslednjih 30 dana: kalorije ${s.nEaten}/30, bicikl ${s.nBike}/30, težina ${s.nWeight}/30.`,
    streak > 1 ? `Niz od ${daysWord(streak)} sa kompletnim unosom. 🔥` : 'Kompletan unos (kalorije + bicikl + težina) svaki dan daje najtačnije zaključke.',
  ];
  return { id: 'consistency', title: 'Doslednost unosa', level: s.nEaten >= 27 && s.nWeight >= 25 ? 'good' : 'info', lines };
}

export function buildInsights(model) {
  if (model.empty) return [];
  const factors = (m) => insightFactors(m, weeklyRows);
  const fns = [insightTrend, factors, insightTraining, insightMaintenance, insightSegments, insightProtein, insightWeeklyRelation, insightNextMorning, insightWeighTime, insightWeekdays, insightBike, insightConsistency, insightOverview];
  const out = [];
  for (const f of fns) {
    try {
      const r = f(model);
      if (r) out.push(r);
    } catch (e) {
      console.error('insight', f.name, e);
    }
  }
  return out;
}
