import { html } from 'htm/preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { editTrainingDay, editPlan } from '../store.js';
import { addDays, weekStart, fmtShort, fmtLong, relativeLabel, parseKey, WEEKDAYS, WEEKDAYS_SHORT, weekday } from '../dates.js';
import { isNum, parseNum } from '../format.js';
import { Icon, Switch, toast } from '../ui.js';
import { guideOf, guideLinks } from '../exercises.js';
import {
  CATALOG, KINDS, KG_LABEL, DEFAULT_PLAN, planOf, exInfo, stepOf, doneOf, workoutOf, slotsOf, dayProgress, targetOf, nextOf,
  goalText, platesFor, history, planSlotOr, fatigue, trainingStats, groupSlots, durationOf, cardioDays, CARDIO_KCAL,
  PRESETS, PRESET_V, presetUpdate, workoutKcal, kcalRange, DEFAULT_BW, effortCheck, setsText, setKgOf,
} from '../training.js';

const str = (v) => (isNum(v) ? String(Math.round(v * 100) / 100).replace('.', ',') : '');
const uid = (p) => p + Date.now().toString(36);
const cap = (s) => s[0].toUpperCase() + s.slice(1);

// Broj koji se čuva dok kucaš; spoljna promena (dugmad +/−) se preuzima kada polje nije u fokusu
function NumInput({ value, onValue, decimal, ...rest }) {
  const [txt, setTxt] = useState(str(value));
  const focused = useRef(false);
  useEffect(() => { if (!focused.current) setTxt(str(value)); }, [value]);
  return html`<input type="text" autocomplete="off" inputmode=${decimal ? 'decimal' : 'numeric'} value=${txt} ...${rest}
    onFocus=${(e) => { focused.current = true; e.currentTarget.select(); }}
    onInput=${(e) => { const s = e.currentTarget.value; setTxt(s); const v = parseNum(s); if (!s.trim() || (isNum(v) && v >= 0)) onValue(v); }}
    onBlur=${() => { focused.current = false; setTxt(str(value)); }} />`;
}

function ExerciseOptions({ tr, only, current }) {
  const groups = {};
  for (const id of [...Object.keys(CATALOG), ...Object.keys(planOf(tr).custom || {})]) {
    const x = exInfo(tr, id);
    if (only && x.group !== only && id !== current) continue;
    const en = guideOf(id)?.en;
    (groups[x.group] ??= []).push([id, en ? `${x.name} · ${en}` : x.name]);
  }
  return Object.entries(groups).map(([g, list]) => html`<optgroup label=${g}>${list.map(([id, name]) => html`<option value=${id} selected=${id === current}>${name}</option>`)}</optgroup>`);
}

// ---------- vodič: šta je vežba i koja je mašina ----------

function GuideBox({ x, kind, name, open, setOpen, openChat }) {
  const g = guideOf(x);
  const links = guideLinks(x, kind);
  if (!g) return null;
  return html`<div class="guide">
    <button class="linkbtn guide-toggle" aria-expanded=${open ? 'true' : 'false'} onClick=${() => setOpen(!open)}>${open ? 'Sakrij uputstvo' : 'ⓘ Kako se radi i koja je mašina'}</button>
    ${open && html`<div class="guide-box">
      <p><b>Šta tražiš:</b> ${g.eq}</p>
      <ol>${g.how.map((h) => html`<li>${h}</li>`)}</ol>
      <p class="tiny muted"><b>Mišići:</b> ${g.m}</p>
      <div class="row wrap">
        <a class="btn small secondary" href=${links.video} target="_blank" rel="noopener">▶ Video</a>
        <a class="btn small secondary" href=${links.images} target="_blank" rel="noopener">🖼 Slike</a>
        ${openChat && html`<button class="btn small secondary" onClick=${() => openChat(`Kako da nađem mašinu i uradim vežbu „${name}” (${g.en})? Šaljem sliku sprave koju vidim u teretani.`)}>📷 Pitaj Claude-a</button>`}
      </div>
      <p class="tiny muted" style="margin:6px 0 0">Video i slike otvaraju pretragu na engleskom, jer tako ima najviše rezultata. U Claude-u možeš da slikaš spravu u teretani i pitaš šta je.</p>
    </div>`}
  </div>`;
}

// ---------- jedna vežba ----------

