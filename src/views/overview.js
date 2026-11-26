import { html } from 'htm/preact';
import { useMemo, useState } from 'preact/hooks';
import {
  addDays, todayKey, weekStart, monthStart, monthEnd, addMonths, daysInRange, fmtShort, fmtWeekRange, fmtMonth,
  WEEKDAYS_SHORT, weekday, MONTHS_SHORT, parseKey, diffDays,
} from '../dates.js';
import { isNum, fmtKcal, fmtKg, fmtKg2, fmtNum, fmtPct } from '../format.js';
import { periodStats, trendAt, netOf, weeklyRows, monthlyRows, mean, weightRef } from '../analysis.js';
import { ChartBox, weightConfig, caloriesConfig, balanceConfig, proteinConfig } from '../charts.js';
import { Icon, Tile, Table, weightDeltaClass } from '../ui.js';

// Procena održavanja za period: 28-dnevni prozor koji se završava krajem perioda, inače globalna
function maintFor(model, end, fallback) {
  if (model.empty || !model.trendFirst) return fallback;
  const e = end < model.trendLast ? end : addDays(model.trendLast, -1);
  let s = addDays(e, -27);
  if (s < model.trendFirst) s = model.trendFirst;
  if (diffDays(s, e) < 13) return fallback;
  const st = periodStats(model, s, e);
  return isNum(st.maintenance) ? st.maintenance : fallback;
}

function Tiles({ st, maint, goalUp, period }) {
  const bal = isNum(st.avgNet) && isNum(maint) ? st.avgNet - maint : null;
  return html`<div class="tiles">
    <${Tile} label="Prosečno uneto" value=${fmtKcal(st.avgEaten)} unit="kcal" delta=${`${st.nEaten} od ${st.nDays} dana`} />
    <${Tile} label="Prosečno bicikl" value=${fmtKcal(st.avgBike)} unit="kcal" delta=${st.sumBike ? `ukupno ${fmtKcal(st.sumBike)} kcal` : null} />
    <${Tile} label="Prosečno neto" value=${fmtKcal(st.avgNet)} unit="kcal"
      delta=${bal === null ? 'uneto − bicikl' : `${bal > 0 ? 'višak' : 'manjak'} ~${fmtKcal(Math.abs(bal))} kcal/dan`}
      deltaClass=${bal === null ? 'muted' : bal > 0 ? 'up-bad' : 'down-good'} />
    <${Tile} label=${`Promena težine (${period})`} value=${isNum(st.change) ? fmtKg(st.change, { sign: true }) : '–'} unit="kg"
      delta=${isNum(st.ratePerWeek) ? `${fmtKg2(st.ratePerWeek, { sign: true })} kg/nedeljno · trend` : st.nWeight ? `prosek ${fmtKg(st.avgWeight)} kg` : 'nema merenja'}
      deltaClass=${weightDeltaClass(st.change, goalUp)} />
    ${st.nProtein > 0 && html`<${Tile} wide label="Prosečno proteini" value=${String(Math.round(st.avgProtein))} unit="g/dan"
      delta=${[isNum(st.avgProteinPerKg) && `${fmtNum(st.avgProteinPerKg, 1)} g/kg`, isNum(st.proteinPct) && `${fmtPct(st.proteinPct)} kalorija`, isNum(st.proteinHitRate) && `cilj dostignut ${st.nTargetHit}/${st.nPerKg} dana`].filter(Boolean).join(' · ')} />`}
  </div>`;
}

