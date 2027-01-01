import { html } from 'htm/preact';
import { useEffect, useState } from 'preact/hooks';
import { setDay, removeMeal, getState } from '../store.js';
import { addDays, todayKey, entryDayKey, fmtLong, relativeLabel, nowTime, fmtShort, WEEKDAYS_SHORT, weekday, DAY_START_HOUR } from '../dates.js';
import { isNum, parseNum, fmtKcal, fmtKg, fmtKg2, fmtNum } from '../format.js';
import { netOf, trendAt, weightRef } from '../analysis.js';
import { Icon, toast, weightDeltaClass } from '../ui.js';
import { TrainingSummaryCard } from './training.js';

function NumField({ label, value, onInput, unit, placeholder, decimal, hint, onBlur }) {
  return html`<div class="field">
    <label>${label}</label>
    <div class="inputwrap">
      <input class="big" type="text" inputmode=${decimal ? 'decimal' : 'numeric'} value=${value} placeholder=${placeholder}
        onInput=${(e) => onInput(e.currentTarget.value)} onFocus=${(e) => e.currentTarget.select()} onBlur=${onBlur || undefined} />
      <span class="unit">${unit}</span>
    </div>
    ${hint && html`<div class="tiny muted">${hint}</div>`}
  </div>`;
}

const str = (v) => (isNum(v) ? String(v).replace('.', ',') : '');

// Sat koji se osvežava (za automatsko vreme merenja)
function useClock(active) {
  const [now, setNow] = useState(nowTime());
  useEffect(() => {
    if (!active) return undefined;
    setNow(nowTime());
    const t = setInterval(() => setNow(nowTime()), 15000);
    return () => clearInterval(t);
  }, [active]);
  return now;
}

// ---------- težina (sa automatskim vremenom merenja) ----------

function WeightCard({ date, entry, prevW, compact }) {
  const autosave = !compact; // u punoj formi se čuva automatski pri napuštanju polja
  const [w, setW] = useState(str(entry.weight));
  const [time, setTime] = useState(entry.wtime || '');
  const [touched, setTouched] = useState(false);
  useEffect(() => { setW(str(entry.weight)); setTime(entry.wtime || ''); setTouched(false); }, [date, entry.weight, entry.wtime]);

  // Automatsko vreme: za današnji kalendarski dan dok težina nije sačuvana i dok vreme nije ručno menjano
  const auto = date === todayKey() && !isNum(entry.weight) && !touched;
  const clock = useClock(auto);
  const shownTime = auto ? clock : time;

  const dirty = w !== str(entry.weight) || (touched && time !== (entry.wtime || '') && (w || isNum(entry.weight)));

  async function save() {
    const v = parseNum(w);
    if (w && (!isNum(v) || v < 25 || v > 400)) return toast('Težina nije ispravna — nije sačuvana');
    const t = auto ? nowTime() : time;
    await setDay(date, { weight: isNum(v) ? Math.round(v * 100) / 100 : null, wtime: isNum(v) ? t || null : null });
    toast(isNum(v) ? `Sačuvano: ${fmtKg(v)} kg${t ? ` u ${t}` : ''}` : 'Težina obrisana');
  }

  return html`<div class="card">
    <h2>${Icon.scale()} Jutarnja težina ${!compact && isNum(entry.weight) ? html`<span class="sub">✓ uneto</span>` : null}</h2>
    <div class="grid2">
      <${NumField} label="Težina" unit="kg" decimal value=${w} placeholder=${prevW ? str(prevW.w) : '0,0'} onInput=${setW} onBlur=${autosave ? () => dirty && save() : null} />
      <div class="field">
        <label>Vreme merenja</label>
        <input class="txt" type="time" value=${shownTime} style="font-size:18px;padding:13px 12px"
          onInput=${(e) => { setTouched(true); setTime(e.currentTarget.value); }}
          onBlur=${autosave ? () => dirty && save() : null} />
        <div class="tiny muted">${auto ? 'automatski — dodirni za izmenu' : touched ? 'ručno podešeno' : ' '}</div>
      </div>
    </div>
    ${autosave
      ? html`<p class="tiny muted" style="margin:6px 0 0">Čuva se automatski kada pređeš na drugo polje.</p>`
      : html`<button class="btn block mt" disabled=${!dirty} onClick=${save}>Sačuvaj težinu</button>`}
  </div>`;
}

// ---------- pojedinačne kartice za početni ekran ----------