function ExerciseCard({ tr, date, slot, future, paired, kcal, openChat }) {
  const [swap, setSwap] = useState(false);
  const [help, setHelp] = useState(false);
  const e = tr.days[date]?.ex?.[slot.id] || {};
  const x = e.x || slot.x;
  const info = exInfo(tr, x);
  const kind = info.kind;
  const secs = kind === 'sek';
  const step = stepOf(slot, kind);
  const target = targetOf(tr, slot, x, date);
  const prev = target.prev;
  const done = e.done === true;
  const t = (done && e.t) || target.t;
  const sets = e.sets || [];
  const perSet = !secs && Array.isArray(e.setKg);

  const edit = (fn) => editTrainingDay(date, (d) => {
    // trening se vezuje za dan pri prvom unosu, da kasnija izmena plana ne promeni prošle dane
    if (!d.w) { const w = workoutOf(tr, date); if (w) d.w = w.id; }
    const q = (d.ex[slot.id] ??= { x });
    q.x = x;
    fn(q);
  });
  const change = (fn) => edit((q) => { fn(q); delete q.next; });
  const setKg = (q, v) => { if (isNum(v)) q.kg = v; else delete q.kg; };

  const yes = () => edit((q) => {
    if (q.done === true) { delete q.done; return; }
    q.done = true;
    if (!q.sets?.length) { q.t = target.t; setKg(q, target.kg); q.sets = Array(slot.n).fill(target.t); }
  });
  const no = () => edit((q) => { if (q.done === false) delete q.done; else q.done = false; });

  const next = done ? nextOf(tr, { ...e, x }, slot) : null;
  const adjust = (dt, dk) => edit((q) => {
    q.next = { t: Math.max(1, next.t + dt * (secs ? 5 : 1)), kg: dk ? Math.max(0, (next.kg || 0) + dk * step) : next.kg };
  });
  const plates = done && kind === 'sip' ? platesFor(e.kg) : null;
  const unit = secs ? '5 s' : 'pon.';

  return html`<div class=${'card ex' + (done ? ' good' : '')}>
    <div class="ex-head">
      <div class="spacer">
        <h3>${info.name}</h3>
        ${guideOf(x) && html`<div class="ex-en">${guideOf(x).en}</div>`}
        <div class="ex-goal num">${goalText(kind, done ? sets.length : slot.n, t, done ? null : target.kg)}${done && kcal > 0 ? html` <span class="ex-kcal">· ≈ ${Math.round(kcal)} kcal</span>` : ''}</div>
        <div class="tiny muted">${prev ? `Prošli put (${fmtShort(prev.key)}): ${setsText(prev.e, kind)}.` : 'Prvi put.'}${paired ? ' Bez pauze, odmah sledeća.' : slot.rest ? ` Pauza ${slot.rest}.` : ''}</div>
      </div>
      ${!future && html`<div class="yn" role="group" aria-label=${`Urađeno: ${info.name}`}>
        <button aria-pressed=${done ? 'true' : 'false'} class=${done ? 'on' : ''} onClick=${yes}>Da</button>
        <button aria-pressed=${e.done === false ? 'true' : 'false'} class=${e.done === false ? 'off' : ''} onClick=${no}>Ne</button>
      </div>`}
    </div>
    ${done && html`<div class="ex-log">
      ${!secs && html`<div class="field">
        <label>${KG_LABEL[kind]}</label>
        <div class="stepper">
          <button class="iconbtn" aria-label="Manje kilaže" onClick=${() => change((q) => setKg(q, isNum(q.kg) ? Math.max(0, q.kg - step) : null))}>−</button>
          <${NumInput} class="big num" decimal value=${e.kg} aria-label=${`Kilaža: ${info.name}`} placeholder="kg" onValue=${(v) => change((q) => setKg(q, v))} />
          <button class="iconbtn" aria-label="Više kilaže" onClick=${() => change((q) => { q.kg = isNum(q.kg) ? q.kg + step : kind === 'sip' ? 20 : step; })}>+</button>
        </div>
        ${plates && html`<div class="tiny muted">${plates.length ? `Po strani: ${plates.map(str).join(' + ')}` : 'Prazna šipka od 20 kg'}</div>`}
      </div>`}
      <div class="field">
        <label>${secs ? 'Sekunde' : 'Ponavljanja'} po seriji <span class="muted">(cilj ${str(t)})</span></label>
        <div class=${'sets' + (perSet ? ' per-set' : '')}>
          ${sets.map((v, i) => html`<div class="set-col" key=${i}>
            <${NumInput} class=${v >= t ? 'hit' : 'miss'} value=${v} aria-label=${`Serija ${i + 1}`}
              onValue=${(n) => change((q) => { q.sets[i] = n ?? 0; })} />
            ${perSet && html`<${NumInput} class=${'set-kg' + (isNum(e.setKg?.[i]) && e.setKg[i] !== e.kg ? ' diff' : '')} decimal value=${e.setKg?.[i] ?? null}
              placeholder=${isNum(e.kg) ? str(e.kg) : 'kg'} aria-label=${`Kilaža, serija ${i + 1}`}
              onValue=${(n) => change((q) => { q.setKg ??= q.sets.map(() => null); q.setKg[i] = isNum(n) && n !== q.kg ? n : null; })} />`}
          </div>`)}
          <button class="iconbtn" aria-label="Dodaj seriju" onClick=${() => change((q) => { q.sets.push(t); if (q.setKg) q.setKg.push(null); })}>+</button>
          ${sets.length > 1 && html`<button class="iconbtn" aria-label="Ukloni poslednju seriju" onClick=${() => change((q) => { q.sets.pop(); if (q.setKg) q.setKg.length = q.sets.length; })}>−</button>`}
        </div>
        ${perSet && html`<div class="tiny muted">Donji red je kilaža serije; prazno = ${isNum(e.kg) ? `${str(e.kg)} kg` : 'glavna kilaža'}. U cilj i predlog za sledeći put ulaze serije sa glavnom kilažom.</div>`}
        ${!secs && html`<div class="row small" style="margin-top:6px"><span class="spacer">Različita kilaža po seriji</span><${Switch} checked=${perSet} onChange=${(on) => change((q) => { if (on) q.setKg = q.sets.map(() => null); else delete q.setKg; })} /></div>`}
      </div>
      ${(() => { const c = effortCheck({ ...e, x }, t, kind); return c && html`<div class=${'tiny effort ' + c.level}>${c.level === 'good' ? '✓ ' : c.level === 'flat' ? '⚠️ ' : 'ℹ️ '}${c.text}</div>`; })()}
      <div class="seg" role="group" aria-label="Kako je bilo?">
        ${[['l', 'Lako'], ['o', 'Taman'], ['t', 'Teško']].map(([v, n]) => html`<button class=${(e.feel || 'o') === v ? 'active' : ''} aria-pressed=${(e.feel || 'o') === v ? 'true' : 'false'}
          onClick=${() => change((q) => { if (v === 'o') delete q.feel; else q.feel = v; })}>${n}</button>`)}
      </div>
      <div class="ex-next">
        <strong class="num">Sledeći put: ${goalText(kind, sets.length || slot.n, next.t, next.kg)}</strong>
        <div class="tiny muted">${next.why}</div>
        <div class="chips">
          <button class="chip" onClick=${() => adjust(-1, 0)}>− ${unit}</button>
          <button class="chip" onClick=${() => adjust(1, 0)}>+ ${unit}</button>
          ${!secs && (isNum(next.kg) || kind === 'tel') && html`
            <button class="chip" onClick=${() => adjust(0, -1)}>− ${str(step)} kg</button>
            <button class="chip" onClick=${() => adjust(0, 1)}>+ ${str(step)} kg</button>`}
          ${next.manual && html`<button class="chip" onClick=${() => edit((q) => { delete q.next; })}>Vrati predlog</button>`}
        </div>
      </div>
    </div>`}
    <${GuideBox} x=${x} kind=${kind} name=${info.name} open=${help} setOpen=${setHelp} openChat=${openChat} />
    ${e.done === false && html`<div class="tiny muted">Preskočeno. Cilj ostaje isti za sledeći put.</div>`}
    ${!done && !future && (swap
      ? html`<select class="txt mt" aria-label=${`Zamena za ${info.name}`} onChange=${(ev) => { const v = ev.currentTarget.value; setSwap(false); edit((q) => { for (const k of Object.keys(q)) delete q[k]; q.x = v; }); }}>
          <${ExerciseOptions} tr=${tr} only=${exInfo(tr, slot.x).group} current=${x} />
        </select>`
      : html`<button class="linkbtn ex-swap" onClick=${() => setSwap(true)}>Zameni vežbu za danas</button>`)}
  </div>`;
}

