'use client';

import type { ReactNode } from 'react';
import { appStatuses, alertStatuses, formatPercent, serverStatuses, severities } from './client';
import type { AlertStatus, AppStatus, ServerStatus, Severity } from './client';

type Kind = ServerStatus | AppStatus | AlertStatus | Severity;
const labels: Record<string, string> = { ...serverStatuses, ...appStatuses, ...alertStatuses, ...severities };

export function StatusTag({ kind, children }: { kind: Kind; children?: ReactNode }) {
  return <span className={`tag status-${kind.toLowerCase()}`}>{children ?? labels[kind]}</span>;
}

/** Jauge horizontale : vert < 70 %, orange < 90 %, rouge au-delà. */
export function Meter({ value, label }: { value: number | null | undefined; label: string }) {
  const level = value === null || value === undefined ? 'none' : value >= 90 ? 'crit' : value >= 70 ? 'warn' : 'ok';
  return <div className="meter-row">
    <span className="meter-label">{label}</span>
    <span className={`meter ${level}`} role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={value ?? undefined}>
      <span style={{ width: `${value ?? 0}%` }} />
    </span>
    <span className="meter-value">{formatPercent(value)}</span>
  </div>;
}

export function Stat({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: ReactNode; tone?: 'danger' | 'warn' }) {
  return <div className={`stat${tone ? ` tone-${tone}` : ''}`}><span className="stat-label">{label}</span><strong className="stat-value">{value}</strong>{hint && <span className="stat-hint">{hint}</span>}</div>;
}

export function Panel({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return <section className="panel"><header><h2>{title}</h2>{action}</header>{children}</section>;
}

export function LiveNote({ seconds }: { seconds: number }) {
  return <span className="live"><span className="live-dot" aria-hidden="true" />Mise à jour automatique · {seconds} s</span>;
}

export function ErrorBox({ message, retry }: { message: string; retry?: () => void }) {
  if (!message) return null;
  return <div className="error" role="alert">{message} {retry && <button className="text-button" type="button" onClick={retry}>Réessayer</button>}</div>;
}
