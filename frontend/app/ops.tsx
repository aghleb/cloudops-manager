'use client';

import { useEffect, useState } from 'react';
import {
  alertStatuses, api, formatDateTime, formatPercent, metricLabels, query, ranges, severities,
} from './client';
import type {
  AlertPage, AlertRow, AlertRule, Dashboard, OverviewRow, Project, RangeKey, Series, ServerRow, Severity,
} from './client';
import { BarList, LineChart } from './charts';
import { EditorDialog } from './forms';
import type { Editor } from './forms';
import { useAction, useApi, useSession } from './hooks';
import { ErrorBox, LiveNote, Meter, Panel, Stat, StatusTag } from './ui';

const REFRESH = 10_000;
const severityColors: Record<Severity, string> = { LOW: '#6b8f7d', MEDIUM: '#d9a521', HIGH: '#e0742b', CRITICAL: '#a72b34' };
const CPU = '#126647';
const RAM = '#6a4fb3';

function ScopeFilters({ projectId, setProjectId, provider, setProvider, providers }: {
  projectId: string; setProjectId: (value: string) => void; provider: string; setProvider: (value: string) => void; providers: string[];
}) {
  const projects = useApi<Project[]>('projects');
  return <form className="filters auto" onSubmit={(event) => event.preventDefault()} onReset={() => { setProjectId(''); setProvider(''); }}>
    <label>Projet<select value={projectId} onChange={(event) => setProjectId(event.target.value)}><option value="">Tous les projets</option>{projects.data?.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}</select></label>
    <label>Fournisseur<select value={provider} onChange={(event) => setProvider(event.target.value)}><option value="">Tous les fournisseurs</option>{providers.map((name) => <option key={name}>{name}</option>)}</select></label>
    <button className="text-button reset" type="reset" disabled={!projectId && !provider}>Réinitialiser</button>
  </form>;
}

// ---------------------------------------------------------------------------------------------
// Dashboard
// ---------------------------------------------------------------------------------------------
export function DashboardView() {
  const [projectId, setProjectId] = useState('');
  const [provider, setProvider] = useState('');
  const [providers, setProviders] = useState<string[]>([]);
  const dashboard = useApi<Dashboard>(`dashboard${query({ projectId, provider })}`, REFRESH);
  const data = dashboard.data;

  useEffect(() => { if (data) setProviders(data.providers); }, [data]);

  return <>
    <div className="section-heading"><h1>Tableau de bord</h1><LiveNote seconds={REFRESH / 1000} /></div>
    <ScopeFilters projectId={projectId} setProjectId={setProjectId} provider={provider} setProvider={setProvider} providers={providers} />
    <ErrorBox message={dashboard.error} retry={dashboard.reload} />
    {dashboard.loading && <p className="empty" role="status">Chargement…</p>}
    {data && <>
      <div className="stats">
        <Stat label="Projets" value={data.counters.projects} />
        <Stat label="Serveurs" value={data.counters.servers.total} hint={`${data.counters.servers.running} en ligne · ${data.counters.servers.stopped} arrêtés · ${data.counters.servers.maintenance} en maintenance`} />
        <Stat label="Applications" value={data.counters.applications.total} hint={`${data.counters.applications.running} en cours · ${data.counters.applications.stopped} arrêtées · ${data.counters.applications.error} en erreur`} tone={data.counters.applications.error ? 'warn' : undefined} />
        <Stat label="Alertes actives" value={data.counters.alerts.active} hint={`${data.counters.alerts.open} ouvertes · ${data.counters.alerts.acknowledged} acquittées · ${data.counters.alerts.critical} critiques`} tone={data.counters.alerts.critical ? 'danger' : data.counters.alerts.active ? 'warn' : undefined} />
      </div>
      <div className="stats">
        <Stat label="CPU moyen" value={formatPercent(data.indicators.avgCpu)} />
        <Stat label="RAM moyenne" value={formatPercent(data.indicators.avgRam)} />
        <Stat label="Disponibilité 24 h" value={formatPercent(data.indicators.availability24h, 2)} />
        <Stat label="Serveurs injoignables" value={data.indicators.serversDown} tone={data.indicators.serversDown ? 'danger' : undefined} />
      </div>
      <Panel title="Charge moyenne du parc · dernière heure">
        <LineChart title="Charge moyenne CPU et RAM du parc" points={data.charts.fleet} series={[{ key: 'cpuUsage', label: 'CPU', color: CPU }, { key: 'ramUsage', label: 'RAM', color: RAM }]} />
      </Panel>
      <div className="panel-grid">
        <Panel title="Alertes actives par gravité">
          <BarList items={data.charts.alertsBySeverity.map(({ severity, count }) => ({ label: severities[severity], value: count, color: severityColors[severity] }))} />
        </Panel>
        <Panel title="Serveurs par fournisseur">
          <BarList items={data.charts.serversByProvider.map(({ provider: name, count }) => ({ label: name, value: count }))} empty="Aucun serveur." />
        </Panel>
        <Panel title="Top 5 · utilisation CPU">
          <BarList max={100} unit=" %" items={data.charts.topCpu.map(({ name, cpuUsage }) => ({ label: name, value: cpuUsage ?? 0 }))} empty="Aucune mesure." />
        </Panel>
      </div>
      <Panel title="Dernières alertes">
        {data.recentAlerts.length ? <ul className="activity">{data.recentAlerts.map((alert) => <li key={alert.id}>
          <StatusTag kind={alert.severity} /><span className="activity-text">{alert.message}</span><StatusTag kind={alert.status} /><time dateTime={alert.createdAt}>{formatDateTime(alert.createdAt)}</time>
        </li>)}</ul> : <p className="muted">Aucune alerte enregistrée.</p>}
      </Panel>
    </>}
  </>;
}

