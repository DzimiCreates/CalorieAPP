import { html } from 'htm/preact';
import { useMemo } from 'preact/hooks';
import { buildInsights } from '../analysis.js';
import { ChartBox, scatterConfig } from '../charts.js';
import { Table } from '../ui.js';

const ICONS = {
  trend: '📈', factors: '🧭', training: '🏋️', maint: '🔥', segments: '⚖️', protein: '🥩', relation: '🔗', nextday: '🌅', wtime: '⏰', weekdays: '📅', bike: '🚴', consistency: '✅', overview: '📋',
};

function InsightCard({ ins }) {
  const scatter = useMemo(() => (ins.scatter ? scatterConfig({ points: ins.scatter, fit: ins.fit }) : null), [ins]);
  if (ins.need) {
    return html`<div class="card need"><h2>${ICONS[ins.id] || '•'} ${ins.title}</h2><p class="small muted" style="margin:0">${ins.need}</p></div>`;
  }
  return html`<div class=${'card ' + (ins.level === 'good' ? 'good' : ins.level === 'warn' ? 'warn' : '')}>
    <h2>${ICONS[ins.id] || '•'} ${ins.title}</h2>
    <div class="lines">${ins.lines.map((l) => html`<p>${l}</p>`)}</div>
    ${scatter && html`<div class="mt"><${ChartBox} config=${scatter} height=${220} label="Nedeljni neto unos naspram promene težine" /></div>`}
    ${ins.table && html`<div class="mt"><${Table} head=${ins.table.head} rows=${ins.table.rows} /></div>`}
    ${ins.note && html`<p class="note">${ins.note}</p>`}
  </div>`;
}

export function InsightsView({ model, training }) {
  const insights = useMemo(() => buildInsights({ ...model, training }), [model, training]);
  if (model.empty) {
    return html`<div class="empty"><div class="big">💡</div><p>Zaključci se pojavljuju kada se skupi bar par nedelja podataka.</p></div>`;
  }
  const ready = insights.filter((i) => !i.need);
  const waiting = insights.filter((i) => i.need);
  return html`
    <p class="small muted" style="margin:8px 2px 0">Automatski izvedeno iz tvojih unosa. Što više dana sa kompletnim unosom (kalorije, bicikl, jutarnja težina), to su procene tačnije.</p>
    ${ready.map((ins) => html`<${InsightCard} ins=${ins} key=${ins.id} />`)}
    ${waiting.length > 0 && html`<h3 class="small muted" style="margin:18px 2px 0;font-weight:600">Čeka više podataka</h3>`}
    ${waiting.map((ins) => html`<${InsightCard} ins=${ins} key=${ins.id} />`)}
  `;
}
