import { html } from 'htm/preact';
import { useEffect, useState } from 'preact/hooks';
import { setSettings, setMany, replaceAll, clearAll, exportJson } from '../store.js';
import { parseImport, toCsv, shareFile, saveToDocuments, backupName, IMPORT_FIELDS } from '../io.js';
import { isNative, permissionState, requestPermission, sendTest, pendingCount, scheduleReminders } from '../reminders.js';
import { isNum, parseNum, fmtKg } from '../format.js';
import { fmtMedium } from '../dates.js';
import { Icon, Switch, toast } from '../ui.js';
import { MODELS, getApiKey, setApiKey, getModel, setModel, testKey } from '../ai.js';
import { ApiKeyForm } from './chat.js';

function Reminders({ state }) {
  const s = state.settings;
  const [perm, setPerm] = useState('…');
  const [count, setCount] = useState(null);
  const refresh = async () => {
    setPerm(await permissionState());
    setCount(await pendingCount());
  };
  useEffect(() => { refresh(); }, [state]);

  async function allow() {
    const p = await requestPermission();
    setPerm(p);
    if (p === 'granted') { await scheduleReminders(state); refresh(); toast('Obaveštenja dozvoljena ✓'); }
    else toast('Dozvola nije data — uključi obaveštenja u podešavanjima telefona', 3500);
  }
  async function test() {
    const r = await sendTest();
    if (r === 'ok') toast('Obaveštenje stiže za 5 sekundi…');
    else if (r === 'web') toast('Obaveštenja rade samo u aplikaciji na telefonu');
    else toast('Obaveštenja nisu dozvoljena', 3000);
  }

  return html`<div class="card">
    <h2>${Icon.bell()} Podsetnici</h2>
    <div class="row" style="margin-bottom:12px">
      <div class="spacer">Uključeni podsetnici<div class="tiny muted">Javljaju se samo ako za taj dan još nema unosa</div></div>
      <${Switch} checked=${s.remindersOn} onChange=${(v) => setSettings({ remindersOn: v })} />
    </div>
    <div class="grid2">
      <div class="field"><label>Kalorije + bicikl</label>
        <input class="txt" type="time" value=${s.calTime} onChange=${(e) => e.currentTarget.value && setSettings({ calTime: e.currentTarget.value })} /></div>
      <div class="field"><label>Jutarnja težina</label>
        <input class="txt" type="time" value=${s.weightTime} onChange=${(e) => e.currentTarget.value && setSettings({ weightTime: e.currentTarget.value })} /></div>
    </div>
    <p class="small muted">
      ${perm === 'web' ? 'Podsetnici rade samo u Android aplikaciji.'
        : perm === 'granted' ? html`Obaveštenja dozvoljena ✓${isNum(count) ? ` · zakazano ${count} podsetnika unapred` : ''}`
          : 'Obaveštenja nisu dozvoljena.'}
    </p>
    <div class="row wrap">
      ${perm !== 'granted' && perm !== 'web' && html`<button class="btn small" onClick=${allow}>Dozvoli obaveštenja</button>`}
      <button class="btn small secondary" onClick=${test}>Probno obaveštenje</button>
    </div>
    <p class="note">Ako podsetnici kasne ili ne stižu: Podešavanja telefona → Aplikacije → CalorieAPP → Baterija → „Bez ograničenja”.</p>
  </div>`;
}