function EatenCard({ date, entry, openChat }) {
  const [v, setV] = useState(str(entry.eaten));
  const [p, setP] = useState(str(entry.protein));
  async function save() {
    const e = parseNum(v);
    if (!isNum(e) || e < 0 || e > 15000) return toast('Unesi ispravan broj kalorija');
    const pr = parseNum(p);
    if (p.trim() && (!isNum(pr) || pr < 0 || pr > 600)) return toast('Proteini nisu ispravni');
    await setDay(date, { eaten: Math.round(e), protein: isNum(pr) ? Math.round(pr) : null });
    toast(`Sačuvano: ${fmtKcal(e)} kcal${isNum(pr) ? ` · ${Math.round(pr)} g proteina` : ''}`);
  }
  return html`<div class="card">
    <h2>${Icon.food()} Uneto danas</h2>
    <div class="grid2">
      <${NumField} label="Kalorije" unit="kcal" value=${v} placeholder="0" onInput=${setV} />
      <${NumField} label="Proteini (opciono)" unit="g" value=${p} placeholder="0" onInput=${setP} />
    </div>
    <div class="mt"></div>
    <button class="btn block" disabled=${!v.trim()} onClick=${save}>Sačuvaj kalorije</button>
    <button class="btn small secondary block mt" onClick=${openChat}>${Icon.chat()} Opiši ili slikaj obrok Claude-u</button>
  </div>`;
}

function BikeCard({ date, entry }) {
  const [v, setV] = useState(str(entry.bike));
  async function save() {
    const b = parseNum(v);
    if (!isNum(b) || b < 0 || b > 6000) return toast('Unesi ispravan broj kalorija');
    await setDay(date, { bike: Math.round(b) });
    toast(`Sačuvano: bicikl ${fmtKcal(b)} kcal`);
  }
  return html`<div class="card">
    <h2>${Icon.bike()} Bicikl</h2>
    <${NumField} label="Potrošeno na bicikli" unit="kcal" value=${v} placeholder="0" onInput=${setV} hint="Unesi 0 ako danas nisi vozio." />
    <button class="btn block" disabled=${!v.trim()} onClick=${save}>Sačuvaj bicikl</button>
  </div>`;
}

// ---------- puna forma za kalorije (izmena / raniji dani) ----------

function CaloriesCard({ date, entry, openChat }) {
  // početne vrednosti odmah (ne u useEffect-u, koji bi obrisao brzo ukucan tekst); za drugi dan se kartica pravi iznova (key)
  const [f, setF] = useState(() => ({ eaten: str(entry.eaten), protein: str(entry.protein), bike: str(entry.bike), note: entry.note || '' }));
  const [add, setAdd] = useState('');
  const set = (k) => (v) => setF((p) => ({ ...p, [k]: v }));
  const dirty = (f.eaten ?? '') !== str(entry.eaten) || (f.protein ?? '') !== str(entry.protein) || (f.bike ?? '') !== str(entry.bike) || (f.note ?? '') !== (entry.note || '');

  async function save() {
    if (!dirty) return;
    const e = parseNum(f.eaten), b = parseNum(f.bike), pr = parseNum(f.protein);
    if (f.eaten && (!isNum(e) || e < 0 || e > 15000)) return toast('Unete kalorije nisu ispravne');
    if (f.protein && (!isNum(pr) || pr < 0 || pr > 600)) return toast('Proteini nisu ispravni');
    if (f.bike && (!isNum(b) || b < 0 || b > 6000)) return toast('Kalorije sa bicikla nisu ispravne');
    await setDay(date, { eaten: isNum(e) ? Math.round(e) : null, protein: isNum(pr) ? Math.round(pr) : null, bike: isNum(b) ? Math.round(b) : null, note: f.note?.trim() || null });
    toast('Sačuvano ✓');
  }

  async function delMeal(m) {
    if (!confirm(`Ukloniti obrok „${m.title}” (${fmtKcal(m.kcal)} kcal)? Oduzeće se od ukupnog unosa.`)) return;
    await removeMeal(date, m.id);
    const e2 = getState().days[date] || {};
    setF((p) => ({ ...p, eaten: str(e2.eaten), protein: str(e2.protein) }));
    toast(`Uklonjeno −${fmtKcal(m.kcal)} kcal`);
  }

  async function quickAdd() {
    const a = parseNum(add);
    if (!isNum(a) || a === 0) return;
    const next = Math.max(0, Math.round((parseNum(f.eaten) || 0) + a));
    setF((p) => ({ ...p, eaten: String(next) }));
    setAdd('');
    await setDay(date, { eaten: next });
    toast(`${a > 0 ? '+' : ''}${Math.round(a)} → ukupno ${next} kcal`);
  }

  return html`<div class="card">
    <h2>${Icon.food()} Kalorije ${isNum(entry.eaten) && isNum(entry.bike) ? html`<span class="sub">✓ uneto</span>` : null}</h2>
    <div class="grid2">
      <${NumField} label="Uneto (hrana i piće)" unit="kcal" value=${f.eaten ?? ''} placeholder="0" onInput=${set('eaten')} onBlur=${save} />
      <${NumField} label="Proteini" unit="g" value=${f.protein ?? ''} placeholder="0" onInput=${set('protein')} onBlur=${save} />
    </div>
    <div class="addrow">
      <input type="text" inputmode="numeric" placeholder="Dodaj obrok, npr. 450" value=${add} onInput=${(e) => setAdd(e.currentTarget.value)}
        onKeyDown=${(e) => e.key === 'Enter' && quickAdd()} />
      <button class="btn small secondary" onClick=${quickAdd}>+ Dodaj</button>
    </div>
    <button class="btn small secondary block mt" onClick=${openChat}>${Icon.chat()} Opiši ili slikaj obrok Claude-u</button>
    ${(entry.meals || []).length > 0 && html`<div class="meals-list">
      ${entry.meals.map((m) => html`<div class="meal-row">
        <span class="tiny muted num">${m.t}</span>
        <span class="name">${m.title}<span class="tiny muted"> · ${m.items.map((it) => it.name).join(', ')}</span></span>
        <span class="num">${fmtKcal(m.kcal)}</span>
        <button class="x" aria-label="Ukloni obrok" onClick=${() => delMeal(m)}>${Icon.x()}</button>
      </div>`)}
    </div>`}
    <div class="mt"></div>
    <${NumField} label="Potrošeno na bicikli" unit="kcal" value=${f.bike ?? ''} placeholder="0" onInput=${set('bike')} onBlur=${save} />
    <div class="field">
      <label>Napomena (opciono)</label>
      <input class="txt" type="text" value=${f.note ?? ''} placeholder="npr. slavlje, bolestan, putovanje…" onInput=${(e) => set('note')(e.currentTarget.value)} onBlur=${save} />
    </div>
    <p class="tiny muted" style="margin:0">Čuva se automatski kada pređeš na drugo polje.</p>
  </div>`;
}

