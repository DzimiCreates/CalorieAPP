import { html } from 'htm/preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { signal, useSignal } from '../signal.js';
import { addMeal } from '../store.js';
import { sendMessage, getApiKey, setApiKey, testKey, loadChats, saveChats, resizeImage } from '../ai.js';
import { addDays, todayKey, relativeLabel, fmtShort, fmtMedium } from '../dates.js';
import { isNum, fmtKcal } from '../format.js';
import { Icon, toast } from '../ui.js';

// Razgovori po danu: { [datum]: { history: BetaMessageParam[], view: [...] } }
export const chatSig = signal({});
// Tekst koji drugi ekran (npr. Trening) upiše u polje za poruku pre otvaranja četa
export const chatPrefill = signal('');
export async function initChats() {
  chatSig.set(await loadChats());
}
function updateChat(date, fn) {
  const all = chatSig.get();
  const cur = all[date] || { history: [], view: [] };
  const next = { ...all, [date]: fn(cur) };
  chatSig.set(next);
  saveChats(next);
}

const EXAMPLES = [
  'Doručak: 2 kuvana jajeta, 2 parčeta integralnog hleba i 30 g sira',
  'Pljeskavica 250 g u lepinji sa kajmakom i lukom',
  'Pasulj sa kobasicom, jedan tanjir, i parče hleba',
  'Koliko još mogu da pojedem danas?',
];

export function ApiKeyForm({ onSaved, compact }) {
  const [k, setK] = useState('');
  const [busy, setBusy] = useState(false);
  async function save() {
    const key = k.trim();
    if (!key.startsWith('sk-ant-')) return toast('Ključ treba da počinje sa „sk-ant-”', 3000);
    setBusy(true);
    try {
      await testKey(key);
      await setApiKey(key);
      setK('');
      toast('Ključ sačuvan i proveren ✓');
      onSaved?.();
    } catch (e) {
      toast(e?.status === 401 ? 'Ključ nije ispravan' : 'Provera nije uspela: ' + (e?.message || e).toString().slice(0, 120), 4000);
    } finally {
      setBusy(false);
    }
  }
  return html`<div>
    ${!compact && html`<ol class="small" style="padding-left:18px;margin:0 0 10px">
      <li>Otvori <a href="https://console.anthropic.com/settings/keys" target="_blank" rel="noopener">console.anthropic.com</a> i prijavi se (poseban nalog od claude.ai pretplate).</li>
      <li>U „Billing” dopuni kredit (npr. 5 $) i po želji postavi mesečni limit potrošnje.</li>
      <li>U „API Keys” napravi ključ i nalepi ga ovde.</li>
    </ol>`}
    <div class="row">
      <input class="txt" type="password" autocomplete="off" placeholder="sk-ant-..." value=${k} onInput=${(e) => setK(e.currentTarget.value)} style="flex:1;min-width:0" />
      <button class="btn" disabled=${busy || !k.trim()} onClick=${save}>${busy ? '…' : 'Sačuvaj'}</button>
    </div>
    <p class="note">Ključ ostaje samo na ovom telefonu i ne ulazi u rezervnu kopiju. Opis obroka (i slika, ako je pošalješ) šalje se Anthropic-u radi procene.</p>
  </div>`;
}