function ClaudeCard() {
  const [key, setKey] = useState(null);
  const [model, setM] = useState(null);
  const refresh = async () => { setKey(await getApiKey()); setM(await getModel()); };
  useEffect(() => { refresh(); }, []);
  if (key === null) return null;
  return html`<div class="card">
    <h2>${Icon.chat()} Claude (procena kalorija)</h2>
    ${key
      ? html`<p class="small" style="margin-top:0">API ključ je sačuvan: <span class="num muted">${key.slice(0, 10)}…${key.slice(-4)}</span></p>
        <div class="row wrap">
          <button class="btn small secondary" onClick=${async () => { try { await testKey(key); toast('Ključ radi ✓'); } catch (e) { toast(e?.status === 401 ? 'Ključ nije ispravan' : 'Provera nije uspela: ' + String(e?.message || e).slice(0, 100), 4000); } }}>Proveri ključ</button>
          <button class="btn small danger" onClick=${async () => { if (confirm('Ukloniti API ključ sa telefona?')) { await setApiKey(''); refresh(); toast('Ključ uklonjen'); } }}>Ukloni ključ</button>
        </div>`
      : html`<${ApiKeyForm} onSaved=${refresh} />`}
    <div class="field mt">
      <label>Model</label>
      <select class="txt" value=${model} onChange=${async (e) => { const v = e.currentTarget.value; setM(v); await setModel(v); toast('Model sačuvan'); }}>
        ${MODELS.map((m) => html`<option value=${m.id}>${m.label} — ${m.note}</option>`)}
      </select>
    </div>
    <p class="note">API se plaća posebno od claude.ai pretplate, po potrošnji (console.anthropic.com → Billing). Preporuka: postavi mesečni limit potrošnje.</p>
  </div>`;
}

function Goal({ state }) {
  const [g, setG] = useState(isNum(state.settings.goalWeight) ? String(state.settings.goalWeight).replace('.', ',') : '');
  const [pt, setPt] = useState(String(state.settings.proteinTarget ?? 1.6).replace('.', ','));
  const save = () => {
    const v = parseNum(g);
    if (g && (!isNum(v) || v < 25 || v > 400)) return toast('Neispravna težina');
    setSettings({ goalWeight: isNum(v) ? v : null });
    toast(isNum(v) ? `Cilj: ${fmtKg(v)} kg` : 'Cilj uklonjen');
  };
  const savePt = () => {
    const v = parseNum(pt);
    if (!isNum(v) || v < 0.5 || v > 3.5) return toast('Unesi broj između 0,5 i 3,5');
    setSettings({ proteinTarget: Math.round(v * 10) / 10 });
    toast(`Cilj proteina: ${String(Math.round(v * 10) / 10).replace('.', ',')} g/kg`);
  };
  return html`<div class="card">
    <h2>🎯 Ciljevi</h2>
    <div class="field">
      <label>Ciljna težina</label>
      <div class="row">
        <div class="inputwrap" style="flex:1">
          <input class="txt" inputmode="decimal" placeholder="npr. 78" value=${g} onInput=${(e) => setG(e.currentTarget.value)} />
          <span class="unit">kg</span>
        </div>
        <button class="btn" onClick=${save}>Sačuvaj</button>
      </div>
      <p class="note">Za projekciju („cilj dostižeš oko…”) i liniju na grafikonu težine.</p>
    </div>
    <div class="field" style="margin-bottom:0">
      <label>Cilj proteina po kg telesne težine</label>
      <div class="row">
        <div class="inputwrap" style="flex:1">
          <input class="txt" inputmode="decimal" value=${pt} onInput=${(e) => setPt(e.currentTarget.value)} />
          <span class="unit">g/kg</span>
        </div>
        <button class="btn" onClick=${savePt}>Sačuvaj</button>
      </div>
      <p class="note">Česta preporuka uz trening i mršavljenje je 1,6–2,2 g/kg. Koristi se u zaključcima i na grafikonu proteina.</p>
    </div>
  </div>`;
}

