export type Role = 'ADMIN' | 'DEVOPS' | 'VIEWER';
export type Environment = 'dev' | 'staging' | 'prod';

export interface Profile {
  id: string;
  email: string;
  fullName: string;
  role: Role;
}

export interface Account extends Profile {
  protectedRole: boolean;
}

export interface Team {
  id: string;
  name: string;
  members?: Profile[];
}

export interface Project {
  id: string;
  name: string;
  description: string;
  createdAt: string;
  teams: Team[];
  environments: { id: string; type: Environment }[];
}

export const roles: Record<Role, string> = { ADMIN: 'Admin', DEVOPS: 'DevOps', VIEWER: 'Viewer' };
export const environments: Environment[] = ['dev', 'staging', 'prod'];

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export async function api<T>(path: string, method = 'GET', payload?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api/${path}`, {
      method,
      cache: 'no-store',
      headers: { 'X-CloudOps-Request': '1', ...(payload === undefined ? {} : { 'Content-Type': 'application/json' }) },
      body: payload === undefined ? undefined : JSON.stringify(payload),
    });
  } catch {
    throw new ApiError(0, 'Connexion au serveur impossible.');
  }

  if (!response.ok) {
    const error = await response.json().catch(() => null) as { message?: string | string[] } | null;
    const message = Array.isArray(error?.message) ? error.message.join(' · ') : error?.message;
    throw new ApiError(response.status, message ?? `Erreur du serveur (${response.status}).`);
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

export function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Une erreur est survenue.';
}

// ---------------------------------------------------------------------------------------------
// Infrastructure, supervision et alertes
// ---------------------------------------------------------------------------------------------
export type ServerStatus = 'running' | 'stopped' | 'maintenance';
export type AppStatus = 'running' | 'stopped' | 'error';
export type Severity = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
export type AlertStatus = 'OPEN' | 'ACKNOWLEDGED' | 'RESOLVED';
export type MetricType = 'cpu' | 'ram';
export type RangeKey = '15m' | '1h' | '6h' | '24h';

export const serverStatuses: Record<ServerStatus, string> = { running: 'En ligne', stopped: 'Arrêté', maintenance: 'Maintenance' };
export const appStatuses: Record<AppStatus, string> = { running: 'En cours', stopped: 'Arrêtée', error: 'Erreur' };
export const severities: Record<Severity, string> = { LOW: 'Faible', MEDIUM: 'Moyenne', HIGH: 'Élevée', CRITICAL: 'Critique' };
export const alertStatuses: Record<AlertStatus, string> = { OPEN: 'Ouverte', ACKNOWLEDGED: 'Acquittée', RESOLVED: 'Résolue' };
export const metricLabels: Record<MetricType, string> = { cpu: 'CPU', ram: 'RAM' };
export const ranges: Record<RangeKey, string> = { '15m': '15 min', '1h': '1 h', '6h': '6 h', '24h': '24 h' };
export const providerSuggestions = ['OVH', 'AWS', 'Hetzner', 'Scaleway', 'Azure', 'Google Cloud', 'DigitalOcean'];

export interface Ref { id: string; name: string }

export interface ServerRow {
  id: string; name: string; provider: string; region: string;
  cpu: number; ram: number; storage: number; ip: string; status: ServerStatus;
  projectId: string | null; project?: Ref | null; applicationCount?: number; createdAt: string;
}

export interface AppRow {
  id: string; name: string; version: string; status: AppStatus;
  serverId: string; server?: Ref; environmentId: string | null;
  environment?: { id: string; type: Environment } | null; createdAt: string;
}

export interface Latest { cpuUsage: number | null; ramUsage: number | null; isUp: boolean; timestamp: string }

export interface OverviewRow {
  id: string; name: string; status: ServerStatus; provider: string; region: string;
  projectId: string | null; latest: Latest | null; availability24h: number | null;
}

export interface SeriesPoint { timestamp: string; cpuUsage: number | null; ramUsage: number | null; availability: number | null }

export interface Series {
  server: { id: string; name: string; status: ServerStatus };
  range: RangeKey; bucketSeconds: number; points: SeriesPoint[];
  summary: { samples: number; avgCpu: number | null; maxCpu: number | null; avgRam: number | null; maxRam: number | null; availability: number | null };
  latest: Latest | null;
}

export interface AlertRule {
  id: string; metricType: MetricType; threshold: number; severity: Severity; enabled: boolean;
  serverId: string; server?: Ref; createdAt: string;
}

export interface AlertRow {
  id: string; message: string; severity: Severity; status: AlertStatus;
  metricType: MetricType; threshold: number; value: number;
  serverId: string; server?: Ref; createdAt: string;
  acknowledgedAt: string | null; acknowledgedBy: string | null; resolvedAt: string | null; resolvedBy: string | null;
}

export interface AlertPage { items: AlertRow[]; total: number; limit: number; offset: number }

export interface Dashboard {
  generatedAt: string;
  counters: {
    projects: number;
    servers: { total: number; running: number; stopped: number; maintenance: number };
    applications: { total: number; running: number; stopped: number; error: number };
    alerts: { active: number; open: number; acknowledged: number; critical: number };
  };
  indicators: { avgCpu: number | null; avgRam: number | null; availability24h: number | null; serversDown: number };
  charts: {
    fleet: { timestamp: string; cpuUsage: number | null; ramUsage: number | null }[];
    alertsBySeverity: { severity: Severity; count: number }[];
    serversByProvider: { provider: string; count: number }[];
    topCpu: { id: string; name: string; cpuUsage: number | null; ramUsage: number | null }[];
  };
  recentAlerts: { id: string; message: string; severity: Severity; status: AlertStatus; createdAt: string; serverId: string; serverName: string }[];
  providers: string[];
}

/** Construit une chaîne de requête en ignorant les valeurs vides. */
export function query(params: Record<string, string | number | undefined | null>) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== null && String(value).trim() !== '') search.set(key, String(value));
  const text = search.toString();
  return text ? `?${text}` : '';
}

const dateTime = new Intl.DateTimeFormat('fr', { dateStyle: 'short', timeStyle: 'medium' });
export const formatDateTime = (value: string | null | undefined) => (value ? dateTime.format(new Date(value)) : '—');
export const formatPercent = (value: number | null | undefined, digits = 1) =>
  value === null || value === undefined ? '—' : `${value.toLocaleString('fr-FR', { maximumFractionDigits: digits })} %`;
