import { html } from 'htm/preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { setMany, getState } from '../store.js';
import { addMonths, monthStart, monthEnd, daysInRange, todayKey, fmtMonth, weekday, WEEKDAYS_SHORT, parseKey } from '../dates.js';
import { isNum, parseNum } from '../format.js';
import { Icon, toast } from '../ui.js';

const str = (v) => (isNum(v) ? String(v).replace('.', ',') : '');
const LIMITS = { eaten: [0, 15000], protein: [0, 600], bike: [0, 6000], weight: [25, 400] };

// Vraća { ok, value } — value null znači "obriši vrednost"
function validate(f, raw) {
  if (raw.trim() === '') return { ok: true, value: null };
  const v = parseNum(raw);
  const [lo, hi] = LIMITS[f];
  if (!isNum(v) || v < lo || v > hi) return { ok: false };
  return { ok: true, value: f === 'weight' ? Math.round(v * 100) / 100 : Math.round(v) };
}

// Tabelarni unos za ceo mesec — svaka izmena se čuva automatski
export function BulkView({ state }) {
  const today = todayKey();
  const [month, setMonth] = useState(monthStart(today));
  const [edits, setEdits] = useState({}); // tekst dok se kuca: { datum: { polje: tekst } }
  const [bad, setBad] = useState({}); // neispravna polja: { 'datum|polje': true }
  const [status, setStatus] = useState(null); // 'pending' | 'saved' | null
  const pending = useRef(new Map()); // 'datum|polje' -> tekst koji čeka čuvanje
  const timer = useRef(null);

  // Upisuje sve izmene koje čekaju (poziva se posle kratke pauze u kucanju, pri napuštanju polja,
  // promeni meseca, zatvaranju tabele i kada aplikacija ode u pozadinu)
  const flush = useRef(null);
  flush.current = async () => {
    clearTimeout(timer.current);
    timer.current = null;
    if (!pending.current.size) return;
    const items = [...pending.current.entries()];
    pending.current.clear();
    const days = getState().days;
    const out = {};
    const badNext = {};
    for (const [id, raw] of items) {
      const [k, f] = id.split('|');
      const r = validate(f, raw);
      badNext[id] = !r.ok;
      if (!r.ok) continue;
      const old = isNum(days[k]?.[f]) ? days[k][f] : null;
      if (r.value === old) continue;
      out[k] = { ...(out[k] || {}), [f]: r.value };
      if (f === 'weight' && r.value === null) out[k].wtime = null;
    }
    setBad((b) => {
      const n = { ...b };
      for (const [id, isBad] of Object.entries(badNext)) { if (isBad) n[id] = true; else delete n[id]; }
      return n;
    });
    if (Object.values(badNext).some(Boolean)) toast('Neispravna vrednost (crveno polje) nije sačuvana', 3000);
    if (Object.keys(out).length) await setMany(out);
    setStatus(pending.current.size ? 'pending' : 'saved');
  };
  const flushNow = () => flush.current();

  // sačuvaj pri zatvaranju tabele i kada aplikacija ode u pozadinu
  useEffect(() => {
    const onHide = () => { if (document.visibilityState === 'hidden') flushNow(); };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', flushNow);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', flushNow);
      flushNow();
    };
  }, []);

  function changeMonth(n) {
    flushNow();
    setEdits({});
    setMonth(addMonths(month, n));
  }

  const end = monthEnd(month) < today ? monthEnd(month) : today;
  const keys = month <= today ? daysInRange(month, end).reverse() : [];

  const val = (k, f) => (edits[k] && f in edits[k] ? edits[k][f] : str(state.days[k]?.[f]));
  const onEdit = (k, f) => (e) => {
    const v = e.currentTarget.value;
    setEdits((p) => ({ ...p, [k]: { ...(p[k] || {}), [f]: v } }));
    pending.current.set(`${k}|${f}`, v);
    setStatus('pending');
    clearTimeout(timer.current);
    timer.current = setTimeout(flushNow, 900);
  };
  const cell = (k, f, mode) => html`<td><input inputmode=${mode} class=${bad[`${k}|${f}`] ? 'bad' : ''}
    value=${val(k, f)} onInput=${onEdit(k, f)} onBlur=${flushNow} /></td>`;

  return html`
    <div class="datenav">
      <button class="iconbtn" aria-label="Prethodni mesec" onClick=${() => changeMonth(-1)}>${Icon.left()}</button>
      <div class="label"><strong>${fmtMonth(month)}</strong><span>tabelarni unos</span></div>
      <button class="iconbtn" aria-label="Sledeći mesec" disabled=${addMonths(month, 1) > today} onClick=${() => changeMonth(1)}>${Icon.right()}</button>
    </div>
    <div class="card">
      <p class="small muted" style="margin-top:0">Upiši vrednosti — sve se čuva automatski. Prazno polje = nema podatka.</p>
      <p class=${'autosave small ' + (status === 'pending' ? 'muted' : '')}>${status === 'pending' ? 'Čuvam…' : status === 'saved' ? html`${Icon.check()} Sve izmene su sačuvane` : ' '}</p>
      <div class="tablewrap bulk"><table>
        <thead><tr><th>Dan</th><th>Uneto kcal</th><th>Prot. g</th><th>Bicikl kcal</th><th>Težina kg</th></tr></thead>
        <tbody>
          ${keys.map((k) => {
            const wd = weekday(k);
            return html`<tr class=${wd === 0 || wd === 6 ? 'weekend' : ''}>
              <td>${parseKey(k).getDate()}. ${WEEKDAYS_SHORT[wd]}</td>
              ${cell(k, 'eaten', 'numeric')}
              ${cell(k, 'protein', 'numeric')}
              ${cell(k, 'bike', 'numeric')}
              ${cell(k, 'weight', 'decimal')}
            </tr>`;
          })}
        </tbody>
      </table></div>
    </div>
  `;
}