function MealCard({ meal, date, item, idx, lastAdded, dayMeals }) {
  const added = item.addedId && dayMeals.some((m) => m.id === item.addedId);
  const gone = item.addedId && !added; // dodato pa zamenjeno ili uklonjeno iz unosa
  const replaceable = !added && !gone && lastAdded && dayMeals.find((m) => m.id === lastAdded.id);
  const dayLabel = relativeLabel(date)?.toLowerCase() || fmtShort(date);
  async function add(replaceId) {
    const id = await addMeal(date, meal, replaceId);
    updateChat(date, (c) => ({ ...c, view: c.view.map((v, i) => (i === idx ? { ...v, addedId: id } : v)) }));
    toast(replaceId ? `Zamenjeno: ${meal.title} (${fmtKcal(meal.kcal)} kcal)` : `Dodato: +${fmtKcal(meal.kcal)} kcal${isNum(meal.p) ? `, +${meal.p} g proteina` : ''}`);
  }
  return html`<div class="meal">
    <div class="meal-head"><strong>${meal.title}</strong><span class="num">${fmtKcal(meal.kcal)} kcal</span></div>
    <table class="meal-items"><tbody>
      ${meal.items.map((it) => html`<tr><td>${it.name}<div class="tiny muted">${it.amount}</div></td><td class="num">${fmtKcal(it.kcal)}</td></tr>`)}
    </tbody></table>
    ${isNum(meal.p) && html`<div class="tiny muted macros">Proteini ${meal.p} g · UH ${meal.c} g · Masti ${meal.f} g</div>`}
    ${added
      ? html`<div class="added">${Icon.check()} Dodato u unos za ${dayLabel}</div>`
      : gone
        ? html`<div class="row" style="margin-top:8px"><span class="tiny muted spacer">Zamenjeno novom procenom ili uklonjeno iz unosa</span><button class="btn small secondary" onClick=${() => add(null)}>Dodaj ponovo</button></div>`
        : html`<div class="row wrap" style="margin-top:8px;gap:6px">
          <button class="btn small" onClick=${() => add(null)}>+ Dodaj u ${dayLabel} (${fmtKcal(meal.kcal)} kcal)</button>
          ${replaceable && html`<button class="btn small secondary" onClick=${() => add(lastAdded.id)}>Zameni „${replaceable.title}” (${fmtKcal(replaceable.kcal)})</button>`}
        </div>`}
  </div>`;
}