// ---------------------------------------------------------------------------------------------
// Monitoring
// ---------------------------------------------------------------------------------------------
export function Monitoring({ initialServerId = '' }: { initialServerId?: string }) {
  const { canManage } = useSession();
  const [projectId, setProjectId] = useState('');
  const [provider, setProvider] = useState('');
  const [selected, setSelected] = useState(initialServerId);
  const [range, setRange] = useState<RangeKey>('1h');
  const [editor, setEditor] = useState<Editor | null>(null);
  const [notice, setNotice] = useState('');
  const overview = useApi<OverviewRow[]>(`monitoring/overview${query({ projectId, provider })}`, REFRESH);
  const servers = useApi<ServerRow[]>('servers');

  const current = overview.data?.find(({ id }) => id === selected) ?? overview.data?.[0];
  const serverId = current?.id ?? null;
  const series = useApi<Series>(serverId ? `servers/${serverId}/metrics?range=${range}` : null, REFRESH);
  const rules = useApi<AlertRule[]>(serverId ? `alert-rules?serverId=${serverId}` : null, 30_000);
  const providers = [...new Set((servers.data ?? []).map(({ provider: name }) => name))].sort((a, b) => a.localeCompare(b));
  const thresholds = (type: 'cpu' | 'ram') => (rules.data ?? []).filter((rule) => rule.serverId === serverId && rule.enabled && rule.metricType === type)
    .map((rule) => ({ value: rule.threshold, label: `Seuil ${severities[rule.severity].toLowerCase()} ${rule.threshold} %`, color: severityColors[rule.severity] }));

  const data = series.data?.server.id === serverId ? series.data : undefined;

  return <>
    <div className="section-heading"><h1>Monitoring</h1><LiveNote seconds={REFRESH / 1000} /></div>
    <ScopeFilters projectId={projectId} setProjectId={setProjectId} provider={provider} setProvider={setProvider} providers={providers} />
    {notice && <p className="notice" role="status">{notice}</p>}
    <ErrorBox message={overview.error} retry={overview.reload} />
    {overview.loading && <p className="empty" role="status">Chargement…</p>}
    {overview.data && !overview.data.length && <div className="empty">Aucun serveur à superviser.</div>}
    {overview.data && overview.data.length > 0 && <>
      <div className="server-cards">{overview.data.map((server) => <button key={server.id} type="button" className={`server-card${server.id === serverId ? ' selected' : ''}`} aria-pressed={server.id === serverId} onClick={() => setSelected(server.id)}>
        <span className="server-card-head"><strong>{server.name}</strong>
          {server.status === 'maintenance' ? <StatusTag kind="maintenance" /> : server.latest ? <span className={`tag ${server.latest.isUp ? 'status-running' : 'status-error'}`}>{server.latest.isUp ? 'Joignable' : 'Injoignable'}</span> : <span className="tag">Sans mesure</span>}
        </span>
        <small>{server.provider} · {server.region}</small>
        <Meter label="CPU" value={server.latest?.isUp ? server.latest.cpuUsage : null} />
        <Meter label="RAM" value={server.latest?.isUp ? server.latest.ramUsage : null} />
        <small>Disponibilité 24 h : <strong>{formatPercent(server.availability24h, 2)}</strong></small>
      </button>)}</div>

      {current && <section className="panel detail" aria-label={`Détail de ${current.name}`}>
        <header className="detail-head">
          <div><h2>{current.name}</h2><small>Dernière mesure : {formatDateTime(data?.latest?.timestamp ?? current.latest?.timestamp)}</small></div>
          <div className="detail-tools">
            <div className="segmented" role="group" aria-label="Période">{(Object.keys(ranges) as RangeKey[]).map((key) => <button key={key} type="button" aria-pressed={range === key} onClick={() => setRange(key)}>{ranges[key]}</button>)}</div>
            {canManage && <button className="button secondary" type="button" onClick={() => { setNotice(''); setEditor({ kind: 'metric', server: { id: current.id, name: current.name } }); }}>Mesure manuelle</button>}
          </div>
        </header>
        <ErrorBox message={series.error} retry={series.reload} />
        {!data && !series.error && <p className="empty" role="status">Chargement des mesures…</p>}
        {data && <>
          <div className="stats compact">
            <Stat label="Disponibilité" value={formatPercent(data.summary.availability, 2)} />
            <Stat label="CPU moyen" value={formatPercent(data.summary.avgCpu)} hint={`pic ${formatPercent(data.summary.maxCpu)}`} />
            <Stat label="RAM moyenne" value={formatPercent(data.summary.avgRam)} hint={`pic ${formatPercent(data.summary.maxRam)}`} />
            <Stat label="Mesures" value={data.summary.samples.toLocaleString('fr-FR')} hint={`1 point = ${data.bucketSeconds} s`} />
          </div>
          <h3>Utilisation CPU</h3>
          <LineChart title={`Utilisation CPU de ${current.name}`} points={data.points} series={[{ key: 'cpuUsage', label: 'CPU', color: CPU }]} thresholds={thresholds('cpu')} height={210} />
          <h3>Utilisation RAM</h3>
          <LineChart title={`Utilisation RAM de ${current.name}`} points={data.points} series={[{ key: 'ramUsage', label: 'RAM', color: RAM }]} thresholds={thresholds('ram')} height={210} />
          <h3>Disponibilité</h3>
          <LineChart title={`Disponibilité de ${current.name}`} points={data.points} series={[{ key: 'availability', label: 'Disponibilité', color: '#2b6cb0' }]} height={170} />
        </>}
      </section>}
    </>}
    {canManage && editor && <EditorDialog editor={editor} context={{}} close={() => setEditor(null)}
      saved={(message) => { setNotice(message ?? 'Mesure enregistrée.'); setEditor(null); overview.reload(); series.reload(); }} />}
  </>;
}

