import { html } from 'htm/preact';
import { useEffect, useState } from 'preact/hooks';
import { setMany } from '../store.js';
import { addMonths, monthStart, monthEnd, daysInRange, todayKey, fmtMonth, weekday, WEEKDAYS_SHORT, parseKey } from '../dates.js';
import { isNum, parseNum } from '../format.js';
import { Icon, toast } from '../ui.js';

const str = (v) => (isNum(v) ? String(v).replace('.', ',') : '');

// Tabelarni unos za ceo mesec — brzo popunjavanje starih podataka
export function BulkView({ state, close }) {
  const today = todayKey();
  const [month, setMonth] = useState(monthStart(today));
  const [edits, setEdits] = useState({});

  useEffect(() => setEdits({}), [month]);

  const end = monthEnd(month) < today ? monthEnd(month) : today;
  const keys = month <= today ? daysInRange(month, end).reverse() : [];

  const val = (k, f) => (edits[k] && f in edits[k] ? edits[k][f] : str(state.days[k]?.[f]));
  const changed = (k, f) => edits[k] && f in edits[k] && edits[k][f] !== str(state.days[k]?.[f]);
  const onEdit = (k, f) => (e) => {
    const v = e.currentTarget.value;
    setEdits((p) => ({ ...p, [k]: { ...(p[k] || {}), [f]: v } }));
  };

  const nChanged = Object.keys(edits).filter((k) => ['eaten', 'protein', 'bike', 'weight'].some((f) => changed(k, f))).length;

  async function save() {
    const out = {};
    const errs = [];
    for (const [k, fields] of Object.entries(edits)) {
      const patch = {};
      for (const [f, raw] of Object.entries(fields)) {
        if (!changed(k, f)) continue;
        if (raw.trim() === '') { patch[f] = null; if (f === 'weight') patch.wtime = null; continue; }
        const v = parseNum(raw);
        const ok = isNum(v) && (f === 'weight' ? v >= 25 && v <= 400 : v >= 0 && v <= (f === 'bike' ? 6000 : f === 'protein' ? 600 : 15000));
        if (!ok) { errs.push(`${parseKey(k).getDate()}. — ${raw}`); continue; }
        patch[f] = f === 'weight' ? Math.round(v * 100) / 100 : Math.round(v);
      }
      if (Object.keys(patch).length) out[k] = patch;
    }
    if (errs.length) return toast('Neispravne vrednosti: ' + errs.slice(0, 3).join(', '), 3500);
    await setMany(out);
    setEdits({});
    toast(`Sačuvano ${Object.keys(out).length} dana ✓`);
  }

  return html`
    <div class="datenav">
      <button class="iconbtn" aria-label="Prethodni mesec" onClick=${() => setMonth(addMonths(month, -1))}>${Icon.left()}</button>
      <div class="label"><strong>${fmtMonth(month)}</strong><span>tabelarni unos</span></div>
      <button class="iconbtn" aria-label="Sledeći mesec" disabled=${addMonths(month, 1) > today} onClick=${() => setMonth(addMonths(month, 1))}>${Icon.right()}</button>
    </div>
    <div class="card">
      <p class="small muted" style="margin-top:0">Upiši vrednosti za dane u mesecu. Prazno polje = nema podatka. Promenjena polja su označena; sačuvaj na dnu.</p>
      <div class="tablewrap bulk"><table>
        <thead><tr><th>Dan</th><th>Uneto kcal</th><th>Prot. g</th><th>Bicikl kcal</th><th>Težina kg</th></tr></thead>
        <tbody>
          ${keys.map((k) => {
            const wd = weekday(k);
            return html`<tr class=${wd === 0 || wd === 6 ? 'weekend' : ''}>
              <td>${parseKey(k).getDate()}. ${WEEKDAYS_SHORT[wd]}</td>
              <td><input inputmode="numeric" class=${changed(k, 'eaten') ? 'changed' : ''} value=${val(k, 'eaten')} onInput=${onEdit(k, 'eaten')} /></td>
              <td><input inputmode="numeric" class=${changed(k, 'protein') ? 'changed' : ''} value=${val(k, 'protein')} onInput=${onEdit(k, 'protein')} /></td>
              <td><input inputmode="numeric" class=${changed(k, 'bike') ? 'changed' : ''} value=${val(k, 'bike')} onInput=${onEdit(k, 'bike')} /></td>
              <td><input inputmode="decimal" class=${changed(k, 'weight') ? 'changed' : ''} value=${val(k, 'weight')} onInput=${onEdit(k, 'weight')} /></td>
            </tr>`;
          })}
        </tbody>
      </table></div>
    </div>
    <div class="row" style="position:sticky;bottom:calc(var(--safe-bottom) + 72px);gap:8px">
      <button class="btn secondary" onClick=${close}>Nazad</button>
      <button class="btn" style="flex:1" disabled=${!nChanged} onClick=${save}>Sačuvaj${nChanged ? ` (${nChanged} dana)` : ''}</button>
    </div>
  `;
}