function Import({ state }) {
  const [text, setText] = useState('');
  const [override, setOverride] = useState(null);
  useEffect(() => setOverride(null), [text]);
  const parsed = text.trim() ? parseImport(text, override) : null;

  // promena značenja jedne kolone (polje može biti dodeljeno samo jednoj koloni)
  function setColumn(col, field) {
    const m = { ...(parsed?.map || {}) };
    for (const [f, i] of Object.entries(m)) if (i === col || f === field) delete m[f];
    if (field !== 'skip') m[field] = col;
    setOverride(m);
  }
  const fieldOfCol = (col) => Object.entries(parsed?.map || {}).find(([, i]) => i === col)?.[0] || 'skip';

  function onFile(e) {
    const file = e.currentTarget.files?.[0];
    if (!file) return;
    const r = new FileReader();
    r.onload = () => setText(String(r.result || ''));
    r.readAsText(file, 'utf-8');
    e.currentTarget.value = '';
  }

  async function doImport() {
    if (!parsed?.count && !parsed?.json?.training) return;
    if (parsed.json) {
      if (!confirm(`Vratiti rezervnu kopiju? Trenutni podaci (${Object.keys(state.days).length} dana) biće ZAMENJENI sa ${parsed.count} dana iz kopije.${parsed.json.training ? ' Zamenjuju se i treninzi i plan.' : ' Treninzi ostaju, jer ih u ovoj kopiji nema.'}`)) return;
      await replaceAll(parsed.json);
    } else {
      await setMany(parsed.entries, 'merge');
    }
    toast(`Uvezeno ${parsed.count} dana ✓`);
    setText('');
  }

  const keys = parsed?.entries ? Object.keys(parsed.entries).sort() : [];
  return html`<div class="card">
    <h2>📥 Uvoz starih podataka</h2>
    <p class="small muted" style="margin-top:0">Nalepi tabelu (npr. kopiranu iz Excel-a / Google Sheets) ili izaberi CSV fajl. Kolone se prepoznaju po zaglavlju (datum, kalorije, proteini, bicikl, težina, vreme), a ispod možeš ručno da izabereš šta je koja kolona. Prazna polja se preskaču, postojeći dani se dopunjuju.</p>
    <textarea class="txt" placeholder=${'datum;kalorije;proteini;bicikl;tezina;vreme\n01.10.2026;2350;145;420;84,6;07:30\n02.10.2026;2100;160;380;84,2;07:45'} value=${text} onInput=${(e) => setText(e.currentTarget.value)}></textarea>
    <div class="row wrap mt">
      <label class="btn small secondary" style="cursor:pointer">Izaberi fajl…<input type="file" accept=".csv,.txt,.tsv,.json,text/*,application/json" style="display:none" onChange=${onFile} /></label>
      ${text && html`<button class="btn small secondary" onClick=${() => setText('')}>Očisti</button>`}
    </div>
    ${parsed && html`<div class="mt small">
      ${parsed.count > 0 || parsed.json?.training
        ? html`<p style="margin:0 0 6px">${parsed.json ? 'Rezervna kopija (JSON): ' : ''}Pronađeno <b>${parsed.count}</b> dana${keys.length ? ` (${fmtMedium(keys[0])} – ${fmtMedium(keys[keys.length - 1])})` : ''}.</p>`
        : html`<p style="margin:0 0 6px">Nije pronađen nijedan ispravan red.</p>`}
      ${!parsed.json && parsed.ncols > 0 && html`<div class="tablewrap colmap"><table>
        <thead><tr>${Array.from({ length: parsed.ncols }, (_, i) => html`<th>
          <select value=${fieldOfCol(i)} onChange=${(e) => setColumn(i, e.currentTarget.value)}>
            <option value="skip">— preskoči —</option>
            ${IMPORT_FIELDS.map(([f, label]) => html`<option value=${f}>${label}</option>`)}
          </select>
          ${parsed.header && html`<div class="tiny muted hdr">${parsed.header[i] || ''}</div>`}
        </th>`)}</tr></thead>
        <tbody>${parsed.sample.map((r) => html`<tr>${Array.from({ length: parsed.ncols }, (_, i) => html`<td class=${fieldOfCol(i) === 'skip' ? 'dim' : ''}>${r[i] ?? ''}</td>`)}</tr>`)}</tbody>
      </table></div>
      <p class="note" style="margin-top:4px">Proveri prve redove: iznad svake kolone piše kako će biti uvezena.</p>`}
      ${parsed.errors.length > 0 && html`<details><summary>${parsed.errors.length} upozorenja</summary><div class="tiny muted">${parsed.errors.slice(0, 30).map((e) => html`<div>${e}</div>`)}</div></details>`}
      ${(parsed.count > 0 || parsed.json?.training) && html`<button class="btn block mt" onClick=${doImport}>${parsed.json ? 'Vrati rezervnu kopiju' : `Uvezi ${parsed.count} dana`}</button>`}
    </div>`}
  </div>`;
}