// ---------------------------------------------------------------------------------------------
// Alertes : incidents et seuils
// ---------------------------------------------------------------------------------------------
const PAGE = 15;

function Incidents({ servers, canManage }: { servers: ServerRow[]; canManage: boolean }) {
  const [status, setStatus] = useState('ACTIVE');
  const [severity, setSeverity] = useState('');
  const [serverId, setServerId] = useState('');
  const [offset, setOffset] = useState(0);
  const [notice, setNotice] = useState('');
  const alerts = useApi<AlertPage>(`alerts${query({ status, severity, serverId, limit: PAGE, offset })}`, REFRESH);
  const action = useAction();
  const page = alerts.data;
  const filtered = status !== 'ACTIVE' || Boolean(severity || serverId);

  async function transition(alert: AlertRow, kind: 'acknowledge' | 'resolve') {
    setNotice('');
    if (await action.run(() => api(`alerts/${alert.id}/${kind}`, 'PATCH'))) {
      setNotice(kind === 'acknowledge' ? 'Alerte acquittée.' : 'Alerte résolue.');
    }
    alerts.reload();
  }

  const change = (setter: (value: string) => void) => (value: string) => { setter(value); setOffset(0); };

  return <>
    <form className="filters auto" onSubmit={(event) => event.preventDefault()} onReset={() => { setStatus('ACTIVE'); setSeverity(''); setServerId(''); setOffset(0); }}>
      <label>Statut<select value={status} onChange={(event) => change(setStatus)(event.target.value)}>
        <option value="ACTIVE">Actives (non résolues)</option><option value="">Historique complet</option>
        {Object.entries(alertStatuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select></label>
      <label>Gravité<select value={severity} onChange={(event) => change(setSeverity)(event.target.value)}><option value="">Toutes</option>{Object.entries(severities).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label>Serveur<select value={serverId} onChange={(event) => change(setServerId)(event.target.value)}><option value="">Tous</option>{servers.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}</select></label>
      <button className="text-button reset" type="reset" disabled={!filtered}>Réinitialiser</button>
    </form>
    {notice && <p className="notice" role="status">{notice}</p>}
    <ErrorBox message={alerts.error || action.error} retry={alerts.error ? alerts.reload : undefined} />
    {alerts.loading ? <p className="empty" role="status">Chargement…</p> : page && <>
      <p className="result-count">{page.total} {page.total === 1 ? 'alerte' : 'alertes'}</p>
      {page.items.length ? <div className="table-wrap"><table>
        <thead><tr><th scope="col">Déclenchée</th><th scope="col">Gravité</th><th scope="col">Serveur</th><th scope="col">Détail</th><th scope="col">Statut</th><th scope="col">Suivi</th>{canManage && <th scope="col">Actions</th>}</tr></thead>
        <tbody>{page.items.map((alert) => <tr key={alert.id}>
          <td className="nowrap">{formatDateTime(alert.createdAt)}</td>
          <td><StatusTag kind={alert.severity} /></td>
          <td>{alert.server?.name}</td>
          <td className="message">{alert.message}</td>
          <td><StatusTag kind={alert.status} /></td>
          <td><small>{alert.acknowledgedBy && <>Acquittée par {alert.acknowledgedBy}<br />{formatDateTime(alert.acknowledgedAt)}<br /></>}{alert.resolvedBy && <>Résolue par {alert.resolvedBy}<br />{formatDateTime(alert.resolvedAt)}</>}{!alert.acknowledgedBy && !alert.resolvedBy && '—'}</small></td>
          {canManage && <td><div className="row-actions wrap">
            {alert.status === 'OPEN' && <button type="button" className="text-button" disabled={action.busy} onClick={() => void transition(alert, 'acknowledge')}>Acquitter</button>}
            {alert.status !== 'RESOLVED' && <button type="button" className="text-button" disabled={action.busy} onClick={() => void transition(alert, 'resolve')}>Résoudre</button>}
          </div></td>}
        </tr>)}</tbody>
      </table></div> : <div className="empty">{filtered ? 'Aucune alerte ne correspond aux filtres.' : 'Aucune alerte active.'}</div>}
      {page.total > PAGE && <nav className="pager" aria-label="Pagination">
        <button className="button secondary" type="button" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE))}>Précédentes</button>
        <span>{offset + 1}–{Math.min(offset + PAGE, page.total)} sur {page.total}</span>
        <button className="button secondary" type="button" disabled={offset + PAGE >= page.total} onClick={() => setOffset(offset + PAGE)}>Suivantes</button>
      </nav>}
    </>}
  </>;
}