// Nova verzija gotovog plana: ponudi je, a ne menjaj plan sam (možda ima ručne izmene)
function PresetUpdateCard({ tr }) {
  const pr = presetUpdate(tr.plan);
  if (!pr) return null;
  const apply = () => {
    editPlan((p) => { p.w = PRESETS[p.preset].w(); p.pv = PRESET_V; });
    toast(`Plan je ažuriran: ${pr.name}`, 2500);
  };
  return html`<div class="card good">
    <h2>Nova verzija plana „${pr.name}”</h2>
    <p class="small" style="margin-top:0">${pr.changes}</p>
    <p class="tiny muted">Ručne izmene rasporeda se zamenjuju. Istorija, urađeni treninzi (i današnji) i dodate vežbe ostaju.</p>
    <div class="row wrap">
      <button class="btn small" onClick=${apply}>Primeni</button>
      <button class="btn small secondary" onClick=${() => editPlan((p) => { p.pv = PRESET_V; })}>Zadrži stari</button>
    </div>
  </div>`;
}

// ---------- trening za izabrani dan ----------

function DayTab({ tr, date, setDate, today, bwOf, openChat }) {
  const monday = weekStart(date);
  const w = workoutOf(tr, date);
  const slots = slotsOf(tr, date);
  const p = dayProgress(tr, date);
  const tired = date === today ? fatigue(tr, date) : null;
  const future = date > today;
  const cardio = tr.days[date]?.cardio === true;
  const minutes = durationOf(tr, slots);
  const firstTime = slots.some((s) => !targetOf(tr, s, s.x, date).prev);
  const bwKnown = bwOf(date);
  const bw = bwKnown || DEFAULT_BW;
  const kc = workoutKcal(tr, date, bw);

  const extra = !w && !future ? planOf(tr).w.find((q) => !q.day && /dodatni/i.test(q.name)) : null;

  return html`
    <${PresetUpdateCard} tr=${tr} />
    <div class="week">
      <button class="iconbtn" aria-label="Prethodna nedelja" onClick=${() => setDate(addDays(date, -7))}>${Icon.left()}</button>
      <div class="week-days">
        ${[0, 1, 2, 3, 4, 5, 6].map((i) => {
          const k = addDays(monday, i);
          const did = doneOf(tr, k).length > 0;
          return html`<button class=${(k === date ? 'sel ' : '') + (k === today ? 'now' : '')} aria-pressed=${k === date ? 'true' : 'false'} aria-label=${fmtLong(k) + (did ? ', urađeno' : '')} onClick=${() => setDate(k)}>
            <span>${WEEKDAYS_SHORT[weekday(k)]}</span><b class="num">${parseKey(k).getDate()}</b><i class=${did ? 'did' : ''}></i>
          </button>`;
        })}
      </div>
      <button class="iconbtn" aria-label="Sledeća nedelja" onClick=${() => setDate(addDays(date, 7))}>${Icon.right()}</button>
    </div>

    <div class="card">
      <div class="small muted">${relativeLabel(date) ? `${relativeLabel(date)}, ` : ''}${fmtLong(date)}</div>
      <div class="w-title">${w ? w.name : 'Odmor od tegova'}</div>
      ${w?.old && html`<div class="tiny muted">Urađeno po ranijem planu; prikazane su vežbe koje su urađene.</div>`}
      ${extra && html`<div class="tiny muted">Ako ipak ideš u teretanu, ispod izaberi „${extra.name}” (lakši trening).</div>`}
      ${minutes > 0 && html`<div class="small muted num">oko ${minutes} min tegova</div>`}
      ${(kc.done > 0 || kc.cardio > 0)
        ? html`<div class="kcal-line num">🔥 ≈ <b>${kc.done + kc.cardio}</b> kcal potrošeno${kc.cardio && kc.done ? html` <span class="muted small">(tegovi ${kc.done} + kardio ${kc.cardio})</span>` : kc.cardio ? html` <span class="muted small">(kardio)</span>` : html` <span class="muted small">na tegovima</span>`}</div>
          ${kc.planned > kc.done + 20 && p.done < p.total && html`<div class="tiny muted num">Ceo trening: ≈ ${kc.planned}${kc.cardio ? ` + ${kc.cardio}` : ''} kcal</div>`}`
        : kc.planned > 0 && html`<div class="small muted num">🔥 Ceo trening: ≈ ${kc.planned} kcal${slots.length ? '' : ''}</div>`}
      ${kc.noKg > 0 && html`<div class="tiny muted">Za ${kc.noKg === 1 ? 'jednu vežbu' : `${kc.noKg} vežbe`} bez upisane kilaže računati su samo vreme i telesna težina.</div>`}
      ${(kc.done > 0 || kc.planned > 0) && html`<details class="kcal-how"><summary>Kako se računa?</summary>
        <p class="tiny muted">Za svaku urađenu vežbu: kilaža × ponavljanja × serije × put tereta (plus deo tvoje težine kod čučnja, zgibova, mrtvog…), uz to da mišići oko 15% energije pretvaraju u rad; zatim vreme serija i pauza uz povišen metabolizam, i +10% za potrošnju posle treninga. Računato za ${bwKnown ? `tvoju težinu ${String(Math.round(bw * 10) / 10).replace('.', ',')} kg` : `${DEFAULT_BW} kg (upiši težinu na ekranu Unos)`}. To je aktivna potrošnja iznad mirovanja; procena može da odstupa ±30%.</p>
      </details>`}
      ${slots.length > 0 && html`<div class="progress" role="img" aria-label=${`Urađeno ${p.done} od ${p.total} vežbi`}><span style=${`width:${(p.done / p.total) * 100}%`}></span></div>
        <div class="small muted num">${p.done === p.total ? 'Sve vežbe su urađene.' : `Urađeno ${p.done} od ${p.total} vežbi`}</div>`}
      ${w?.note && html`<p class="small" style="margin:8px 0 0">${w.note}</p>`}
      ${w && p.marked === 0 && html`<p class="note" style="margin-bottom:0">Pre teške vežbe sa šipkom uradi 2–3 lakše serije.${firstTime ? ' Kad vežbu radiš prvi put, uzmi kilažu sa kojom ti ostaju 1–2 ponavljanja u rezervi. Ako označiš „Lako”, sledeći put ide veća kilaža.' : ''}</p>`}
      ${!future && html`<label class="cardio"><input type="checkbox" checked=${cardio} onChange=${(e) => { const v = e.currentTarget.checked; editTrainingDay(date, (d) => { if (v) d.cardio = true; else delete d.cardio; }); }} /><span>Kardio ${CARDIO_KCAL} kcal</span></label>`}
      <div class="field mt" style="margin-bottom:0">
        <label for="tw">Trening za ovaj dan</label>
        <select id="tw" class="txt" value=${w ? w.id : 'R'} onChange=${(e) => { const v = e.currentTarget.value; editTrainingDay(date, (d) => { d.w = v; }); }}>
          ${w?.old && html`<option value=${w.id}>${w.name} (raniji plan)</option>`}
          ${planOf(tr).w.map((q) => html`<option value=${q.id}>${q.name}${q.day ? '' : ' (bez dana)'}</option>`)}
          <option value="R">Odmor od tegova</option>
        </select>
      </div>
    </div>

    ${tired && html`<div class="card warn"><strong>Umor se skuplja.</strong> <span class="small">U poslednjih 7 dana ${tired.bad} od ${tired.total} vežbi bilo je teško ili ispod cilja. Danas uradi seriju manje po vežbi ili izaberi odmor.</span></div>`}
    ${groupSlots(slots).map((g) => {
      const cards = g.map((s) => html`<${ExerciseCard} key=${date + s.id} tr=${tr} date=${date} slot=${s} future=${future} paired=${g.length > 1 && s !== g[g.length - 1]} kcal=${kc.per[s.id]} openChat=${openChat} />`);
      return g.length > 1 ? html`<div class="pair" key=${date + g[0].id + 'p'}><div class="pair-label">U paru: serija prve, serija druge, pa pauza</div>${cards}</div>` : cards;
    })}
    ${future && slots.length > 0 && html`<p class="note center">Unos se otvara kad dođe taj dan.</p>`}
    ${!future && slots.length > 0 && html`<p class="note center">Sve se čuva automatski.</p>`}
  `;
}