// ---------- sažetak dana ----------

function DaySummary({ entry, maint, prevW, tr, goalUp }) {
  const net = netOf(entry);
  const wRef = isNum(tr) ? tr : isNum(entry.weight) ? entry.weight : prevW?.w;
  const protLine = isNum(entry.protein)
    ? `Proteini: ${entry.protein} g${isNum(wRef) ? ` (${fmtNum(entry.protein / wRef, 1)} g/kg)` : ''}${isNum(entry.eaten) && entry.eaten > 0 ? ` · ${Math.round((entry.protein * 4 * 100) / entry.eaten)}% kalorija` : ''}.`
    : '';
  const dW = isNum(entry.weight) && prevW ? entry.weight - prevW.w : null;
  const balance = isNum(net) && isNum(maint) ? net - maint : null;
  return html`<div class="summary">
    <div><div class="v num">${fmtKcal(net)}</div><div class="l">neto kcal</div></div>
    <div><div class="v num ${balance === null ? '' : balance > 0 ? 'up-bad' : 'down-good'}">${balance === null ? '–' : fmtKcal(balance, { sign: true })}</div><div class="l">${balance === null ? 'bilans' : balance > 0 ? 'višak (procena)' : 'manjak (procena)'}</div></div>
    <div><div class="v num ${weightDeltaClass(dW, goalUp)}">${dW === null ? '–' : fmtKg(dW, { sign: true })}</div><div class="l">kg vs ${prevW ? fmtShort(prevW.k) : 'preth.'}</div></div>
  </div>
  ${isNum(tr) || protLine ? html`<p class="note">${protLine} ${isNum(tr) ? `Trend težine: ${fmtKg2(tr)} kg.` : ''}${isNum(maint) ? ` Procenjena potrošnja bez bicikla: ${fmtKcal(maint)} kcal.` : ''}</p>` : null}`;
}

// ---------- ekran ----------