function Thresholds({ servers, canManage }: { servers: ServerRow[]; canManage: boolean }) {
  const [serverId, setServerId] = useState('');
  const rules = useApi<AlertRule[]>(`alert-rules${query({ serverId })}`);
  const action = useAction();
  const [editor, setEditor] = useState<Editor | null>(null);
  const [notice, setNotice] = useState('');
  const list = rules.data ?? [];
  const options = servers.map(({ id, name, projectId }) => ({ id, name, projectId }));

  async function toggle(rule: AlertRule) {
    setNotice('');
    await action.run(() => api(`alert-rules/${rule.id}`, 'PUT', { metricType: rule.metricType, threshold: rule.threshold, severity: rule.severity, enabled: !rule.enabled }));
    rules.reload();
  }

  return <>
    <div className="toolbar">
      <form className="filters auto single" onSubmit={(event) => event.preventDefault()}>
        <label>Serveur<select value={serverId} onChange={(event) => setServerId(event.target.value)}><option value="">Tous</option>{servers.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}</select></label>
      </form>
      {canManage && <button className="button primary" type="button" disabled={!servers.length} onClick={() => { setNotice(''); setEditor({ kind: 'rule', serverId: serverId || undefined }); }}><span aria-hidden="true">+</span> Nouveau seuil</button>}
    </div>
    {notice && <p className="notice" role="status">{notice}</p>}
    <ErrorBox message={rules.error || action.error} retry={rules.error ? rules.reload : undefined} />
    {rules.loading ? <p className="empty" role="status">Chargement…</p> : rules.data && (list.length ? <div className="table-wrap"><table>
      <thead><tr><th scope="col">Serveur</th><th scope="col">Condition</th><th scope="col">Gravité</th><th scope="col">État</th>{canManage && <th scope="col">Actions</th>}</tr></thead>
      <tbody>{list.map((rule) => <tr key={rule.id}>
        <td><strong>{rule.server?.name}</strong></td>
        <td>{metricLabels[rule.metricType]} &gt; <strong>{rule.threshold.toLocaleString('fr-FR')} %</strong></td>
        <td><StatusTag kind={rule.severity} /></td>
        <td>{rule.enabled ? <span className="tag status-running">Actif</span> : <span className="tag status-stopped">Désactivé</span>}</td>
        {canManage && <td><div className="row-actions wrap">
          <button type="button" className="text-button" disabled={action.busy} onClick={() => void toggle(rule)}>{rule.enabled ? 'Désactiver' : 'Activer'}<span className="sr-only"> ce seuil</span></button>
          <button type="button" className="text-button" onClick={() => { setNotice(''); setEditor({ kind: 'rule', rule }); }}>Modifier<span className="sr-only"> ce seuil</span></button>
          <button type="button" className="text-button remove" onClick={() => { setNotice(''); setEditor({ kind: 'delete', resource: 'alert-rules', id: rule.id, name: `${metricLabels[rule.metricType]} > ${rule.threshold} % sur ${rule.server?.name ?? 'ce serveur'}` }); }}>Supprimer<span className="sr-only"> ce seuil</span></button>
        </div></td>}
      </tr>)}</tbody>
    </table></div> : <div className="empty">Aucun seuil configuré.</div>)}
    {canManage && editor && <EditorDialog editor={editor} context={{ servers: options }} close={() => setEditor(null)}
      saved={(message) => { setNotice(message ?? (editor.kind === 'delete' ? 'Suppression effectuée.' : 'Seuil enregistré.')); setEditor(null); rules.reload(); }} />}
  </>;
}

export function Alerts() {
  const { canManage } = useSession();
  const [tab, setTab] = useState<'incidents' | 'rules'>('incidents');
  const servers = useApi<ServerRow[]>('servers');
  const list = servers.data ?? [];

  return <>
    <div className="section-heading"><h1>Alertes</h1>{tab === 'incidents' && <LiveNote seconds={REFRESH / 1000} />}</div>
    <div className="tabs" role="tablist" aria-label="Alertes">
      <button role="tab" type="button" aria-selected={tab === 'incidents'} onClick={() => setTab('incidents')}>Incidents</button>
      <button role="tab" type="button" aria-selected={tab === 'rules'} onClick={() => setTab('rules')}>Seuils</button>
    </div>
    <ErrorBox message={servers.error} retry={servers.reload} />
    {tab === 'incidents' ? <Incidents servers={list} canManage={canManage} /> : <Thresholds servers={list} canManage={canManage} />}
  </>;
}