// ---------- napredak ----------

function ProgressTab({ tr, today, bwOf }) {
  const h = useMemo(() => history(tr), [tr]);
  const ids = Object.keys(h).sort((a, b) => (h[b].at(-1).key < h[a].at(-1).key ? -1 : 1));
  const week = trainingStats(tr, weekStart(today), today);
  const month = trainingStats(tr, addDays(today, -27), today);
  const cardio = cardioDays(tr, weekStart(today), today);
  const bwf = (k) => bwOf(k) || DEFAULT_BW;
  const kWeek = kcalRange(tr, weekStart(today), today, bwf);
  const kMonth = kcalRange(tr, addDays(today, -27), today, bwf);
  if (!ids.length) {
    return html`<div class="empty"><div class="big">🏋️</div><p>Kad na kartici „Dan” označiš „Da” kod vežbe, ovde se vide kilaže, ponavljanja i cilj za sledeći put.</p></div>`;
  }
  return html`
    <div class="tiles">
      <div class="tile"><div class="lbl">Ove nedelje</div><div class="val num">${week.sessions}<small>treninga</small></div><div class="delta muted">vežbi: ${week.exercises}${cardio ? ` · kardio: ${cardio} × ${CARDIO_KCAL} kcal` : ''}</div></div>
      <div class="tile"><div class="lbl">Cilj ispunjen</div><div class="val num">${month.exercises ? Math.round((month.hits / month.exercises) * 100) : 0}<small>% vežbi</small></div><div class="delta muted">poslednjih 28 dana</div></div>
      <div class="tile wide"><div class="lbl">Potrošeno na treninzima</div><div class="val num">≈ ${kWeek.total}<small>kcal ove nedelje</small></div><div class="delta muted num">poslednjih 28 dana ≈ ${kMonth.total} kcal${kMonth.cardio ? ` (od toga kardio ${kMonth.cardio})` : ''}</div></div>
    </div>
    ${ids.map((x) => {
      const info = exInfo(tr, x);
      const a = h[x].slice(-7);
      const last = a.at(-1).e;
      const useKg = info.kind !== 'sek' && a.some((q) => q.e.kg);
      const vals = a.map((q) => (useKg ? q.e.kg || 0 : (q.e.sets || []).reduce((s, v) => s + v, 0)));
      const max = Math.max(...vals, 1);
      const slot = planSlotOr(tr, last);
      const n = nextOf(tr, last, slot);
      return html`<div class="card" key=${x}>
        <h2>${info.name}${guideOf(x) ? html` <span class="tiny muted" style="font-weight:400">${guideOf(x).en}</span>` : ''} <span class="sub">${useKg ? 'kg' : info.kind === 'sek' ? 'ukupno sekundi' : 'ukupno ponavljanja'}</span></h2>
        <div class="hbars">
          ${a.map((q, i) => html`<div><b class="num">${str(vals[i])}</b><span style=${`height:${Math.max(3, Math.round((vals[i] / max) * 64))}px`}></span><em class="num">${fmtShort(q.key)}</em></div>`)}
        </div>
        <p class="note" style="margin-bottom:0">Poslednje: ${setsText(last, info.kind)}. <b>Sledeći cilj: ${goalText(info.kind, slot.n, n.t, n.kg)}</b></p>
      </div>`;
    })}
  `;
}