function Export({ state }) {
  const n = Object.keys(state.days).length;
  const nt = Object.keys(state.training.days).length;
  const run = async (fn) => {
    try {
      const r = await fn();
      if (typeof r === 'string' && r.startsWith('Documents')) toast('Sačuvano: ' + r, 3500);
    } catch (e) {
      if (!/cancel/i.test(String(e?.message || e))) toast(String(e?.message || e), 4000);
    }
  };
  return html`<div class="card">
    <h2>📤 Izvoz i rezervna kopija</h2>
    <p class="small muted" style="margin-top:0">Podaci (${n} dana${nt ? `, treninzi za ${nt} dana` : ''}) se čuvaju samo na ovom telefonu. Povremeno napravi rezervnu kopiju (npr. pošalji je sebi ili sačuvaj na Drive).</p>
    <div class="row wrap">
      <button class="btn small" disabled=${!n && !nt && !state.training.plan} onClick=${() => run(() => shareFile(backupName('json'), exportJson(), 'application/json'))}>Rezervna kopija (JSON)</button>
      <button class="btn small secondary" disabled=${!n} onClick=${() => run(() => shareFile(backupName('csv'), toCsv(state.days), 'text/csv'))}>Tabela (CSV)</button>
      ${isNative() && html`<button class="btn small secondary" disabled=${!n && !nt && !state.training.plan} onClick=${() => run(() => saveToDocuments(backupName('json'), exportJson()))}>Sačuvaj u Documents</button>`}
    </div>
    <p class="note">U JSON kopiji su i treninzi i plan; CSV ima samo kalorije, proteine, bicikl i težinu. Kopija se vraća preko „Uvoz” iznad (izaberi .json fajl).</p>
  </div>`;
}

function Advanced({ state }) {
  const [k, setK] = useState(String(state.settings.kcalPerKg));
  return html`<div class="card">
    <h2>⚙️ Napredno</h2>
    <div class="field">
      <label>Kalorija po kilogramu telesne mase</label>
      <div class="row">
        <input class="txt" inputmode="numeric" value=${k} onInput=${(e) => setK(e.currentTarget.value)} style="flex:1" />
        <button class="btn secondary" onClick=${() => { const v = parseNum(k); if (isNum(v) && v >= 3000 && v <= 9500) { setSettings({ kcalPerKg: Math.round(v) }); toast('Sačuvano'); } else toast('Unesi broj između 3000 i 9500'); }}>Sačuvaj</button>
      </div>
      <p class="note">Standardno 7700 kcal ≈ 1 kg masti. Koristi se za procenu potrošnje i projekcije.</p>
    </div>
    <hr />
    <button class="btn danger block" onClick=${async () => {
      if (!confirm('Obrisati SVE unete podatke? Ovo se ne može poništiti.')) return;
      if (!confirm('Sigurno? Preporuka: prvo napravi rezervnu kopiju.')) return;
      await clearAll();
      toast('Svi podaci obrisani');
    }}>Obriši sve podatke</button>
  </div>`;
}

export function SettingsView({ state }) {
  return html`
    <${Reminders} state=${state} />
    <${ClaudeCard} />
    <${Goal} state=${state} />
    <${Import} state=${state} />
    <${Export} state=${state} />
    <${Advanced} state=${state} />
    <p class="note center">CalorieAPP v1.8 · podaci ostaju na telefonu; samo poruke za Claude idu ka Anthropic API-ju</p>
  `;
}
