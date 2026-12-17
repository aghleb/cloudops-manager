'use client';

import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { api, ApiError, environments, errorMessage, roles } from './client';
import type { Account, Profile, Project, Team } from './client';
import { EditorDialog } from './forms';
import type { Editor } from './forms';

type Section = 'projects' | 'teams' | 'accounts';
const sections = { projects: 'Projets', teams: 'Équipes', accounts: 'Comptes' };
const dateFormat = new Intl.DateTimeFormat('fr', { dateStyle: 'medium' });
const emptyFilters = { search: '', teamId: '', environment: '' };

function Brand() {
  return <div className="brand"><span className="brand-mark" aria-hidden="true">◇</span><span>CloudOps <strong>Manager</strong></span></div>;
}

function Login({ connected }: { connected: (account: Profile) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      connected(await api<Profile>('auth/login', 'POST', Object.fromEntries(form)));
    } catch (failure) {
      setError(errorMessage(failure));
      setBusy(false);
    }
  }

  return <main className="login-screen">
    <div className="login-aside"><Brand /><div className="login-identity"><span className="identity-mark" aria-hidden="true">◇</span><p>Projets et<br />environnements</p></div></div>
    <div className="login-main">
      <form className="login-form" onSubmit={login}>
        <h1>Connexion</h1>
        <p className="muted">Utilisez le compte fourni par votre administrateur.</p>
        <label>Adresse e-mail<input name="email" type="email" required maxLength={254} autoComplete="username" placeholder="vous@exemple.fr" /></label>
        <label>Mot de passe<input name="password" type="password" required maxLength={128} autoComplete="current-password" /></label>
        {error && <p role="alert" className="error">{error}</p>}
        <button className="button primary" disabled={busy}>{busy ? 'Connexion…' : 'Se connecter'}</button>
      </form>
    </div>
  </main>;
}

function ProjectCards({ projects, admin, edit }: { projects: Project[]; admin: boolean; edit: (editor: Editor) => void }) {
  if (!projects.length) return <div className="empty">Aucun projet à afficher.</div>;
  return <div className="project-grid">{projects.map((project) => <article className="project-card" key={project.id}>
    <div className="project-heading"><span className="folder" aria-hidden="true" /><time dateTime={project.createdAt}>{dateFormat.format(new Date(project.createdAt))}</time></div>
    <h2>{project.name}</h2>
    {project.description && <p className="description">{project.description}</p>}
    <dl className="project-details">
      <div><dt>Équipes</dt><dd>{project.teams.length ? project.teams.map(({ name }) => name).join(', ') : 'Aucune équipe affectée'}</dd></div>
      <div><dt>Environnements</dt><dd className="tags">{project.environments.map(({ id, type }) => <span key={id} className={`tag ${type}`}>{type}</span>)}</dd></div>
    </dl>
    {admin && <div className="card-actions">
      <button className="text-button" type="button" onClick={() => edit({ kind: 'project', project })}>Modifier<span className="sr-only"> {project.name}</span></button>
      <button className="text-button remove" type="button" onClick={() => edit({ kind: 'delete', resource: 'projects', id: project.id, name: project.name })}>Supprimer<span className="sr-only"> {project.name}</span></button>
    </div>}
  </article>)}</div>;
}