// ---------- plan ----------

function SlotEditor({ tr, wid, slot, first, last }) {
  const kind = exInfo(tr, slot.x).kind;
  const secs = kind === 'sek';
  const edit = (fn) => editPlan((p) => { const list = p.w.find((w) => w.id === wid).s; fn(list, list.findIndex((s) => s.id === slot.id)); });
  const setNum = (f) => (e) => {
    let v = parseNum(e.currentTarget.value);
    if (!isNum(v) || v <= 0) { e.currentTarget.value = str(f === 'step' ? stepOf(slot, kind) : slot[f]); return; }
    if (f !== 'step') v = Math.max(1, Math.round(v));
    if (f === 'n') v = Math.min(12, v);
    edit((list, i) => {
      const s = list[i];
      s[f] = v;
      if (s.hi < s.lo) { if (f === 'lo') s.hi = s.lo; else s.lo = s.hi; }
    });
  };
  const swap = (e) => {
    const x = e.currentTarget.value;
    const k = exInfo(tr, x).kind;
    edit((list, i) => {
      const s = list[i];
      s.x = x;
      if (k === kind) return;
      delete s.step;
      if (k === 'sek') { s.lo = 30; s.hi = 60; } else if (secs) { s.lo = 8; s.hi = 12; }
    });
  };
  const fields = [['n', 'Serije', slot.n], ['lo', secs ? 'Od, s' : 'Pon. od', slot.lo], ['hi', secs ? 'Do, s' : 'Pon. do', slot.hi], ...(secs ? [] : [['step', 'Korak, kg', stepOf(slot, kind)]])];
  return html`<div class="slot">
    <div class="row">
      <select class="txt" aria-label="Vežba" value=${slot.x} onChange=${swap}><${ExerciseOptions} tr=${tr} current=${slot.x} /></select>
      <button class="iconbtn" aria-label="Pomeri gore" disabled=${first} onClick=${() => edit((list, i) => { [list[i - 1], list[i]] = [list[i], list[i - 1]]; })}>${Icon.up()}</button>
      <button class="iconbtn" aria-label="Ukloni vežbu" onClick=${() => { if (confirm(`Ukloniti „${exInfo(tr, slot.x).name}” iz plana? Istorija ostaje.`)) edit((list, i) => list.splice(i, 1)); }}>${Icon.x()}</button>
    </div>
    <div class="slot-nums">
      ${fields.map(([f, label, v]) => html`<label>${label}<input class="txt num" inputmode="decimal" autocomplete="off" value=${str(v)} onChange=${setNum(f)} /></label>`)}
    </div>
    ${!last && html`<div class="row small mt"><span class="spacer">U paru sa sledećom vežbom</span><${Switch} checked=${slot.ss === true} onChange=${(v) => edit((list, i) => { if (v) list[i].ss = true; else delete list[i].ss; })} /></div>`}
  </div>`;
}

