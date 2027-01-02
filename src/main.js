import { html } from 'htm/preact';
import { render } from 'preact';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { App as CapApp } from '@capacitor/app';
import { load, subscribe, getState, flushTraining } from './store.js';
import { buildModel, currentMaintenance, periodStats, weightRef } from './analysis.js';
import { isNative, requestPermission, permissionState, scheduleReminders, onReminderTap } from './reminders.js';
import { entryDayKey } from './dates.js';
import { isNum } from './format.js';
import { signal, useSignal } from './signal.js';
import { Icon, toastSignal, toast } from './ui.js';
import { maybeAutoBackup } from './backup.js';
import { EntryView } from './views/entry.js';
import { BulkView } from './views/bulk.js';
import { OverviewView } from './views/overview.js';
import { InsightsView } from './views/insights.js';
import { SettingsView } from './views/settings.js';
import { ChatView, initChats, chatPrefill } from './views/chat.js';
import { TrainingView } from './views/training.js';

const nav = signal({ tab: 'entry', date: entryDayKey(), trainDate: entryDayKey(), sub: null });
const go = (patch) => nav.set({ ...nav.get(), ...patch });

const TABS = [
  { id: 'entry', label: 'Unos', icon: Icon.edit },
  { id: 'training', label: 'Trening', icon: Icon.dumbbell },
  { id: 'chat', label: 'Claude', icon: Icon.chat },
  { id: 'overview', label: 'Pregled', icon: Icon.chart },
  { id: 'insights', label: 'Zaključci', icon: Icon.bulb },
];
const TITLES = { entry: 'Unos', training: 'Trening', chat: 'Claude · obroci', overview: 'Pregled', insights: 'Zaključci', settings: 'Podešavanja', bulk: 'Unos za više dana' };

function App() {
  const [state, setState] = useState(getState());
  const n = useSignal(nav);
  const toastMsg = useSignal(toastSignal);

  useEffect(() => subscribe((s) => setState(s)), []);

  const model = useMemo(() => buildModel(state.days, state.settings), [state.days, state.settings]);
  const maintNow = useMemo(() => {
    const m = currentMaintenance(model, 28);
    if (m) return m.maintenance;
    if (model.empty || !model.trendFirst) return null;
    const all = periodStats(model, model.first, model.last);
    return isNum(all.maintenance) ? all.maintenance : null;
  }, [model]);

  const tab = n.tab;
  const sub = n.sub;
  let body;
  if (tab === 'entry' && sub === 'bulk') body = html`<${BulkView} state=${state} close=${() => go({ sub: null })} />`;
  else if (tab === 'entry') body = html`<${EntryView} state=${state} model=${model} maint=${maintNow} date=${n.date} setDate=${(d) => go({ date: d })} openBulk=${() => { go({ sub: 'bulk' }); window.scrollTo(0, 0); }} openChat=${() => { go({ tab: 'chat' }); }} openTraining=${() => { go({ tab: 'training', trainDate: entryDayKey() }); window.scrollTo(0, 0); }} />`;
  else if (tab === 'training') body = html`<${TrainingView} tr=${state.training} date=${n.trainDate} setDate=${(d) => go({ trainDate: d })} today=${entryDayKey()} bwOf=${(k) => (model.empty ? null : weightRef(model, k))} openChat=${(t) => { chatPrefill.set(t); go({ tab: 'chat' }); window.scrollTo(0, 0); }} />`;
  else if (tab === 'chat') body = html`<${ChatView} state=${state} date=${n.date} setDate=${(d) => go({ date: d })} maint=${maintNow} />`;
  else if (tab === 'overview') body = html`<${OverviewView} state=${state} model=${model} maintNow=${maintNow} openDay=${(d) => { go({ tab: 'entry', date: d, sub: null }); window.scrollTo(0, 0); }} />`;
  else if (tab === 'insights') body = html`<${InsightsView} model=${model} training=${state.training} />`;
  else body = html`<${SettingsView} state=${state} />`;

  return html`<div class="app">
    <header class="topbar">
      <h1>${TITLES[sub || tab]}</h1>
      <div class="top-actions">${tab === 'entry' && html`<button class="topbtn" aria-label=${sub === 'bulk' ? 'Zatvori tabelarni unos' : 'Tabelarni unos'}
        onClick=${() => { go({ sub: sub === 'bulk' ? null : 'bulk' }); window.scrollTo(0, 0); }}>
        ${sub === 'bulk' ? Icon.x() : Icon.table()}<span>${sub === 'bulk' ? 'Zatvori' : 'Tabela'}</span>
      </button>`}
      <button class=${'iconbtn' + (tab === 'settings' ? ' active' : '')} aria-label="Podešavanja" onClick=${() => { go({ tab: tab === 'settings' ? 'entry' : 'settings', sub: null }); window.scrollTo(0, 0); }}>${Icon.gear()}</button></div>
    </header>
    <main class=${tab === 'chat' ? 'chat-main' : ''}>${body}</main>
    <nav class="tabs">
      ${TABS.map((t) => html`<button class=${tab === t.id ? 'active' : ''} onClick=${() => { go({ tab: t.id, sub: null, ...(t.id === 'entry' && tab === 'entry' ? { date: entryDayKey() } : {}), ...(t.id === 'training' && tab === 'training' ? { trainDate: entryDayKey() } : {}) }); window.scrollTo(0, 0); }}>
        <span class="ico-bg">${t.icon()}</span>${t.label}
      </button>`)}
    </nav>
    ${toastMsg && html`<div class="toast" role="status">${toastMsg}</div>`}
  </div>`;
}