function Workspace({ profile, setProfile }: { profile: Profile; setProfile: (value: Profile | null) => void }) {
  const admin = profile.role === 'ADMIN';
  const [section, setSection] = useState<Section>('projects');
  const [projects, setProjects] = useState<Project[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [filters, setFilters] = useState('');
  const [filterDraft, setFilterDraft] = useState(emptyFilters);
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true);
  const [editor, setEditor] = useState<Editor | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    Promise.all([
      api<Project[]>(`projects${filters ? `?${filters}` : ''}`),
      api<Team[]>(admin ? 'teams/with-members' : 'teams'),
      admin ? api<Account[]>('users') : Promise.resolve([]),
    ]).then(([newProjects, newTeams, newAccounts]) => {
      if (active) { setProjects(newProjects); setTeams(newTeams); setAccounts(newAccounts); }
    }).catch(async (failure: unknown) => {
      if (!active) return;
      if (failure instanceof ApiError && failure.status === 401) { setProfile(null); return; }
      if (failure instanceof ApiError && failure.status === 403 && admin) {
        try {
          const updated = await api<Profile>('auth/me');
          if (active && updated.role !== profile.role) { setSection('projects'); setProfile(updated); return; }
        } catch { /* Afficher l’erreur de chargement d’origine. */ }
      }
      if (active) setError(errorMessage(failure));
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [admin, filters, profile.role, revision, setProfile]);

  function filter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = new URLSearchParams();
    for (const [key, value] of new FormData(event.currentTarget)) {
      if (typeof value === 'string' && value.trim()) query.set(key, value.trim());
    }
    setFilters(query.toString());
  }

  async function logout() {
    try {
      await api('auth/logout', 'POST');
      setProfile(null);
    } catch (failure) { setError(errorMessage(failure)); }
  }

  function saved() {
    setNotice(editor?.kind === 'delete' ? 'Suppression effectuée.' : 'Modifications enregistrées.');
    setEditor(null);
    setRevision((current) => current + 1);
  }

  const visibleSection = admin ? section : 'projects';
  const initial = profile.fullName.trim().charAt(0).toUpperCase();
  const newLabels = { projects: 'Nouveau projet', teams: 'Nouvelle équipe', accounts: 'Nouveau compte' };
  const newEditors: Record<Section, Editor> = { projects: { kind: 'project' }, teams: { kind: 'team' }, accounts: { kind: 'account' } };

  return <div className="workspace">
    <aside className="sidebar">
      <Brand />
      <nav aria-label="Espace de travail">{(admin ? ['projects', 'teams', 'accounts'] as const : ['projects'] as const).map((key) =>
        <button key={key} type="button" aria-current={visibleSection === key ? 'page' : undefined} onClick={() => { setSection(key); setNotice(''); }}>
          <span aria-hidden="true" className={`nav-icon ${key}`} />{sections[key]}
        </button>,
      )}</nav>
      <div className="sidebar-footer"><span className="status-dot" />{admin ? 'Administration' : 'Accès en lecture'}</div>
    </aside>
    <div className="workspace-main">
      <header className="topbar">
        <span>Gestion CloudOps</span>
        <details className="profile-menu">
          <summary><span className="avatar" aria-hidden="true">{initial}</span><span className="profile-label"><strong>{profile.fullName}</strong><small>{roles[profile.role]}</small></span></summary>
          <div className="profile-popover"><p>{profile.email}</p><button type="button" className="text-button" onClick={() => void logout()}>Se déconnecter</button></div>
        </details>
      </header>
      <main className="content">
        <div className="section-heading"><h1>{sections[visibleSection]}</h1>{admin && <button className="button primary" disabled={loading || Boolean(error)} type="button" onClick={() => { setNotice(''); setEditor(newEditors[visibleSection]); }}><span aria-hidden="true">+</span> {newLabels[visibleSection]}</button>}</div>
        {notice && <p className="notice" role="status">{notice}</p>}
        {error && <div className="error" role="alert">{error} <button className="text-button" onClick={() => setRevision((current) => current + 1)} type="button">Réessayer</button></div>}
        {visibleSection === 'projects' && <form className="filters" onSubmit={filter} onReset={() => { setFilterDraft(emptyFilters); setFilters(''); }}>
          <label>Recherche<input name="search" type="search" maxLength={100} placeholder="Nom ou description" value={filterDraft.search} onChange={(event) => setFilterDraft({ ...filterDraft, search: event.target.value })} /></label>
          <label>Équipe<select name="teamId" value={filterDraft.teamId} onChange={(event) => setFilterDraft({ ...filterDraft, teamId: event.target.value })}><option value="">Toutes</option>{teams.map(({ id, name }) => <option value={id} key={id}>{name}</option>)}</select></label>
          <label>Environnement<select name="environment" value={filterDraft.environment} onChange={(event) => setFilterDraft({ ...filterDraft, environment: event.target.value })}><option value="">Tous</option>{environments.map((type) => <option key={type}>{type}</option>)}</select></label>
          <button className="button secondary">Filtrer</button><button className="text-button reset" type="reset">Réinitialiser</button>
        </form>}
        {loading ? <p className="empty" role="status">Chargement…</p> : !error && <>
          {visibleSection === 'projects' && <>
            <p className="result-count">{projects.length} {projects.length === 1 ? 'projet' : 'projets'}</p>
            <ProjectCards projects={projects} admin={admin} edit={setEditor} />
          </>}
          {visibleSection === 'teams' && (teams.length ? <div className="table-wrap"><table>
            <thead><tr><th scope="col">Équipe</th><th scope="col">Membres</th><th scope="col">Actions</th></tr></thead>
            <tbody>{teams.map((team) => <tr key={team.id}>
              <td><strong>{team.name}</strong></td><td>{team.members?.length ? team.members.map(({ fullName }) => fullName).join(', ') : 'Aucun membre'}</td>
              <td><div className="row-actions"><button type="button" className="text-button" onClick={() => setEditor({ kind: 'team', team })}>Modifier<span className="sr-only"> {team.name}</span></button><button type="button" className="text-button remove" onClick={() => setEditor({ kind: 'delete', resource: 'teams', id: team.id, name: team.name })}>Supprimer<span className="sr-only"> {team.name}</span></button></div></td>
            </tr>)}</tbody>
          </table></div> : <div className="empty">Aucune équipe créée.</div>)}
          {visibleSection === 'accounts' && <div className="table-wrap"><table>
            <thead><tr><th scope="col">Nom</th><th scope="col">Adresse e-mail</th><th scope="col">Rôle</th><th scope="col">Actions</th></tr></thead>
            <tbody>{accounts.map((account) => <tr key={account.id}>
              <td><strong>{account.fullName}</strong></td><td>{account.email}</td><td><span className="tag role">{roles[account.role]}</span></td>
              <td>{account.protectedRole ? <span className="muted">Compte initial</span> : <button type="button" className="text-button" onClick={() => setEditor({ kind: 'account', account })}>Modifier le rôle<span className="sr-only"> de {account.fullName}</span></button>}</td>
            </tr>)}</tbody>
          </table></div>}
        </>}
      </main>
    </div>
    {admin && editor && <EditorDialog editor={editor} teams={teams} accounts={accounts} close={() => setEditor(null)} saved={saved} />}
  </div>;
}

export default function Home() {
  const [profile, setProfile] = useState<Profile | null | undefined>();
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setError('');
    api<Profile>('auth/me').then((account) => { if (active) setProfile(account); }).catch((failure: unknown) => {
      if (!active) return;
      if (failure instanceof ApiError && failure.status === 401) setProfile(null);
      else setError(errorMessage(failure));
    });
    return () => { active = false; };
  }, [attempt]);

  if (profile === undefined) return <main className="startup"><Brand />{error ? <div className="error" role="alert">{error} <button className="text-button" type="button" onClick={() => setAttempt((current) => current + 1)}>Réessayer</button></div> : <p role="status">Chargement…</p>}</main>;
  if (!profile) return <Login connected={setProfile} />;
  return <Workspace profile={profile} setProfile={setProfile} />;
}