function PlanTab({ tr }) {
  const plan = planOf(tr);
  const [open, setOpen] = useState(null);
  const [name, setName] = useState('');
  const [kind, setKind] = useState('mas');
  const list = plan.w.slice().sort((a, b) => (a.day || 8) - (b.day || 8));

  function setDay(id, day) {
    editPlan((p) => {
      const w = p.w.find((q) => q.id === id);
      const other = day && p.w.find((q) => q !== w && q.day === day);
      if (other) other.day = w.day; // zameni dane, da dva treninga ne padnu na isti
      w.day = day;
    });
  }
  function takeDefault() {
    editPlan((p) => { p.v = DEFAULT_PLAN.v; p.w = structuredClone(DEFAULT_PLAN.w); p.preset = 'split'; });
    toast('Plan je postavljen');
  }
  function takePreset(id) {
    const pr = PRESETS[id];
    if (tr.plan && !confirm(`Postaviti „${pr.name}”? Trenutni raspored treninga se zamenjuje; istorija, urađeni treninzi i tvoje dodate vežbe ostaju.`)) return;
    editPlan((p) => { p.v = DEFAULT_PLAN.v; p.w = pr.w(); p.preset = id; p.pv = PRESET_V; });
    toast(`Postavljen: ${pr.name}`, 2500);
  }
  function addCustom() {
    const n = name.trim().slice(0, 60);
    if (!n) return toast('Upiši naziv vežbe');
    editPlan((p) => { (p.custom ??= {})[uid('m')] = { n, k: kind }; });
    setName('');
    toast(`„${n}” je na spisku, pod „Moje vežbe”`, 3000);
  }

  return html`
    <div class="card">
      <h2>Gotovi planovi</h2>
      <p class="small muted" style="margin-top:0">Po videu (eksperiment na 200 ljudi): 3 treninga nedeljno dala su skoro isti rast kao 6, a najbolje je prošao full body 3× sa supersetovima. Važnije od broja serija je da je svaka teška: poslednja ponavljanja znatno sporija, a broj ponavljanja pada iz serije u seriju. Tabela: 8–15 serija po mišiću nedeljno za dobar odnos rezultata i vremena, 15–30 za maksimalan rast.</p>
      ${Object.entries(PRESETS).map(([id, pr]) => html`<div class=${'preset' + (plan.preset === id ? ' on' : '')}>
        <div class="spacer"><strong>${pr.name}</strong> <span class="tiny muted">${pr.short}</span><div class="tiny muted">${pr.desc}</div></div>
        ${plan.preset === id ? html`<span class="tiny ok-line">✓ trenutni</span>` : html`<button class="btn small secondary" onClick=${() => takePreset(id)}>Izaberi</button>`}
      </div>`)}
    </div>
    <${PresetUpdateCard} tr=${tr} />
    <p class="note">Ponavljanja rastu od donje do gornje granice. Kad sve serije stignu do gornje, kilaža raste za upisani korak, a ponavljanja se vraćaju na donju.</p>
    ${plan.v < DEFAULT_PLAN.v && html`<div class="card good">
      <h2>Novi plan je spreman</h2>
      <p class="small" style="margin-top:0">Teži treninzi od 30 do 45 minuta. Tvoj plan ima ručne izmene, pa ga nisam menjao sam. Istorija i dodate vežbe ostaju u oba slučaja.</p>
      <div class="row wrap">
        <button class="btn small" onClick=${takeDefault}>Uzmi novi plan</button>
        <button class="btn small secondary" onClick=${() => editPlan((p) => { p.v = DEFAULT_PLAN.v; })}>Zadrži moj</button>
      </div>
    </div>`}
    ${list.map((w) => html`<div class="card" key=${w.id}>
      <button class="plan-head" aria-expanded=${open === w.id ? 'true' : 'false'} onClick=${() => setOpen(open === w.id ? null : w.id)}>
        <span class="spacer"><strong>${w.name}</strong><span class="tiny muted">${w.day ? cap(WEEKDAYS[w.day % 7]) : 'Bez dana'} · vežbi: ${w.s.length} · oko ${durationOf(tr, w.s)} min</span></span>
        <span class=${'chev' + (open === w.id ? ' open' : '')}>${Icon.right()}</span>
      </button>
      ${open === w.id && html`<div class="mt">
        <div class="grid2">
          <div class="field"><label>Naziv</label><input class="txt" value=${w.name} maxlength="60" onChange=${(e) => { const v = e.currentTarget.value.trim(); if (v) editPlan((p) => { p.w.find((q) => q.id === w.id).name = v; }); }} /></div>
          <div class="field"><label>Dan</label><select class="txt" value=${w.day} onChange=${(e) => setDay(w.id, Number(e.currentTarget.value))}>
            ${[1, 2, 3, 4, 5, 6, 7].map((d) => html`<option value=${d}>${cap(WEEKDAYS[d % 7])}</option>`)}<option value="0">Bez dana</option>
          </select></div>
        </div>
        ${w.s.map((s, i) => html`<${SlotEditor} key=${s.id} tr=${tr} wid=${w.id} slot=${s} first=${i === 0} last=${i === w.s.length - 1} />`)}
        <button class="btn small secondary block mt" onClick=${() => editPlan((p) => { p.w.find((q) => q.id === w.id).s.push({ id: uid('u'), x: 'chest_press', n: 3, lo: 8, hi: 12, rest: '90 s' }); })}>${Icon.plus()} Dodaj vežbu</button>
      </div>`}
    </div>`)}
    <div class="card">
      <h2>Vežba koje nema na spisku</h2>
      <div class="grid2">
        <div class="field"><label for="cn">Naziv</label><input id="cn" class="txt" value=${name} maxlength="60" onInput=${(e) => setName(e.currentTarget.value)} /></div>
        <div class="field"><label for="ck">Oprema</label><select id="ck" class="txt" value=${kind} onChange=${(e) => setKind(e.currentTarget.value)}>${Object.entries(KINDS).map(([k, n]) => html`<option value=${k}>${n}</option>`)}</select></div>
      </div>
      <button class="btn small secondary block mt" onClick=${addCustom}>Dodaj na spisak</button>
    </div>
    ${tr.plan && html`<div class="center"><button class="linkbtn" onClick=${() => { if (confirm('Vratiti početni plan? Istorija treninga i tvoje dodate vežbe ostaju.')) takeDefault(); }}>Vrati početni plan</button></div>`}
  `;
}

