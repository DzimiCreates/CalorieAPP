// Razgovor sa Claude-om (Anthropic API) za procenu kalorija iz opisa ili slike obroka.
// API ključ se čuva samo na telefonu (Capacitor Preferences) i NIJE deo rezervne kopije podataka.
// Zahtevi idu direktno sa telefona ka api.anthropic.com.
import Anthropic from '@anthropic-ai/sdk';
import { Preferences } from '@capacitor/preferences';
import { fmtLong, nowTime, todayKey } from './dates.js';
import { isNum, fmtKcal } from './format.js';
import { trainingContext, planOf, exInfo } from './training.js';
import { guideOf } from './exercises.js';

const KEY_PREF = 'kalorije-anthropic-key';
const MODEL_PREF = 'kalorije-anthropic-model';
const CHAT_PREF = 'kalorije-chat-v1';

export const MODELS = [
  { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5', note: 'preporučeno · ~0,5–1,5 cent po poruci' },
  { id: 'claude-opus-5-5', label: 'Claude Opus 5.5', note: 'najprecizniji · ~1–3 centa po poruci' },
  { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5', note: 'najjeftiniji · ispod 0,1 centa po poruci' },
];
export const DEFAULT_MODEL = MODELS[0].id;

// ---------- ključ i model ----------

export async function getApiKey() {
  try { return (await Preferences.get({ key: KEY_PREF })).value || ''; } catch { return ''; }
}
export async function setApiKey(k) {
  if (k) await Preferences.set({ key: KEY_PREF, value: k.trim() });
  else await Preferences.remove({ key: KEY_PREF });
}
export async function getModel() {
  try {
    const v = (await Preferences.get({ key: MODEL_PREF })).value;
    return MODELS.some((m) => m.id === v) ? v : DEFAULT_MODEL;
  } catch { return DEFAULT_MODEL; }
}
export async function setModel(id) {
  await Preferences.set({ key: MODEL_PREF, value: id });
}

function client(apiKey) {
  // Lična aplikacija: ključ pripada vlasniku telefona i ne izlaže se nikome drugom.
  return new Anthropic({ apiKey, dangerouslyAllowBrowser: true, maxRetries: 2, timeout: 90_000 });
}

export async function testKey(apiKey) {
  const model = await getModel();
  await client(apiKey).models.retrieve(model);
  return true;
}

// ---------- prompt i šema odgovora ----------

const SYSTEM = `Ti si asistent za ishranu i trening u ličnoj Android aplikaciji za praćenje kalorija. Korisnik piše na srpskom (latinica, ponekad bez kvačica) šta je pojeo ili popio, ili šalje sliku obroka. Tvoj posao je da proceniš kalorije što realnije i da odgovoriš kratko.

Kako procenjuješ:
- Za svaku stavku koristi navedenu količinu (grami, komadi, kašike, šolje...). Ako količina nije navedena, pretpostavi uobičajenu porciju kakva je u Srbiji i u polju "amount" napiši šta si pretpostavio.
- Poznaješ domaća jela i proizvode (burek, pljeskavica, ćevapi, sarma, gibanica, pasulj, karađorđeva, kajmak, ajvar, lepinja, kifla, jogurt 2,8%, kisela pavlaka, pivo 0,5 l...) i realne porcije iz pekara i restorana. Uračunaj način pripreme (prženje, ulje, majonez, prelivi) ako se pominje ili je uobičajen.
- Sa slike proceni sastojke i količine po veličini tanjira i porcija; navedi šta si video.
- Zaokruži kalorije po stavci na ceo broj; "total_kcal" je zbir stavki.
- Proceni i ukupne makronutrijente za obrok (proteini, ugljeni hidrati, masti u gramima).

Razgovor:
- Ako korisnik ispravi količinu ili stavku prethodnog obroka, vrati CEO ispravljen obrok (sve stavke), ne samo razliku, i u "reply" reci šta si promenio.
- Ako poruka nije opis hrane (pitanje o ishrani, "koliko još smem danas" i slično), odgovori u "reply" i stavi "meal": null. Za takva pitanja koristi kontekst aplikacije iz poruke (koliko je već uneto danas, bicikl, trening sa tegovima, procenjena potrošnja). Kalorije sa treninga ne dodaji posebno: već su u procenjenoj potrošnji.
- Ako veličina porcije bitno menja rezultat, daj procenu i u "reply" postavi jedno kratko pitanje.
- "reply" piši prijateljski, na srpskom latinicom, najviše 2–3 kratke rečenice, bez markdown-a i bez ponavljanja stavki (one se prikazuju posebno).
- "title" je kratak naziv obroka, npr. "Doručak", "Ručak: pasulj", "Užina".

Teretana:
- Korisnik može da pošalje sliku sprave ili mašine u teretani ili da pita kako se radi neka vežba. Tada je "meal": null.
- U "reply" reci koja je to sprava (srpski i engleski naziv), koja vežba iz njegovog plana se radi na njoj (spisak vežbi iz plana je u kontekstu, ako je poslat), i ukratko kako se podešava i izvodi. Ako se na slici ne vidi dovoljno, reci šta bi pomoglo (npr. slika sa strane).
- Za pitanja o teretani "reply" može imati do 6 kratkih rečenica.`;

const MEAL_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['reply', 'meal'],
  properties: {
    reply: { type: 'string', description: 'Kratak odgovor korisniku na srpskom.' },
    meal: {
      anyOf: [
        { type: 'null' },
        {
          type: 'object',
          additionalProperties: false,
          required: ['title', 'items', 'total_kcal', 'protein_g', 'carbs_g', 'fat_g'],
          properties: {
            title: { type: 'string' },
            items: {
              type: 'array',
              items: {
                type: 'object',
                additionalProperties: false,
                required: ['name', 'amount', 'kcal'],
                properties: {
                  name: { type: 'string', description: 'Naziv namirnice ili jela' },
                  amount: { type: 'string', description: 'Količina, npr. "200 g", "2 kom", "1 porcija (pretpostavka)"' },
                  kcal: { type: 'number' },
                },
              },
            },
            total_kcal: { type: 'number' },
            protein_g: { type: 'number' },
            carbs_g: { type: 'number' },
            fat_g: { type: 'number' },
          },
        },
      ],
    },
  },
};

// Kontekst aplikacije koji ide uz svaku korisnikovu poruku (ostaje u istoriji, pa je razgovor append-only)
export function contextText(state, date, maint, gym = false) {
  const e = state.days[date] || {};
  const parts = [`Datum unosa: ${fmtLong(date)}${date === todayKey() ? `, sada je ${nowTime()}` : ''}.`];
  const meals = e.meals || [];
  if (isNum(e.eaten)) {
    parts.push(`Za taj dan je već upisano ${fmtKcal(e.eaten)} kcal hrane${meals.length ? ` (obroci: ${meals.map((m) => `${m.title} ${fmtKcal(m.kcal)}`).join(', ')})` : ''}.`);
  } else parts.push('Za taj dan još nije upisana hrana.');
  if (isNum(e.protein)) parts.push(`Proteini do sada: ${e.protein} g.`);
  if (isNum(e.bike)) parts.push(`Bicikl: ${fmtKcal(e.bike)} kcal.`);
  if (isNum(maint)) parts.push(`Procenjena dnevna potrošnja bez bicikla (iz istorije korisnika): ~${fmtKcal(maint)} kcal.`);
  if (isNum(state.settings.goalWeight)) parts.push(`Ciljna težina: ${state.settings.goalWeight} kg.`);
  const pt = state.settings.proteinTarget ?? 1.6;
  const lastW = Object.keys(state.days).sort().reverse().map((k) => state.days[k].weight).find(isNum);
  parts.push(`Cilj proteina: ${pt} g/kg${isNum(lastW) ? ` (≈ ${Math.round(pt * lastW)} g/dan pri težini ${lastW} kg)` : ''}.`);
  const train = trainingContext(state.training, date);
  if (train) parts.push(train);
  if (gym) {
    const xs = [...new Set(planOf(state.training).w.flatMap((w) => w.s.map((q) => q.x)))];
    parts.push(`Vežbe u planu korisnika (srpski — engleski): ${xs.map((x) => `${exInfo(state.training, x).name}${guideOf(x) ? ` — ${guideOf(x).en}` : ''}`).join('; ')}.`);
  }
  return `[Kontekst aplikacije — ${parts.join(' ')}]`;
}

// ---------- slanje poruke ----------

export class AiError extends Error {}

function friendlyError(err) {
  if (err instanceof Anthropic.AuthenticationError) return 'API ključ nije ispravan. Proveri ga u Podešavanjima.';
  if (err instanceof Anthropic.PermissionDeniedError) return 'Ključ nema dozvolu za ovaj model.';
  if (err instanceof Anthropic.RateLimitError) return 'Previše zahteva ili je dostignut limit potrošnje — pokušaj malo kasnije.';
  if (err instanceof Anthropic.BadRequestError) {
    const msg = String(err.message || '');
    if (/credit balance/i.test(msg)) return 'Na Anthropic nalogu nema dovoljno kredita (console.anthropic.com → Billing).';
    return 'Zahtev nije prihvaćen: ' + msg.slice(0, 200);
  }
  if (err instanceof Anthropic.InternalServerError) return 'Claude je trenutno preopterećen — pokušaj ponovo za koji minut.';
  if (err instanceof Anthropic.APIConnectionError) return 'Nema veze sa internetom (ili je istekao zahtev).';
  if (err instanceof Anthropic.APIError) return `Greška API-ja (${err.status}): ${String(err.message).slice(0, 160)}`;
  return 'Greška: ' + (err?.message || err);
}

// history: Anthropic.Beta.BetaMessageParam[] (cela istorija, dopunjava se samo na kraj)
// user: { text, image?: { data (base64), media_type } }
export async function sendMessage({ history, user, state, date, maint }) {
  const apiKey = await getApiKey();
  if (!apiKey) throw new AiError('Nedostaje API ključ (Podešavanja → Claude).');
  const model = await getModel();

  const content = [];
  if (user.image) content.push({ type: 'image', source: { type: 'base64', media_type: user.image.media_type, data: user.image.data } });
  // spisak vežbi iz plana ide uz sliku ili pitanje o teretani (da bi Claude rekao koja je vežba na toj spravi)
  const gym = !!user.image || /(ma[sš]in|sprav|ve[zž]b|trening|teretan|kako se radi|koja je ovo|[sš]ipk|bu[cč]ic|sajl|klup)/i.test(user.text || '');
  content.push({ type: 'text', text: contextText(state, date, maint, gym) });
  content.push({ type: 'text', text: user.text?.trim() || 'Šta je na slici? Ako je obrok, proceni kalorije; ako je sprava u teretani, reci šta je i koja vežba iz mog plana se radi na njoj.' });
  const userMsg = { role: 'user', content };
  const messages = [...history, userMsg];

  const params = {
    model,
    max_tokens: 16000,
    cache_control: { type: 'ephemeral' },
    system: SYSTEM,
    output_config: { effort: 'low', format: { type: 'json_schema', schema: MEAL_SCHEMA } },
    messages,
  };
  // Server-side rezervni model ako bezbednosni filter odbije zahtev (nije dostupno za Haiku)
  if (model !== 'claude-haiku-5-5') {
    params.betas = ['server-side-fallback-2026-07-01'];
    params.fallbacks = 'default';
  }

  let response;
  try {
    response = await client(apiKey).beta.messages.create(params);
  } catch (err) {
    throw new AiError(friendlyError(err));
  }

  if (response.stop_reason === 'refusal') {
    throw new AiError('Claude nije mogao da odgovori na ovu poruku. Probaj da je preformulišeš.');
  }
  if (response.stop_reason === 'max_tokens') {
    throw new AiError('Odgovor je bio predugačak i prekinut je. Pokušaj sa kraćom porukom.');
  }
  const textBlock = response.content.find((b) => b.type === 'text');
  let parsed;
  try {
    parsed = JSON.parse(textBlock?.text || '');
  } catch {
    throw new AiError('Odgovor nije u očekivanom formatu. Pokušaj ponovo.');
  }
  const meal = normalizeMeal(parsed.meal);
  return {
    reply: String(parsed.reply || ''),
    meal,
    // pun sadržaj odgovora (uključujući thinking blokove) se vraća u istoriju nepromenjen
    newHistory: [...messages, { role: 'assistant', content: response.content }],
    usage: response.usage,
    model: response.model,
  };
}

function normalizeMeal(m) {
  if (!m || !Array.isArray(m.items) || !m.items.length) return null;
  const items = m.items
    .map((it) => ({ name: String(it.name || '').slice(0, 80), amount: String(it.amount || '').slice(0, 60), kcal: Math.max(0, Math.round(Number(it.kcal) || 0)) }))
    .filter((it) => it.name);
  if (!items.length) return null;
  const total = items.reduce((s, it) => s + it.kcal, 0);
  const r = (v) => (isNum(Number(v)) ? Math.max(0, Math.round(Number(v))) : null);
  return { title: String(m.title || 'Obrok').slice(0, 60), items, kcal: total, p: r(m.protein_g), c: r(m.carbs_g), f: r(m.fat_g) };
}

// ---------- čuvanje razgovora (po danu, poslednjih nekoliko dana) ----------

// Slike se ne čuvaju trajno (zauzimaju mnogo prostora) — u sačuvanoj istoriji zamenjuju se tekstom.
// Pošto API vezuje "thinking" blokove za neizmenjenu prethodnu istoriju, posle prve izmenjene poruke
// uklanjaju se i svi kasniji thinking blokovi (blokovi pre izmene ostaju važeći).
function stripImages(history) {
  let edited = false;
  return history.map((m) => {
    if (m.role === 'user' && Array.isArray(m.content) && m.content.some((b) => b.type === 'image')) {
      edited = true;
      return { ...m, content: m.content.map((b) => (b.type === 'image' ? { type: 'text', text: '[korisnik je poslao sliku obroka]' } : b)) };
    }
    if (edited && m.role === 'assistant' && Array.isArray(m.content)) {
      return { ...m, content: m.content.filter((b) => b.type !== 'thinking' && b.type !== 'redacted_thinking') };
    }
    return m;
  });
}

// Kad se promeni sistemski prompt, thinking blokovi iz ranijih razgovora više ne prolaze proveru istorije
// na API-ju, pa se iz sačuvanih razgovora uklanjaju (poruke ostaju).
const PROMPT_V = 2;
const noThinking = (history) => history.map((m) => (m.role === 'assistant' && Array.isArray(m.content)
  ? { ...m, content: m.content.filter((b) => b.type !== 'thinking' && b.type !== 'redacted_thinking') } : m));

export async function loadChats() {
  try {
    const raw = (await Preferences.get({ key: CHAT_PREF })).value;
    const chats = raw ? JSON.parse(raw) : {};
    for (const c of Object.values(chats)) if (c.pv !== PROMPT_V) { c.history = noThinking(c.history || []); c.pv = PROMPT_V; }
    return chats;
  } catch { return {}; }
}

export async function saveChats(chats) {
  const keys = Object.keys(chats).sort().slice(-5);
  const out = {};
  for (const k of keys) out[k] = { pv: PROMPT_V, history: stripImages(chats[k].history || []), view: (chats[k].view || []).map((v) => ({ ...v, image: undefined })) };
  try { await Preferences.set({ key: CHAT_PREF, value: JSON.stringify(out) }); } catch (e) { console.warn('chat save', e); }
}

// Smanjuje sliku pre slanja (manje tokena, brže slanje)
export function resizeImage(file, maxSide = 1024) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
      const w = Math.round(img.width * scale), h = Math.round(img.height * scale);
      const canvas = document.createElement('canvas');
      canvas.width = w; canvas.height = h;
      canvas.getContext('2d').drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
      resolve({ media_type: 'image/jpeg', data: dataUrl.split(',')[1], preview: dataUrl });
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Slika nije mogla da se učita')); };
    img.src = url;
  });
}
