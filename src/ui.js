// Zajedničke UI komponente i ikonice.
import { html } from 'htm/preact';
import { signal } from './signal.js';

const svg = (d, extra = '') => html`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" dangerouslySetInnerHTML=${{ __html: d + extra }}></svg>`;

export const Icon = {
  edit: () => svg('<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>'),
  chart: () => svg('<path d="M3 3v18h18"/><path d="m7 15 4-4 3 3 5-6"/>'),
  bulb: () => svg('<path d="M9 18h6"/><path d="M10 22h4"/><path d="M12 2a7 7 0 0 0-4 12.7c.6.5 1 1.3 1 2.1V17h6v-.2c0-.8.4-1.6 1-2.1A7 7 0 0 0 12 2Z"/>'),
  gear: () => svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z"/>'),
  left: () => svg('<path d="m15 18-6-6 6-6"/>'),
  right: () => svg('<path d="m9 18 6-6-6-6"/>'),
  scale: () => svg('<rect x="3" y="3" width="18" height="18" rx="4"/><path d="M8 9a4 4 0 0 1 8 0"/><path d="m12 9 1.5-1.5"/>'),
  food: () => svg('<path d="M4 3v8a3 3 0 0 0 3 3v7"/><path d="M10 3v8"/><path d="M7 3v8"/><path d="M17 21V3c-2 0-3 3-3 7s1 4 3 4"/>'),
  bike: () => svg('<circle cx="5.5" cy="17.5" r="3.5"/><circle cx="18.5" cy="17.5" r="3.5"/><path d="M15 6a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z"/><path d="M12 17.5V14l-3-3 4-3 2 3h2"/>'),
  table: () => svg('<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18"/><path d="M3 15h18"/><path d="M9 3v18"/>'),
  bell: () => svg('<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>'),
  check: () => svg('<path d="M20 6 9 17l-5-5"/>'),
  chat: () => svg('<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-4.9A8 8 0 1 1 21 12Z"/><path d="M8.5 11h.01"/><path d="M12 11h.01"/><path d="M15.5 11h.01"/>'),
  camera: () => svg('<path d="M14.5 4h-5L7.5 6.5H5A2 2 0 0 0 3 8.5v9a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-9a2 2 0 0 0-2-2h-2.5Z"/><circle cx="12" cy="13" r="3.5"/>'),
  send: () => svg('<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>'),
  plus: () => svg('<path d="M12 5v14"/><path d="M5 12h14"/>'),
  up: () => svg('<path d="m6 15 6-6 6 6"/>'),
  dumbbell: () => svg('<path d="M6.5 6v12"/><path d="M17.5 6v12"/><path d="M3 9v6"/><path d="M21 9v6"/><path d="M6.5 12h11"/>'),
  x: () => svg('<path d="M18 6 6 18"/><path d="m6 6 12 12"/>'),
};

// ---------- toast ----------
export const toastSignal = signal(null);
let toastTimer = null;
export function toast(msg, ms = 2200) {
  toastSignal.set(msg);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastSignal.set(null), ms);
}

export function Tile({ label, value, unit, delta, deltaClass, wide }) {
  return html`<div class=${'tile' + (wide ? ' wide' : '')}>
    <div class="lbl">${label}</div>
    <div class="val num">${value}${unit ? html`<small>${unit}</small>` : null}</div>
    ${delta ? html`<div class="delta ${deltaClass || 'muted'}">${delta}</div>` : null}
  </div>`;
}

export function Table({ head, rows, total, onRow, rowClass }) {
  return html`<div class="tablewrap"><table>
    <thead><tr>${head.map((h) => html`<th>${h}</th>`)}</tr></thead>
    <tbody>
      ${rows.map((r, i) => html`<tr class=${(onRow ? 'clickable ' : '') + (rowClass ? rowClass(i) || '' : '')} onClick=${onRow ? () => onRow(i) : undefined}>
        ${r.map((c) => (c && typeof c === 'object' && 'v' in c ? html`<td class=${c.cls || ''}>${c.v}</td>` : html`<td>${c}</td>`))}
      </tr>`)}
      ${total ? html`<tr class="total">${total.map((c) => html`<td>${c}</td>`)}</tr>` : null}
    </tbody>
  </table></div>`;
}

// Klasa za promenu težine: rast = loše (crveno), pad = dobro (zeleno), osim ako je cilj veći od trenutne težine
export function weightDeltaClass(change, goalUp = false) {
  if (change === null || change === undefined || Math.abs(change) < 0.05) return 'muted';
  const bad = goalUp ? change < 0 : change > 0;
  return bad ? 'up-bad' : 'down-good';
}

export function Switch({ checked, onChange }) {
  return html`<label class="switch"><input type="checkbox" checked=${checked} onChange=${(e) => onChange(e.currentTarget.checked)} /><span></span></label>`;
}