function PeriodView({ model, state, mode, anchor, setAnchor, maintNow, openDay }) {
  const today = todayKey();
  const start = mode === 'week' ? weekStart(anchor) : monthStart(anchor);
  const end = mode === 'week' ? addDays(start, 6) : monthEnd(anchor);
  const shownEnd = end < today ? end : today;
  const label = mode === 'week' ? fmtWeekRange(start) : fmtMonth(start);
  const nextStart = mode === 'week' ? addDays(start, 7) : addMonths(start, 1);
  const prevStart = mode === 'week' ? addDays(start, -7) : addMonths(start, -1);

  const data = useMemo(() => {
    const st = periodStats(model, start, end);
    const keys = start <= today ? daysInRange(start, shownEnd) : [];
    const maint = maintFor(model, end, maintNow);
    const labels = keys.map((k) => (mode === 'week' ? `${WEEKDAYS_SHORT[weekday(k)]} ${parseKey(k).getDate()}.` : `${parseKey(k).getDate()}.`));
    const raw = keys.map((k) => (isNum(state.days[k]?.weight) ? state.days[k].weight : null));
    const trend = keys.map((k) => trendAt(model, k));
    const eaten = keys.map((k) => (isNum(state.days[k]?.eaten) ? state.days[k].eaten : null));
    const bike = keys.map((k) => (isNum(state.days[k]?.bike) ? state.days[k].bike : null));
    const balance = keys.map((k) => { const n = netOf(state.days[k]); return isNum(n) && isNum(maint) ? n - maint : null; });
    const protein = keys.map((k) => (isNum(state.days[k]?.protein) ? state.days[k].protein : null));
    const pTarget = state.settings.proteinTarget ?? 1.6;
    const target = keys.map((k) => { const w = weightRef(model, k); return isNum(w) ? Math.round(pTarget * w) : null; });
    return {
      st, keys, maint, hasProtein: protein.some(isNum),
      pCfg: protein.some(isNum) ? proteinConfig({ labels, protein, target }) : null,
      wCfg: raw.some(isNum) ? weightConfig({ labels, raw, trend, goal: state.settings.goalWeight }) : null,
      cCfg: eaten.some(isNum) || bike.some(isNum) ? caloriesConfig({ labels, eaten, bike }) : null,
      bCfg: balance.some(isNum) ? balanceConfig({ labels, balance }) : null,
    };
  }, [model, start, mode]);

  const { st, keys, maint, hasProtein } = data;
  const goalUp = isNum(state.settings.goalWeight) && isNum(st.trendEnd) && state.settings.goalWeight > st.trendEnd;
  const dash = { v: '–', cls: 'dim' };
  const rows = keys.slice().reverse().map((k) => {
    const e = state.days[k] || {};
    const n = netOf(e);
    return [
      `${WEEKDAYS_SHORT[weekday(k)]} ${fmtShort(k)}`,
      isNum(e.eaten) ? fmtKcal(e.eaten) : dash,
      ...(hasProtein ? [isNum(e.protein) ? String(e.protein) : dash] : []),
      isNum(e.bike) ? fmtKcal(e.bike) : dash,
      isNum(n) ? fmtKcal(n) : dash,
      isNum(e.weight) ? fmtKg(e.weight) : dash,
    ];
  });
  const rk = keys.slice().reverse();

  return html`
    <div class="datenav">
      <button class="iconbtn" aria-label="Prethodni period" onClick=${() => setAnchor(prevStart)}>${Icon.left()}</button>
      <div class="label"><strong>${label}</strong><span>${mode === 'week' ? 'nedelja' : 'mesec'}</span></div>
      <button class="iconbtn" aria-label="Sledeći period" disabled=${nextStart > today} onClick=${() => setAnchor(nextStart)}>${Icon.right()}</button>
    </div>
    <${Tiles} st=${st} maint=${maint} goalUp=${goalUp} period=${mode === 'week' ? 'nedelja' : 'mesec'} />
    ${data.wCfg && html`<div class="card"><h2>Težina <span class="sub">kg · tačke = merenja</span></h2><${ChartBox} config=${data.wCfg} height=${200} label="Grafikon težine" /></div>`}
    ${data.cCfg && html`<div class="card"><h2>Kalorije <span class="sub">kcal po danu</span></h2><${ChartBox} config=${data.cCfg} height=${210} label="Grafikon kalorija" /></div>`}
    ${data.pCfg && html`<div class="card"><h2>Proteini <span class="sub">g po danu · linija = cilj ${fmtNum(state.settings.proteinTarget ?? 1.6, 1)} g/kg</span></h2><${ChartBox} config=${data.pCfg} height=${190} label="Grafikon proteina" /></div>`}
    ${data.bCfg && html`<div class="card"><h2>Dnevni bilans <span class="sub">vs ~${fmtKcal(maint)} kcal potrošnje</span></h2>
      <${ChartBox} config=${data.bCfg} height=${170} label="Dnevni bilans kalorija" />
      <p class="note">Crveno = višak (neto unos iznad procenjene potrošnje), plavo = manjak. Potrošnja je procenjena iz tvojih podataka (bez bicikla).</p>
    </div>`}
    ${keys.length ? html`<div class="card"><h2>Po danima <span class="sub">dodirni red za izmenu</span></h2>
      <${Table} head=${['Dan', 'Uneto', ...(hasProtein ? ['Prot.'] : []), 'Bicikl', 'Neto', 'kg']} rows=${rows}
        rowClass=${(i) => (rk[i] === today ? 'today' : '')}
        onRow=${(i) => openDay(rk[i])}
        total=${['Prosek', fmtKcal(st.avgEaten), ...(hasProtein ? [isNum(st.avgProtein) ? String(Math.round(st.avgProtein)) : '–'] : []), fmtKcal(st.avgBike), fmtKcal(st.avgNet), isNum(st.avgWeight) ? fmtKg(st.avgWeight) : '–']} />
    </div>` : html`<div class="empty">Nema podataka za ovaj period.</div>`}
  `;
}