export function TrainingView({ tr, date, setDate, today, bwOf = () => null, openChat }) {
  const [tab, setTab] = useState('day');
  const tabs = [['day', 'Dan'], ['progress', 'Napredak'], ['plan', 'Plan']];
  return html`
    <div class="seg" style="margin-top:6px">
      ${tabs.map(([id, label]) => html`<button class=${tab === id ? 'active' : ''} onClick=${() => { setTab(id); window.scrollTo(0, 0); }}>${label}</button>`)}
    </div>
    ${tab === 'day' ? html`<${DayTab} tr=${tr} date=${date} setDate=${setDate} today=${today} bwOf=${bwOf} openChat=${openChat} />`
      : tab === 'progress' ? html`<${ProgressTab} tr=${tr} today=${today} bwOf=${bwOf} />`
        : html`<${PlanTab} tr=${tr} />`}
  `;
}

// Kartica na početnom ekranu (Unos)
export function TrainingSummaryCard({ tr, date, open, bw }) {
  const w = workoutOf(tr, date);
  const p = dayProgress(tr, date);
  if (!p.total) return null;
  const kc = workoutKcal(tr, date, bw || DEFAULT_BW);
  const kcTxt = kc.done + kc.cardio > 0 ? ` · ≈ ${kc.done + kc.cardio} kcal` : '';
  return html`<button class="card train-link" onClick=${open}>
    ${Icon.dumbbell()}
    <span class="spacer"><strong>${w ? w.name : 'Trening'}</strong><span class="small muted num">${p.done === p.total ? 'Sve vežbe su urađene' : p.marked ? `Urađeno ${p.done} od ${p.total} vežbi` : `Današnji trening, vežbi: ${p.total}`}${kcTxt}</span></span>
    ${p.done === p.total ? html`<span class="ok">${Icon.check()}</span>` : Icon.right()}
  </button>`;
}
