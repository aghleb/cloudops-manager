'use client';

import { useEffect, useState } from 'react';
import { appStatuses, environments, query, serverStatuses } from './client';
import type { AppRow, Project, ServerRow } from './client';
import { EditorDialog } from './forms';
import type { Editor } from './forms';
import { useApi, useSession } from './hooks';
import { ErrorBox, StatusTag } from './ui';

export interface Navigate { (section: 'monitoring' | 'applications' | 'alerts', params?: { serverId?: string }): void }

function useDebounced(value: string, delay = 300) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => { const timer = setTimeout(() => setDebounced(value), delay); return () => clearTimeout(timer); }, [value, delay]);
  return debounced;
}

export function Servers({ go }: { go: Navigate }) {
  const { canManage } = useSession();
  const [search, setSearch] = useState('');
  const [provider, setProvider] = useState('');
  const [status, setStatus] = useState('');
  const [projectId, setProjectId] = useState('');
  const q = useDebounced(search);
  const providerQuery = useDebounced(provider);
  const servers = useApi<ServerRow[]>(`servers${query({ q, provider: providerQuery, status, projectId })}`);
  const projects = useApi<Project[]>('projects');
  const [editor, setEditor] = useState<Editor | null>(null);
  const [notice, setNotice] = useState('');
  const [known, setKnown] = useState<string[]>([]);

  useEffect(() => {
    if (!servers.data) return;
    setKnown((current) => [...new Set([...current, ...servers.data!.map(({ provider: name }) => name)])].sort((a, b) => a.localeCompare(b)));
  }, [servers.data]);

  const list = servers.data ?? [];
  const filtered = Boolean(search || provider || status || projectId);

  return <>
    <div className="section-heading"><h1>Serveurs</h1>{canManage && <button className="button primary" type="button" disabled={!projects.data} onClick={() => { setNotice(''); setEditor({ kind: 'server' }); }}><span aria-hidden="true">+</span> Nouveau serveur</button>}</div>
    {notice && <p className="notice" role="status">{notice}</p>}
    <form className="filters auto" onSubmit={(event) => event.preventDefault()} onReset={() => { setSearch(''); setProvider(''); setStatus(''); setProjectId(''); }}>
      <label>Recherche<input type="search" maxLength={100} placeholder="Nom ou adresse IP" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
      <label>Fournisseur<input list="provider-filter" maxLength={60} placeholder="Tous" value={provider} onChange={(event) => setProvider(event.target.value)} /><datalist id="provider-filter">{known.map((name) => <option key={name} value={name} />)}</datalist></label>
      <label>Statut<select value={status} onChange={(event) => setStatus(event.target.value)}><option value="">Tous</option>{Object.entries(serverStatuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label>Projet<select value={projectId} onChange={(event) => setProjectId(event.target.value)}><option value="">Tous</option>{projects.data?.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}</select></label>
      <button className="text-button reset" type="reset" disabled={!filtered}>Réinitialiser</button>
    </form>
    <ErrorBox message={servers.error} retry={servers.reload} />
    {servers.loading ? <p className="empty" role="status">Chargement…</p> : !servers.error && <>
      <p className="result-count">{list.length} {list.length === 1 ? 'serveur' : 'serveurs'}</p>
      {list.length ? <div className="table-wrap"><table>
        <thead><tr><th scope="col">Serveur</th><th scope="col">Fournisseur</th><th scope="col">Ressources</th><th scope="col">Adresse IP</th><th scope="col">Statut</th><th scope="col">Projet</th><th scope="col">Apps</th><th scope="col">Actions</th></tr></thead>
        <tbody>{list.map((server) => <tr key={server.id}>
          <td><strong>{server.name}</strong></td>
          <td>{server.provider}<br /><small>{server.region}</small></td>
          <td className="nowrap">{server.cpu} vCPU · {server.ram} Go RAM<br /><small>{server.storage.toLocaleString('fr-FR')} Go de stockage</small></td>
          <td><code>{server.ip}</code></td>
          <td><StatusTag kind={server.status} /></td>
          <td>{server.project?.name ?? <span className="muted">—</span>}</td>
          <td><button type="button" className="text-button" onClick={() => go('applications', { serverId: server.id })}>{server.applicationCount ?? 0}<span className="sr-only"> applications de {server.name}</span></button></td>
          <td><div className="row-actions wrap">
            <button type="button" className="text-button" onClick={() => go('monitoring', { serverId: server.id })}>Monitoring<span className="sr-only"> de {server.name}</span></button>
            {canManage && <>
              <button type="button" className="text-button" onClick={() => { setNotice(''); setEditor({ kind: 'server', server }); }}>Modifier<span className="sr-only"> {server.name}</span></button>
              <button type="button" className="text-button remove" onClick={() => { setNotice(''); setEditor({ kind: 'delete', resource: 'servers', id: server.id, name: server.name }); }}>Supprimer<span className="sr-only"> {server.name}</span></button>
            </>}
          </div></td>
        </tr>)}</tbody>
      </table></div> : <div className="empty">{filtered ? 'Aucun serveur ne correspond aux filtres.' : 'Aucun serveur enregistré.'}</div>}
    </>}
    {canManage && editor && <EditorDialog editor={editor} context={{ projects: projects.data }} close={() => setEditor(null)}
      saved={(message) => { setNotice(message ?? (editor.kind === 'delete' ? 'Suppression effectuée.' : 'Modifications enregistrées.')); setEditor(null); servers.reload(); }} />}
  </>;
}

export function Applications({ initialServerId = '' }: { initialServerId?: string }) {
  const { canManage } = useSession();
  const [search, setSearch] = useState('');
  const [serverId, setServerId] = useState(initialServerId);
  const [status, setStatus] = useState('');
  const [environment, setEnvironment] = useState('');
  const q = useDebounced(search);
  const apps = useApi<AppRow[]>(`applications${query({ q, serverId, status, environment })}`);
  const servers = useApi<ServerRow[]>('servers');
  const projects = useApi<Project[]>('projects');
  const [editor, setEditor] = useState<Editor | null>(null);
  const [notice, setNotice] = useState('');

  const list = apps.data ?? [];
  const filtered = Boolean(search || serverId || status || environment);
  const serverOptions = (servers.data ?? []).map(({ id, name, projectId }) => ({ id, name, projectId }));

  return <>
    <div className="section-heading"><h1>Applications</h1>{canManage && <button className="button primary" type="button" disabled={!servers.data || !projects.data || !servers.data.length} onClick={() => { setNotice(''); setEditor({ kind: 'application', serverId: serverId || undefined }); }}><span aria-hidden="true">+</span> Nouvelle application</button>}</div>
    {notice && <p className="notice" role="status">{notice}</p>}
    <form className="filters auto" onSubmit={(event) => event.preventDefault()} onReset={() => { setSearch(''); setServerId(''); setStatus(''); setEnvironment(''); }}>
      <label>Recherche<input type="search" maxLength={100} placeholder="Nom de l’application" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
      <label>Serveur<select value={serverId} onChange={(event) => setServerId(event.target.value)}><option value="">Tous</option>{serverOptions.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}</select></label>
      <label>Statut<select value={status} onChange={(event) => setStatus(event.target.value)}><option value="">Tous</option>{Object.entries(appStatuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label>Environnement<select value={environment} onChange={(event) => setEnvironment(event.target.value)}><option value="">Tous</option>{environments.map((type) => <option key={type}>{type}</option>)}</select></label>
      <button className="text-button reset" type="reset" disabled={!filtered}>Réinitialiser</button>
    </form>
    <ErrorBox message={apps.error} retry={apps.reload} />
    {apps.loading ? <p className="empty" role="status">Chargement…</p> : !apps.error && <>
      <p className="result-count">{list.length} {list.length === 1 ? 'application' : 'applications'}</p>
      {list.length ? <div className="table-wrap"><table>
        <thead><tr><th scope="col">Application</th><th scope="col">Version</th><th scope="col">Serveur</th><th scope="col">Environnement</th><th scope="col">Statut</th>{canManage && <th scope="col">Actions</th>}</tr></thead>
        <tbody>{list.map((app) => <tr key={app.id}>
          <td><strong>{app.name}</strong></td>
          <td><code>{app.version}</code></td>
          <td>{app.server?.name}</td>
          <td>{app.environment ? <span className={`tag ${app.environment.type}`}>{app.environment.type}</span> : <span className="muted">—</span>}</td>
          <td><StatusTag kind={app.status} /></td>
          {canManage && <td><div className="row-actions">
            <button type="button" className="text-button" onClick={() => { setNotice(''); setEditor({ kind: 'application', application: app }); }}>Modifier<span className="sr-only"> {app.name}</span></button>
            <button type="button" className="text-button remove" onClick={() => { setNotice(''); setEditor({ kind: 'delete', resource: 'applications', id: app.id, name: app.name }); }}>Supprimer<span className="sr-only"> {app.name}</span></button>
          </div></td>}
        </tr>)}</tbody>
      </table></div> : <div className="empty">{filtered ? 'Aucune application ne correspond aux filtres.' : 'Aucune application déclarée.'}</div>}
    </>}
    {canManage && editor && <EditorDialog editor={editor} context={{ servers: serverOptions, projects: projects.data }} close={() => setEditor(null)}
      saved={(message) => { setNotice(message ?? (editor.kind === 'delete' ? 'Suppression effectuée.' : 'Modifications enregistrées.')); setEditor(null); apps.reload(); }} />}
  </>;
}