function AllView({ model, state, maintNow }) {
  const [tab, setTab] = useState('weeks');
  const data = useMemo(() => {
    const st = periodStats(model, model.first, model.last);
    const maintAll = st.maintenance ?? maintNow;
    let wCfg = null;
    if (model.trendFirst) {
      const keys = daysInRange(model.trendFirst, model.trendLast);
      const labels = keys.map((k) => { const d = parseKey(k); return `${d.getDate()}. ${MONTHS_SHORT[d.getMonth()]}`; });
      wCfg = weightConfig({
        labels,
        raw: keys.map((k) => (isNum(state.days[k]?.weight) ? state.days[k].weight : null)),
        trend: keys.map((k) => trendAt(model, k)),
        goal: state.settings.goalWeight,
      });
    }
    const weeks = weeklyRows(model);
    const months = monthlyRows(model);
    const cCfg = weeks.some((w) => isNum(w.avgEaten)) ? caloriesConfig({
      labels: weeks.map((w) => fmtShort(w.start)),
      eaten: weeks.map((w) => w.avgEaten),
      bike: weeks.map((w) => w.avgBike),
      title: 'prosek/dan',
    }) : null;
    const pTarget = state.settings.proteinTarget ?? 1.6;
    const pCfg = weeks.some((w) => isNum(w.avgProtein)) ? proteinConfig({
      labels: weeks.map((w) => fmtShort(w.start)),
      protein: weeks.map((w) => (isNum(w.avgProtein) ? Math.round(w.avgProtein) : null)),
      target: weeks.map((w) => { const ww = isNum(w.trendEnd) ? w.trendEnd : w.avgWeight; return isNum(ww) ? Math.round(pTarget * ww) : null; }),
      title: 'prosek/dan',
    }) : null;
    return { st, maintAll, wCfg, cCfg, pCfg, weeks, months, hasProtein: st.nProtein > 0 };
  }, [model]);

  const { st, weeks, months } = data;
  const goalUp = isNum(state.settings.goalWeight) && isNum(st.trendEnd) && state.settings.goalWeight > st.trendEnd;
  const list = (tab === 'weeks' ? weeks : months).slice().reverse();
  const hasProtein = data.hasProtein;
  const rows = list.map((r) => [
    tab === 'weeks' ? fmtShort(r.start) + ' –' : (() => { const d = parseKey(r.start); return `${MONTHS_SHORT[d.getMonth()]} ${String(d.getFullYear()).slice(2)}`; })(),
    fmtKcal(r.avgEaten),
    ...(hasProtein ? [isNum(r.avgProtein) ? String(Math.round(r.avgProtein)) : { v: '–', cls: 'dim' }] : []),
    fmtKcal(r.avgBike),
    fmtKcal(r.avgNet),
    isNum(r.trendEnd) ? fmtKg(r.trendEnd) : isNum(r.avgWeight) ? fmtKg(r.avgWeight) : '–',
    { v: isNum(r.change) ? fmtKg(r.change, { sign: true }) : '–', cls: weightDeltaClass(r.change, goalUp) },
    isNum(r.maintenance) ? fmtKcal(r.maintenance) : { v: '–', cls: 'dim' },
  ]);

  return html`
    <${Tiles} st=${st} maint=${data.maintAll} goalUp=${goalUp} period="ukupno" />
    ${data.wCfg && html`<div class="card"><h2>Težina kroz vreme <span class="sub">kg</span></h2><${ChartBox} config=${data.wCfg} height=${230} label="Težina kroz vreme" /></div>`}
    ${data.cCfg && html`<div class="card"><h2>Kalorije po nedeljama <span class="sub">prosek po danu</span></h2><${ChartBox} config=${data.cCfg} height=${210} label="Kalorije po nedeljama" /></div>`}
    ${data.pCfg && html`<div class="card"><h2>Proteini po nedeljama <span class="sub">g/dan · linija = cilj</span></h2><${ChartBox} config=${data.pCfg} height=${190} label="Proteini po nedeljama" /></div>`}
    <div class="card">
      <div class="seg" style="margin-bottom:10px">
        <button class=${tab === 'weeks' ? 'active' : ''} onClick=${() => setTab('weeks')}>Po nedeljama</button>
        <button class=${tab === 'months' ? 'active' : ''} onClick=${() => setTab('months')}>Po mesecima</button>
      </div>
      <${Table} head=${[tab === 'weeks' ? 'Nedelja' : 'Mesec', 'Uneto', ...(hasProtein ? ['Prot.'] : []), 'Bicikl', 'Neto', 'kg', 'Δ kg', 'Potr.']} rows=${rows} />
      <p class="note">Vrednosti kcal${hasProtein ? ' i proteina (g)' : ''} su prosek po danu. „kg” = trend težine na kraju perioda, „Δ kg” = promena trenda, „Potr.” = procenjena dnevna potrošnja bez bicikla (kada ima dovoljno podataka).</p>
    </div>
  `;
}

export function OverviewView({ model, state, maintNow, openDay }) {
  const [mode, setMode] = useState('week');
  const [anchor, setAnchor] = useState(todayKey());
  if (model.empty) {
    return html`<div class="empty"><div class="big">📊</div><p>Još nema podataka.<br />Unesi prve vrednosti na ekranu „Unos” ili uvezi stare podatke u Podešavanjima.</p></div>`;
  }
  return html`
    <div class="seg" style="margin-top:6px">
      <button class=${mode === 'week' ? 'active' : ''} onClick=${() => setMode('week')}>Nedelja</button>
      <button class=${mode === 'month' ? 'active' : ''} onClick=${() => setMode('month')}>Mesec</button>
      <button class=${mode === 'all' ? 'active' : ''} onClick=${() => setMode('all')}>Sve</button>
    </div>
    ${mode === 'all'
      ? html`<${AllView} model=${model} state=${state} maintNow=${maintNow} />`
      : html`<${PeriodView} model=${model} state=${state} mode=${mode} anchor=${anchor} setAnchor=${setAnchor} maintNow=${maintNow} openDay=${openDay} />`}
  `;
}
