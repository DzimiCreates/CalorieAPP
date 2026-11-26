// Grafikoni (Chart.js) — tanke linije, zaobljeni stubići, diskretna mreža, tooltip na dodir.
import { html } from 'htm/preact';
import { useEffect, useRef } from 'preact/hooks';
import {
  Chart, LineController, BarController, ScatterController, LineElement, BarElement, PointElement,
  LinearScale, CategoryScale, Tooltip, Legend, Filler,
} from 'chart.js';

Chart.register(LineController, BarController, ScatterController, LineElement, BarElement, PointElement, LinearScale, CategoryScale, Tooltip, Legend, Filler);

export function themeColors() {
  const cs = getComputedStyle(document.documentElement);
  const v = (n) => cs.getPropertyValue(n).trim();
  return {
    s1: v('--series-1'), s2: v('--series-2'), s3: v('--series-3'),
    pos: v('--div-pos'), neg: v('--div-neg'),
    muted: v('--chart-muted'), grid: v('--grid'), axis: v('--axis'),
    text: v('--text'), text2: v('--text-2'), surface: v('--surface'),
  };
}

function baseOptions(c, { yTitle, legend = true } = {}) {
  Chart.defaults.font.family = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  Chart.defaults.font.size = 11;
  Chart.defaults.color = c.text2;
  return {
    responsive: true,
    maintainAspectRatio: false,
    animation: false,
    interaction: { mode: 'index', intersect: false },
    plugins: {
      legend: legend ? {
        position: 'top', align: 'start',
        labels: { boxWidth: 10, boxHeight: 10, usePointStyle: true, pointStyle: 'rectRounded', color: c.text2, padding: 12 },
      } : { display: false },
      tooltip: {
        backgroundColor: c.surface, titleColor: c.text, bodyColor: c.text, borderColor: c.grid, borderWidth: 1,
        padding: 10, cornerRadius: 8, boxPadding: 4, usePointStyle: true,
      },
    },
    scales: {
      x: { grid: { display: false }, border: { color: c.axis }, ticks: { maxRotation: 0, autoSkip: true, autoSkipPadding: 8, color: c.text2 } },
      y: {
        grid: { color: c.grid, lineWidth: 1 }, border: { display: false },
        ticks: { color: c.text2, maxTicksLimit: 6 },
        title: yTitle ? { display: true, text: yTitle, color: c.text2 } : undefined,
      },
    },
  };
}

const fmtTip = (v, unit, digits = 0) => (v === null || v === undefined ? '–' : `${digits ? v.toFixed(digits).replace('.', ',') : Math.round(v)} ${unit}`);

// labels: string[], raw: (number|null)[], trend: (number|null)[]
export function weightConfig({ labels, raw, trend, goal }) {
  const c = themeColors();
  const o = baseOptions(c, {});
  o.scales.y.ticks.callback = (v) => String(Math.round(v * 10) / 10).replace('.', ',');
  o.plugins.tooltip.callbacks = { label: (ctx) => `${ctx.dataset.label}: ${fmtTip(ctx.parsed.y, 'kg', 1)}` };
  const many = labels.length > 60;
  const datasets = [
    {
      type: 'line', label: 'Trend', data: trend, borderColor: c.s1, backgroundColor: c.s1, borderWidth: 2,
      pointRadius: 0, pointHoverRadius: 4, tension: 0.3, spanGaps: true, order: 1,
    },
    {
      type: 'line', label: 'Merenje', data: raw, showLine: false, borderColor: c.surface, borderWidth: many ? 0 : 2,
      backgroundColor: c.muted, pointRadius: many ? 2 : 4, pointHoverRadius: 6, order: 2,
    },
  ];
  if (goal) {
    datasets.push({
      type: 'line', label: 'Cilj', data: labels.map(() => goal), borderColor: c.axis, borderWidth: 1, pointRadius: 0, pointHoverRadius: 0, order: 3,
    });
  }
  return { type: 'line', data: { labels, datasets }, options: o };
}

export function caloriesConfig({ labels, eaten, bike, title }) {
  const c = themeColors();
  const o = baseOptions(c, { yTitle: title });
  o.plugins.tooltip.callbacks = { label: (ctx) => `${ctx.dataset.label}: ${fmtTip(ctx.parsed.y, 'kcal')}` };
  const thin = labels.length > 40;
  const bar = (label, data, color) => ({
    type: 'bar', label, data, backgroundColor: color, borderRadius: { topLeft: 4, topRight: 4 }, borderSkipped: 'start',
    maxBarThickness: 24, categoryPercentage: thin ? 0.9 : 0.7, barPercentage: 0.9,
  });
  return { type: 'bar', data: { labels, datasets: [bar('Uneto', eaten, c.s1), bar('Bicikl', bike, c.s2)] }, options: o };
}