export function EntryView({ state, model, maint, date, setDate, openBulk, openChat, openTraining }) {
  const calToday = todayKey();
  const current = entryDayKey();
  const isCurrent = date === current;
  const entry = state.days[date] || {};
  const [editAll, setEditAll] = useState(false);
  useEffect(() => setEditAll(false), [date]);

  const prevW = (() => {
    for (let i = 1; i <= 14; i++) {
      const k = addDays(date, -i);
      if (isNum(state.days[k]?.weight)) return { k, w: state.days[k].weight };
    }
    return null;
  })();
  const tr = trendAt(model, date);
  const goalUp = isNum(state.settings.goalWeight) && isNum(tr) && state.settings.goalWeight > tr;

  const has = { weight: isNum(entry.weight), eaten: isNum(entry.eaten), bike: isNum(entry.bike) };
  const allDone = has.weight && has.eaten && has.bike;
  const compact = isCurrent && !editAll;

  const rel = relativeLabel(date);
  const header = html`<div class="datenav">
    <button class="iconbtn" aria-label="Prethodni dan" onClick=${() => setDate(addDays(date, -1))}>${Icon.left()}</button>
    <div class="label">
      <strong>${rel || fmtShort(date) + ' ' + WEEKDAYS_SHORT[weekday(date)]}</strong>
      <span>${fmtLong(date)}</span>
      <input type="date" value=${date} max=${calToday} aria-label="Izaberi datum" onChange=${(e) => e.currentTarget.value && setDate(e.currentTarget.value)} />
    </div>
    <button class="iconbtn" aria-label="Sledeći dan" disabled=${date >= calToday} onClick=${() => setDate(addDays(date, 1))}>${Icon.right()}</button>
  </div>`;

  // ---- početni ekran: samo ono što još nije uneto za tekući dan ----
  if (compact) {
    const doneBits = [
      has.weight && `težina ${fmtKg(entry.weight)} kg${entry.wtime ? ` (${entry.wtime})` : ''}`,
      has.eaten && `uneto ${fmtKcal(entry.eaten)} kcal${isNum(entry.protein) ? ` (${entry.protein} g proteina)` : ''}`,
      has.bike && `bicikl ${fmtKcal(entry.bike)} kcal`,
    ].filter(Boolean);
    return html`
      ${header}
      ${date !== calToday && html`<p class="note center" style="margin-top:0">Do ${String(DAY_START_HOUR).padStart(2, '0')}:00 unos se vodi za juče.</p>`}
      ${!has.weight && html`<${WeightCard} date=${date} entry=${entry} prevW=${prevW} compact />`}
      ${!has.eaten && html`<${EatenCard} date=${date} entry=${entry} openChat=${openChat} />`}
      ${!has.bike && html`<${BikeCard} date=${date} entry=${entry} />`}
      ${allDone
        ? html`<div class="card done-card">
            <div class="done-check">${Icon.check()}</div>
            <h2 style="justify-content:center">Sve je uneto za danas</h2>
            <p class="small muted center" style="margin-top:0">Novi unos očekujem sutra od ${String(DAY_START_HOUR).padStart(2, '0')}:00.</p>
            <${DaySummary} entry=${entry} maint=${maint} prevW=${prevW} tr=${tr} goalUp=${goalUp} />
          </div>`
        : doneBits.length > 0 && html`<p class="small muted center done-line">✓ ${doneBits.join(' · ')}</p>`}
      <${TrainingSummaryCard} tr=${state.training} date=${date} open=${openTraining} bw=${model.empty ? null : weightRef(model, date)} />
      <div class="center"><button class="linkbtn" onClick=${() => setEditAll(true)}>Izmeni unos ili raniji dani</button></div>
    `;
  }

  // ---- puna forma: izmena tekućeg dana ili unos za raniji dan ----
  const missing = [];
  if (!model.empty) {
    for (let i = 1; i <= 14; i++) {
      const k = addDays(current, -i);
      if (k < model.first) break;
      const e = state.days[k] || {};
      const m = [!isNum(e.eaten) && 'kcal', !isNum(e.bike) && 'bicikl', !isNum(e.weight) && 'kg'].filter(Boolean);
      if (m.length) missing.push({ k, m });
    }
  }
  const net = netOf(entry);

  return html`
    ${header}
    ${isCurrent
      ? html`<button class="btn secondary block" onClick=${() => setEditAll(false)}>${Icon.check()} Gotovo — nazad na početni ekran</button>`
      : html`<button class="btn secondary block" onClick=${() => setDate(current)}>${Icon.left()} Nazad na današnji unos</button>`}

    <${WeightCard} date=${date} entry=${entry} prevW=${prevW} />
    <${CaloriesCard} key=${date} date=${date} entry=${entry} openChat=${openChat} />

    ${(isNum(net) || isNum(entry.weight)) && html`<div class="card"><h2>Sažetak dana</h2>
      <${DaySummary} entry=${entry} maint=${maint} prevW=${prevW} tr=${tr} goalUp=${goalUp} />
    </div>`}

    ${missing.length > 0 && html`<div class="card">
      <h2>Nedostaje unos <span class="sub">poslednjih 14 dana</span></h2>
      <div class="chips">
        ${missing.map(({ k, m }) => html`<button class="chip" onClick=${() => setDate(k)}>${fmtShort(k)} ${WEEKDAYS_SHORT[weekday(k)]} · <span class="muted">${m.join(', ')}</span></button>`)}
      </div>
    </div>`}

    <button class="btn secondary block mt" onClick=${openBulk}>${Icon.table()} Tabelarni unos za više dana</button>
    <p class="note center">Za ranije dane: strelice ili dodir na datum gore, tabelarni unos ili uvoz iz fajla (Podešavanja).</p>
  `;
}
