// Podsetnici: lokalna obaveštenja zakazana unapred za narednih N dana.
// Za dan koji je već popunjen podsetnik se NE zakazuje (ili se otkazuje čim se unese podatak),
// tako da se obaveštenje pojavi samo ako do zadatog vremena nisi uneo podatke.
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { addDays, todayKey, parseKey } from './dates.js';
import { isNum } from './format.js';

const DAYS_AHEAD = 45;
const CHANNEL = 'podsetnici';

export const isNative = () => Capacitor.isNativePlatform();

export function reminderId(key, type) {
  // npr. 2026-11-26, tip 1 -> 2611261 (staje u int32)
  return Number(key.slice(2).replace(/-/g, '')) * 10 + type;
}

function atTime(key, hhmm) {
  const [h, m] = (hhmm || '00:00').split(':').map(Number);
  const d = parseKey(key);
  d.setHours(h, m, 0, 0);
  return d;
}

export async function permissionState() {
  if (!isNative()) return 'web';
  try {
    return (await LocalNotifications.checkPermissions()).display;
  } catch {
    return 'unknown';
  }
}

export async function requestPermission() {
  if (!isNative()) return 'web';
  try {
    return (await LocalNotifications.requestPermissions()).display;
  } catch {
    return 'unknown';
  }
}

let channelReady = false;
async function ensureChannel() {
  if (channelReady) return;
  try {
    await LocalNotifications.createChannel({
      id: CHANNEL,
      name: 'Podsetnici za unos',
      description: 'Uveče za kalorije i bicikl, ujutru za težinu',
      importance: 4,
      visibility: 1,
      vibration: true,
    });
  } catch (e) {
    console.warn('createChannel', e);
  }
  channelReady = true;
}

function calBody(e) {
  const missEaten = !isNum(e?.eaten), missBike = !isNum(e?.bike);
  if (missEaten && missBike) return 'Unesi koliko si kalorija pojeo danas i koliko si potrošio na bicikli.';
  if (missEaten) return 'Fale ti još unete kalorije (hrana) za danas.';
  return 'Fale ti još kalorije sa bicikla za danas (unesi 0 ako nisi vozio).';
}

let running = null;
let queued = null;

// Serijalizovano: ako se pozove dok traje prethodno zakazivanje, izvršiće se još jednom na kraju.
export function scheduleReminders(state) {
  if (!isNative()) return Promise.resolve({ ok: false, reason: 'web' });
  if (running) {
    queued = state;
    return running;
  }
  running = doSchedule(state)
    .catch((e) => {
      console.error('scheduleReminders', e);
      return { ok: false, reason: String(e?.message || e) };
    })
    .finally(() => {
      running = null;
      if (queued) {
        const s = queued;
        queued = null;
        scheduleReminders(s);
      }
    });
  return running;
}

async function doSchedule(state) {
  const perm = await LocalNotifications.checkPermissions();
  if (perm.display !== 'granted') return { ok: false, reason: 'perm' };
  await ensureChannel();

  const pending = await LocalNotifications.getPending();
  if (pending.notifications.length) {
    await LocalNotifications.cancel({ notifications: pending.notifications.map((n) => ({ id: n.id })) });
  }

  // ukloni već prikazana obaveštenja za današnji dan ako je unos u međuvremenu završen
  const today = todayKey();
  const te = state.days[today] || {};
  try {
    const delivered = await LocalNotifications.getDeliveredNotifications();
    const remove = delivered.notifications.filter((n) => {
      if (n.id === reminderId(today, 1)) return isNum(te.eaten) && isNum(te.bike);
      if (n.id === reminderId(today, 2)) return isNum(te.weight);
      return false;
    });
    if (remove.length) await LocalNotifications.removeDeliveredNotifications({ notifications: remove });
  } catch (e) {
    console.warn('delivered', e);
  }

  const s = state.settings;
  if (!s.remindersOn) return { ok: true, count: 0 };

  const now = Date.now() + 20000;
  const list = [];
  for (let i = 0; i < DAYS_AHEAD; i++) {
    const key = addDays(today, i);
    const e = state.days[key] || {};
    const wAt = atTime(key, s.weightTime);
    if (!isNum(e.weight) && wAt.getTime() > now) {
      list.push({
        id: reminderId(key, 2),
        title: 'Jutarnje merenje ⚖️',
        body: 'Izmeri se i unesi današnju težinu.',
        schedule: { at: wAt, allowWhileIdle: true },
        channelId: CHANNEL,
        autoCancel: true,
        smallIcon: 'ic_stat_notify',
        extra: { date: key, type: 'weight' },
      });
    }
    const cAt = atTime(key, s.calTime);
    if ((!isNum(e.eaten) || !isNum(e.bike)) && cAt.getTime() > now) {
      list.push({
        id: reminderId(key, 1),
        title: 'Unos kalorija za danas 🍽️🚴',
        body: calBody(e),
        schedule: { at: cAt, allowWhileIdle: true },
        channelId: CHANNEL,
        autoCancel: true,
        smallIcon: 'ic_stat_notify',
        extra: { date: key, type: 'cal' },
      });
    }
  }
  if (list.length) await LocalNotifications.schedule({ notifications: list });
  return { ok: true, count: list.length, next: list.slice().sort((a, b) => a.schedule.at - b.schedule.at)[0]?.schedule.at };
}

export async function sendTest() {
  if (!isNative()) return 'web';
  let p = await permissionState();
  if (p !== 'granted') p = await requestPermission();
  if (p !== 'granted') return p;
  await ensureChannel();
  await LocalNotifications.schedule({
    notifications: [{
      id: 999,
      title: 'Probno obaveštenje ✅',
      body: 'Podsetnici rade. Ovako će izgledati uveče i ujutru.',
      schedule: { at: new Date(Date.now() + 5000), allowWhileIdle: true },
      channelId: CHANNEL,
      smallIcon: 'ic_stat_notify',
      extra: { date: todayKey(), type: 'test' },
    }],
  });
  return 'ok';
}

export async function pendingCount() {
  if (!isNative()) return null;
  try {
    return (await LocalNotifications.getPending()).notifications.filter((n) => n.id !== 999).length;
  } catch {
    return null;
  }
}

export function onReminderTap(fn) {
  if (!isNative()) return;
  LocalNotifications.addListener('localNotificationActionPerformed', (ev) => {
    const extra = ev?.notification?.extra;
    if (extra?.date) fn(extra.date, extra.type);
  });
}