// Kada je tastatura otvorena (WebView se smanji), sakrij donju navigaciju
function watchKeyboard() {
  let base = window.innerHeight;
  window.addEventListener('resize', () => {
    const h = window.innerHeight;
    if (h > base) base = h;
    document.body.classList.toggle('kb', h < base * 0.78);
  });
  window.addEventListener('orientationchange', () => { base = 0; });
}

async function boot() {
  await load();
  await initChats();
  watchKeyboard();
  render(html`<${App} />`, document.getElementById('app'));

  // Podsetnici se preračunavaju pri svakoj promeni podataka i pri povratku u aplikaciju
  let t = null;
  const resched = () => {
    clearTimeout(t);
    t = setTimeout(() => scheduleReminders(getState()), 400);
  };
  // (trening ne utiče na podsetnike, pa se zbog njega ne zakazuju ponovo)
  let seen = getState();
  subscribe((s) => {
    if (s.days === seen.days && s.settings === seen.settings) return;
    seen = s;
    resched();
  });

  // Trening se snima sa malim zakašnjenjem — ne sme da se izgubi kad aplikacija ode u pozadinu
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushTraining(); });
  window.addEventListener('pagehide', flushTraining);

  // Novi dan za unos počinje u 06:00: ako je bio otvoren tekući dan, prebaci na novi
  let lastDay = entryDayKey();
  const rollover = () => {
    const now = entryDayKey();
    if (now !== lastDay) {
      if (nav.get().date === lastDay) go({ date: now });
      if (nav.get().trainDate === lastDay) go({ trainDate: now });
      lastDay = now;
    }
  };
  setInterval(rollover, 30000);

  // Automatska rezervna kopija (kad prođe zadati broj dana od poslednje)
  let backupRunning = false;
  const autoBackup = async () => {
    if (backupRunning) return;
    backupRunning = true;
    try {
      const r = await maybeAutoBackup();
      if (r?.results) toast(r.allOk ? 'Automatska rezervna kopija napravljena ✓' : 'Automatska rezervna kopija nije uspela — vidi Podešavanja', 3500);
    } catch (e) {
      console.warn('auto backup', e);
    } finally {
      backupRunning = false;
    }
  };
  setTimeout(autoBackup, 2500);

  if (isNative()) {
    onReminderTap((date) => go({ tab: 'entry', date, sub: null }));
    CapApp.addListener('appStateChange', ({ isActive }) => {
      if (isActive) {
        rollover();
        resched();
        autoBackup();
      }
    });
    CapApp.addListener('backButton', () => {
      const cur = nav.get();
      if (cur.sub) go({ sub: null });
      else if (cur.tab !== 'entry') go({ tab: 'entry' });
      else CapApp.minimizeApp();
    });
    const p = await permissionState();
    if (p === 'prompt' || p === 'prompt-with-rationale') await requestPermission();
  }
  resched();
}

boot();