// Proteini po danu (g) sa linijom cilja (g/kg × težina)
export function proteinConfig({ labels, protein, target, title }) {
  const c = themeColors();
  const o = baseOptions(c, { yTitle: title });
  o.plugins.tooltip.callbacks = { label: (ctx) => `${ctx.dataset.label}: ${fmtTip(ctx.parsed.y, 'g')}` };
  const datasets = [{
    type: 'bar', label: 'Proteini', data: protein, backgroundColor: c.s3, borderRadius: { topLeft: 4, topRight: 4 }, borderSkipped: 'start',
    maxBarThickness: 24, categoryPercentage: labels.length > 40 ? 0.9 : 0.7, order: 2,
  }];
  if (target && target.some((v) => v !== null)) {
    datasets.push({ type: 'line', label: 'Cilj', data: target, borderColor: c.text2, borderWidth: 2, pointRadius: 0, pointHoverRadius: 0, tension: 0.2, spanGaps: true, order: 1 });
  }
  return { type: 'bar', data: { labels, datasets }, options: o };
}

// Dnevni bilans u odnosu na procenjeno održavanje (+ višak / − manjak)
export function balanceConfig({ labels, balance }) {
  const c = themeColors();
  const o = baseOptions(c, { legend: false });
  o.plugins.tooltip.callbacks = {
    label: (ctx) => {
      const v = ctx.parsed.y;
      return v >= 0 ? `Višak: +${Math.round(v)} kcal` : `Manjak: −${Math.round(-v)} kcal`;
    },
  };
  o.scales.y.grid.color = (ctx) => (ctx.tick.value === 0 ? c.axis : c.grid);
  return {
    type: 'bar',
    data: {
      labels,
      datasets: [{
        label: 'Bilans', data: balance,
        backgroundColor: balance.map((v) => (v >= 0 ? c.pos : c.neg)),
        borderRadius: 4, borderSkipped: false, maxBarThickness: 24, categoryPercentage: 0.8,
      }],
    },
    options: o,
  };
}

export function scatterConfig({ points, fit }) {
  const c = themeColors();
  const o = baseOptions(c, {});
  o.interaction = { mode: 'nearest', intersect: true };
  o.scales.x = { ...o.scales.x, type: 'linear', title: { display: true, text: 'prosečan neto unos (kcal/dan)', color: c.text2 }, grid: { color: c.grid } };
  o.scales.y.title = { display: true, text: 'promena (kg/nedelja)', color: c.text2 };
  o.scales.y.ticks.callback = (v) => String(Math.round(v * 100) / 100).replace('.', ',');
  o.scales.y.grid.color = (ctx) => (ctx.tick.value === 0 ? c.axis : c.grid);
  o.plugins.tooltip.callbacks = {
    title: (items) => items[0]?.raw?.label || '',
    label: (ctx) => ctx.dataset.label === 'Nedelja' ? `${Math.round(ctx.parsed.x)} kcal → ${ctx.parsed.y.toFixed(2).replace('.', ',')} kg` : null,
  };
  const xs = points.map((p) => p.x);
  const minX = Math.min(...xs), maxX = Math.max(...xs);
  const datasets = [
    { type: 'scatter', label: 'Nedelja', data: points, backgroundColor: c.s1, borderColor: c.surface, borderWidth: 2, pointRadius: 5, pointHoverRadius: 7 },
  ];
  if (fit) {
    datasets.push({
      type: 'line', label: 'Linija trenda', data: [{ x: minX, y: fit.a + fit.b * minX }, { x: maxX, y: fit.a + fit.b * maxX }],
      borderColor: c.s2, borderWidth: 2, pointRadius: 0, pointHoverRadius: 0,
    });
  }
  return { type: 'scatter', data: { datasets }, options: o };
}

export function ChartBox({ config, height = 220, label }) {
  const ref = useRef(null);
  const chartRef = useRef(null);
  useEffect(() => {
    if (!ref.current || !config) return undefined;
    chartRef.current?.destroy();
    chartRef.current = new Chart(ref.current, config);
    return () => {
      chartRef.current?.destroy();
      chartRef.current = null;
    };
  }, [config]);
  return html`<div class="chart" style=${{ height: height + 'px' }}><canvas ref=${ref} role="img" aria-label=${label || 'grafikon'}></canvas></div>`;
}
