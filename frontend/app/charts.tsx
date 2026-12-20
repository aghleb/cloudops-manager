'use client';

import { useState } from 'react';
import type { PointerEvent } from 'react';
import { formatPercent } from './client';

export interface ChartSeries<T> { key: keyof T & string; label: string; color: string }
export interface Threshold { value: number; label: string; color?: string }

const W = 720;
const margin = { left: 38, right: 12, top: 12, bottom: 24 };
const time = new Intl.DateTimeFormat('fr', { hour: '2-digit', minute: '2-digit' });
const full = new Intl.DateTimeFormat('fr', { dateStyle: 'short', timeStyle: 'medium' });

/** Courbe temporelle en pourcentage (0–100), sans dépendance externe. */
export function LineChart<T extends { timestamp: string }>({ points, series, thresholds = [], height = 230, title }: {
  points: T[]; series: ChartSeries<T>[]; thresholds?: Threshold[]; height?: number; title: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  if (!points.length) return <div className="empty chart-empty">Aucune mesure sur cette période.</div>;

  const times = points.map((point) => new Date(point.timestamp).getTime());
  const start = times[0];
  const span = Math.max(times[times.length - 1] - start, 1);
  const plotW = W - margin.left - margin.right;
  const plotH = height - margin.top - margin.bottom;
  const x = (t: number) => margin.left + (points.length === 1 ? plotW / 2 : ((t - start) / span) * plotW);
  const y = (value: number) => margin.top + (1 - Math.min(Math.max(value, 0), 100) / 100) * plotH;

  const value = (point: T, key: keyof T & string) => {
    const raw = point[key];
    return typeof raw === 'number' ? raw : null;
  };

  const paths = series.map((line) => {
    let path = '';
    let open = false;
    points.forEach((point, index) => {
      const current = value(point, line.key);
      if (current === null) { open = false; return; }
      path += `${open ? 'L' : 'M'}${x(times[index]).toFixed(1)},${y(current).toFixed(1)}`;
      open = true;
    });
    return path;
  });

  // Étiquettes dédoublonnées : avec très peu de mesures, plusieurs repères auraient la même heure.
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((ratio) => start + span * ratio)
    .filter((tick, index, all) => index === 0 || time.format(new Date(tick)) !== time.format(new Date(all[index - 1])));

  function move(event: PointerEvent<SVGSVGElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    const target = start + (((event.clientX - box.left) / box.width) * W - margin.left) / plotW * span;
    let best = 0;
    times.forEach((t, index) => { if (Math.abs(t - target) < Math.abs(times[best] - target)) best = index; });
    setHover(best);
  }

  const active = hover !== null && hover < points.length ? points[hover] : null;

  return <div className="chart">
    <div className="chart-legend">{series.map((line) => <span key={line.key}><i style={{ background: line.color }} />{line.label}</span>)}
      {thresholds.map((line) => <span key={`${line.label}${line.value}`}><i className="dash" style={{ borderColor: line.color ?? '#a72b34' }} />{line.label}</span>)}</div>
    <svg viewBox={`0 0 ${W} ${height}`} role="img" aria-label={title} onPointerMove={move} onPointerLeave={() => setHover(null)}>
      {[0, 25, 50, 75, 100].map((tick) => <g key={tick}>
        <line x1={margin.left} x2={W - margin.right} y1={y(tick)} y2={y(tick)} className="grid-line" />
        <text x={margin.left - 7} y={y(tick) + 4} textAnchor="end" className="axis-label">{tick}%</text>
      </g>)}
      {ticks.map((tick, index) => <text key={index} x={x(tick)} y={height - 6} textAnchor={index === 0 ? 'start' : index === ticks.length - 1 ? 'end' : 'middle'} className="axis-label">{time.format(new Date(tick))}</text>)}
      {thresholds.map((line) => <line key={`${line.label}${line.value}`} x1={margin.left} x2={W - margin.right} y1={y(line.value)} y2={y(line.value)} className="threshold-line" style={{ stroke: line.color ?? '#a72b34' }} />)}
      {series.map((line, index) => <path key={line.key} d={paths[index]} fill="none" stroke={line.color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />)}
      {points.length === 1 && series.map((line) => { const v = value(points[0], line.key); return v === null ? null : <circle key={line.key} cx={x(times[0])} cy={y(v)} r="3.5" fill={line.color} />; })}
      {active && hover !== null && <g>
        <line x1={x(times[hover])} x2={x(times[hover])} y1={margin.top} y2={margin.top + plotH} className="cursor-line" />
        {series.map((line) => { const v = value(active, line.key); return v === null ? null : <circle key={line.key} cx={x(times[hover])} cy={y(v)} r="4" fill={line.color} stroke="white" strokeWidth="1.5" />; })}
      </g>}
    </svg>
    {active && hover !== null && <div className="chart-tip" style={{ left: `${Math.min(Math.max((x(times[hover]) / W) * 100, 14), 86)}%` }}>
      <strong>{full.format(new Date(active.timestamp))}</strong>
      {series.map((line) => <span key={line.key}><i style={{ background: line.color }} />{line.label} : {formatPercent(value(active, line.key))}</span>)}
    </div>}
  </div>;
}

/** Liste de barres horizontales (répartitions, classements). */
export function BarList({ items, max, unit = '', empty = 'Aucune donnée.' }: {
  items: { label: string; value: number; color?: string }[]; max?: number; unit?: string; empty?: string;
}) {
  if (!items.length) return <p className="muted">{empty}</p>;
  const top = max ?? Math.max(...items.map((item) => item.value), 1);
  return <ul className="bars">{items.map((item) => <li key={item.label}>
    <span className="bar-label">{item.label}</span>
    <span className="bar-track"><span className="bar-fill" style={{ width: `${Math.min(100, (item.value / top) * 100)}%`, background: item.color }} /></span>
    <span className="bar-value">{item.value.toLocaleString('fr-FR', { maximumFractionDigits: 1 })}{unit}</span>
  </li>)}</ul>;
}