export function ChatView({ state, date, setDate, maint }) {
  const chats = useSignal(chatSig);
  const chat = chats[date] || { history: [], view: [] };
  const [text, setText] = useState(() => { const p = chatPrefill.get(); if (p) chatPrefill.set(''); return p || ''; });
  const [img, setImg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [hasKey, setHasKey] = useState(null);
  const endRef = useRef(null);
  const taRef = useRef(null);
  const today = todayKey();

  useEffect(() => { getApiKey().then((k) => setHasKey(!!k)); }, []);
  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }); }, [chat.view.length, busy, date]);

  const day = state.days[date] || {};
  const dayMeals = day.meals || [];
  // poslednji obrok dodat iz ovog razgovora (za opciju "Zameni")
  let lastAdded = null;
  for (const v of chat.view) if (v.addedId) { const m = dayMeals.find((x) => x.id === v.addedId); if (m) lastAdded = m; }

  async function send(raw) {
    const t = (raw ?? text).trim();
    if (busy || (!t && !img)) return;
    const image = img;
    updateChat(date, (c) => ({ ...c, view: [...c.view, { role: 'user', text: t, image: image?.preview }] }));
    setText(''); setImg(null); setBusy(true);
    if (taRef.current) taRef.current.style.height = '';
    try {
      const history = chatSig.get()[date]?.history || [];
      const r = await sendMessage({ history, user: { text: t, image: image && { data: image.data, media_type: image.media_type } }, state, date, maint });
      updateChat(date, (c) => ({ history: r.newHistory, view: [...c.view, { role: 'assistant', reply: r.reply, meal: r.meal }] }));
    } catch (e) {
      updateChat(date, (c) => ({ ...c, view: [...c.view, { role: 'error', text: e.message || String(e) }] }));
      setText(t);
      if (image) setImg(image);
    } finally {
      setBusy(false);
    }
  }

  async function pickImage(e) {
    const f = e.currentTarget.files?.[0];
    e.currentTarget.value = '';
    if (!f) return;
    try { setImg(await resizeImage(f)); } catch (err) { toast(err.message); }
  }

  function newChat() {
    if (!chat.view.length) return;
    if (!confirm('Započeti novi razgovor? Dodati obroci ostaju u unosu.')) return;
    updateChat(date, () => ({ history: [], view: [] }));
  }

  const rel = relativeLabel(date);
  const remaining = isNum(maint) ? maint + (isNum(day.bike) ? day.bike : 0) - (isNum(day.eaten) ? day.eaten : 0) : null;

  if (hasKey === false) {
    return html`<div class="card">
      <h2>💬 Povezivanje sa Claude-om</h2>
      <p class="small" style="margin-top:0">Ovde opisuješ ili slikaš šta si pojeo, a Claude računa kalorije i dodaje ih u dnevni unos. Za to je potreban tvoj Anthropic API ključ:</p>
      <${ApiKeyForm} onSaved=${() => setHasKey(true)} />
    </div>`;
  }

  return html`<div class="chat">
    <div class="chat-top">
      <button class="iconbtn" aria-label="Prethodni dan" onClick=${() => setDate(addDays(date, -1))}>${Icon.left()}</button>
      <div class="label">
        <strong>${rel || fmtMedium(date)}</strong>
        <span class="num">${isNum(day.eaten) ? `uneto ${fmtKcal(day.eaten)} kcal` : 'još ništa uneto'}${remaining !== null && date === today ? ` · do održavanja ~${fmtKcal(remaining)}` : ''}</span>
      </div>
      <button class="iconbtn" aria-label="Sledeći dan" disabled=${date >= today} onClick=${() => setDate(addDays(date, 1))}>${Icon.right()}</button>
      <button class="iconbtn" aria-label="Novi razgovor" title="Novi razgovor" disabled=${!chat.view.length} onClick=${newChat}>${Icon.plus()}</button>
    </div>

    ${!chat.view.length && html`<div class="chat-empty">
      <p class="muted small">Napiši šta si jeo i koliko (ili pošalji sliku tanjira), a Claude procenjuje kalorije. Možeš i da ispraviš procenu („hleb je bio 3 parčeta”) ili pitaš nešto o ishrani.</p>
      <div class="chips">${EXAMPLES.map((ex) => html`<button class="chip" onClick=${() => send(ex)}>${ex}</button>`)}</div>
    </div>`}

    <div class="msgs">
      ${chat.view.map((v, i) => {
        if (v.role === 'user') {
          return html`<div class="bubble user">${v.image && html`<img src=${v.image} alt="Slika obroka" />`}${v.text}</div>`;
        }
        if (v.role === 'error') return html`<div class="bubble error">⚠️ ${v.text}</div>`;
        return html`<div class="bubble bot">
          ${v.reply && html`<div>${v.reply}</div>`}
          ${v.meal && html`<${MealCard} meal=${v.meal} date=${date} item=${v} idx=${i} lastAdded=${lastAdded} dayMeals=${dayMeals} />`}
        </div>`;
      })}
      ${busy && html`<div class="bubble bot typing"><span></span><span></span><span></span></div>`}
      <div ref=${endRef}></div>
    </div>

    <div class="composer">
      ${img && html`<div class="preview"><img src=${img.preview} alt="" /><button aria-label="Ukloni sliku" onClick=${() => setImg(null)}>✕</button></div>`}
      <div class="composer-row">
        <label class="iconbtn" aria-label="Dodaj sliku obroka">${Icon.camera()}<input type="file" accept="image/*" style="display:none" onChange=${pickImage} /></label>
        <textarea ref=${taRef} rows="1" placeholder="Šta si jeo i koliko?" value=${text}
          onInput=${(e) => { setText(e.currentTarget.value); e.currentTarget.style.height = ''; e.currentTarget.style.height = Math.min(e.currentTarget.scrollHeight, 120) + 'px'; }}></textarea>
        <button class="iconbtn send" aria-label="Pošalji" disabled=${busy || (!text.trim() && !img)} onClick=${() => send()}>${Icon.send()}</button>
      </div>
    </div>
  </div>`;
}
