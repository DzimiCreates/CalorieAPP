import { html } from 'htm/preact';
import { useEffect, useState } from 'preact/hooks';
import { setDay, removeMeal, getState } from '../store.js';
import { addDays, todayKey, fmtLong, relativeLabel, nowTime, fmtShort, WEEKDAYS_SHORT, weekday } from '../dates.js';
import { isNum, parseNum, fmtKcal, fmtKg, fmtKg2 } from '../format.js';
import { netOf, trendAt } from '../analysis.js';
import { Icon, toast, weightDeltaClass } from '../ui.js';

function NumField({ label, value, onInput, unit, placeholder, decimal }) {
  return html`<div class="field">
    <label>${label}</label>
    <div class="inputwrap">
      <input class="big" type="text" inputmode=${decimal ? 'decimal' : 'numeric'} value=${value} placeholder=${placeholder}
        onInput=${(e) => onInput(e.currentTarget.value)} onFocus=${(e) => e.currentTarget.select()} />
      <span class="unit">${unit}</span>
    </div>
  </div>`;
}

const str = (v) => (isNum(v) ? String(v).replace('.', ',') : '');

export function EntryView({ state, model, maint, date, setDate, openBulk, openChat }) {
  const today = todayKey();
  const entry = state.days[date] || {};
  const [f, setF] = useState({});
  const [add, setAdd] = useState('');

  const reset = () => setF({
    weight: str(entry.weight), wtime: entry.wtime || '', eaten: str(entry.eaten), bike: str(entry.bike), note: entry.note || '',
  });
  useEffect(reset, [date]);

  const set = (k) => (v) => setF((p) => ({ ...p, [k]: v }));
  const dirty = (keys) => keys.some((k) => (f[k] ?? '') !== (k === 'wtime' || k === 'note' ? entry[k] || '' : str(entry[k])));

  async function saveWeight() {
    const w = parseNum(f.weight);
    if (f.weight && (!isNum(w) || w < 25 || w > 400)) return toast('Težina nije ispravna');
    let t = f.wtime;
    if (isNum(w) && !t && date === today) t = nowTime();
    await setDay(date, { weight: isNum(w) ? Math.round(w * 100) / 100 : null, wtime: isNum(w) ? t || null : null });
    setF((p) => ({ ...p, wtime: isNum(w) ? t || '' : '' }));
    toast(isNum(w) ? `Sačuvano: ${fmtKg(w)} kg` : 'Težina obrisana');
  }

  async function saveCalories() {
    const e = parseNum(f.eaten), b = parseNum(f.bike);
    if (f.eaten && (!isNum(e) || e < 0 || e > 15000)) return toast('Unete kalorije nisu ispravne');
    if (f.bike && (!isNum(b) || b < 0 || b > 6000)) return toast('Kalorije sa bicikla nisu ispravne');
    await setDay(date, { eaten: isNum(e) ? Math.round(e) : null, bike: isNum(b) ? Math.round(b) : null, note: f.note?.trim() || null });
    toast('Sačuvano ✓');
  }

  async function delMeal(m) {
    if (!confirm(`Ukloniti obrok „${m.title}” (${fmtKcal(m.kcal)} kcal)? Oduzeće se od ukupnog unosa.`)) return;
    await removeMeal(date, m.id);
    const e2 = getState().days[date] || {};
    setF((p) => ({ ...p, eaten: str(e2.eaten) }));
    toast(`Uklonjeno −${fmtKcal(m.kcal)} kcal`);
  }

  async function quickAdd() {
    const a = parseNum(add);
    if (!isNum(a) || a === 0) return;
    const cur = parseNum(f.eaten) || 0;
    const next = Math.max(0, Math.round(cur + a));
    setF((p) => ({ ...p, eaten: String(next) }));
    setAdd('');
    await setDay(date, { eaten: next });
    toast(`${a > 0 ? '+' : ''}${Math.round(a)} → ukupno ${next} kcal`);
  }

  // sažetak dana
  const net = netOf(entry);
  const prevW = (() => {
    for (let i = 1; i <= 14; i++) {
      const k = addDays(date, -i);
      if (isNum(state.days[k]?.weight)) return { k, w: state.days[k].weight };
    }
    return null;
  })();
  const dW = isNum(entry.weight) && prevW ? entry.weight - prevW.w : null;
  const tr = trendAt(model, date);
  const balance = isNum(net) && isNum(maint) ? net - maint : null;
  const goalUp = isNum(state.settings.goalWeight) && isNum(tr) && state.settings.goalWeight > tr;

  // propušteni dani (poslednjih 14, od početka praćenja)
  const missing = [];
  if (!model.empty) {
    for (let i = 1; i <= 14; i++) {
      const k = addDays(today, -i);
      if (k < model.first) break;
      const e = state.days[k] || {};
      const m = [!isNum(e.eaten) && 'kcal', !isNum(e.bike) && 'bicikl', !isNum(e.weight) && 'kg'].filter(Boolean);
      if (m.length) missing.push({ k, m });
    }
  }

  const rel = relativeLabel(date);
  return html`
    <div class="datenav">
      <button class="iconbtn" aria-label="Prethodni dan" onClick=${() => setDate(addDays(date, -1))}>${Icon.left()}</button>
      <div class="label">
        <strong>${rel || fmtShort(date) + ' ' + WEEKDAYS_SHORT[weekday(date)]}</strong>
        <span>${fmtLong(date)}</span>
        <input type="date" value=${date} max=${today} aria-label="Izaberi datum" onChange=${(e) => e.currentTarget.value && setDate(e.currentTarget.value)} />
      </div>
      <button class="iconbtn" aria-label="Sledeći dan" disabled=${date >= today} onClick=${() => setDate(addDays(date, 1))}>${Icon.right()}</button>
    </div>

    <div class="card">
      <h2>${Icon.scale()} Jutarnja težina ${isNum(entry.weight) ? html`<span class="sub">✓ uneto</span>` : null}</h2>
      <div class="grid2">
        <${NumField} label="Težina" unit="kg" decimal value=${f.weight ?? ''} placeholder=${prevW ? str(prevW.w) : '0,0'} onInput=${set('weight')} />
        <div class="field">
          <label>Vreme merenja</label>
          <input class="txt" type="time" value=${f.wtime ?? ''} onInput=${(e) => set('wtime')(e.currentTarget.value)} style="font-size:18px;padding:13px 12px" />
        </div>
      </div>
      <button class="btn block mt" disabled=${!dirty(['weight', 'wtime'])} onClick=${saveWeight}>Sačuvaj težinu</button>
    </div>

    <div class="card">
      <h2>${Icon.food()} Kalorije ${isNum(entry.eaten) && isNum(entry.bike) ? html`<span class="sub">✓ uneto</span>` : null}</h2>
      <${NumField} label="Uneto (hrana i piće)" unit="kcal" value=${f.eaten ?? ''} placeholder="0" onInput=${set('eaten')} />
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
      <${NumField} label="Potrošeno na bicikli" unit="kcal" value=${f.bike ?? ''} placeholder="0" onInput=${set('bike')} />
      <div class="field">
        <label>Napomena (opciono)</label>
        <input class="txt" type="text" value=${f.note ?? ''} placeholder="npr. slavlje, bolestan, putovanje…" onInput=${(e) => set('note')(e.currentTarget.value)} />
      </div>
      <button class="btn block" disabled=${!dirty(['eaten', 'bike', 'note'])} onClick=${saveCalories}>Sačuvaj kalorije</button>
    </div>

    ${(isNum(net) || isNum(entry.weight)) && html`<div class="card">
      <h2>Sažetak dana</h2>
      <div class="summary">
        <div><div class="v num">${fmtKcal(net)}</div><div class="l">neto kcal</div></div>
        <div><div class="v num ${balance === null ? '' : balance > 0 ? 'up-bad' : 'down-good'}">${balance === null ? '–' : fmtKcal(balance, { sign: true })}</div><div class="l">${balance === null ? 'bilans' : balance > 0 ? 'višak (procena)' : 'manjak (procena)'}</div></div>
        <div><div class="v num ${weightDeltaClass(dW, goalUp)}">${dW === null ? '–' : fmtKg(dW, { sign: true })}</div><div class="l">kg vs ${prevW ? fmtShort(prevW.k) : 'preth.'}</div></div>
      </div>
      ${isNum(tr) ? html`<p class="note">Trend težine za ovaj dan: ${fmtKg2(tr)} kg.${isNum(maint) ? ` Procenjena potrošnja bez bicikla: ${fmtKcal(maint)} kcal.` : ''}</p>` : null}
    </div>`}

    ${missing.length > 0 && html`<div class="card">
      <h2>Nedostaje unos <span class="sub">poslednjih 14 dana</span></h2>
      <div class="chips">
        ${missing.map(({ k, m }) => html`<button class="chip" onClick=${() => setDate(k)}>${fmtShort(k)} ${WEEKDAYS_SHORT[weekday(k)]} · <span class="muted">${m.join(', ')}</span></button>`)}
      </div>
    </div>`}

    <button class="btn secondary block mt" onClick=${openBulk}>${Icon.table()} Tabelarni unos za više dana</button>
    <p class="note center">Za ranije dane: strelice ili dodir na datum gore, ili tabelarni unos / uvoz iz fajla (Podešavanja).</p>
  `;
}
