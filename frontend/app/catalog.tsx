'use client';

import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { api, ApiError, environments, errorMessage, roles } from './client';
import type { Account, Profile, Project, Team } from './client';
import { EditorDialog } from './forms';
import type { Editor } from './forms';
import { useSession } from './hooks';

export type CatalogSection = 'projects' | 'teams' | 'accounts';
const titles: Record<CatalogSection, string> = { projects: 'Projets', teams: 'Équipes', accounts: 'Comptes' };
const dateFormat = new Intl.DateTimeFormat('fr', { dateStyle: 'medium' });
const emptyFilters = { search: '', teamId: '', environment: '' };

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

/** Projets, équipes et comptes (gestion réservée à l’Admin ; lecture des projets pour tous). */
export function Catalog({ section }: { section: CatalogSection }) {
  const { profile, admin, expire, setProfile } = useSession();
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
      if (failure instanceof ApiError && failure.status === 401) { expire(); return; }
      if (failure instanceof ApiError && failure.status === 403 && admin) {
        try {
          const updated = await api<Profile>('auth/me');
          if (active && updated.role !== profile.role) { setProfile(updated); return; }
        } catch { /* Afficher l’erreur de chargement d’origine. */ }
      }
      if (active) setError(errorMessage(failure));
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [admin, filters, profile.role, revision, expire, setProfile]);

  function filter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = new URLSearchParams();
    for (const [key, value] of new FormData(event.currentTarget)) {
      if (typeof value === 'string' && value.trim()) query.set(key, value.trim());
    }
    setFilters(query.toString());
  }

  function saved() {
    setNotice(editor?.kind === 'delete' ? 'Suppression effectuée.' : 'Modifications enregistrées.');
    setEditor(null);
    setRevision((current) => current + 1);
  }

  const newLabels: Record<CatalogSection, string> = { projects: 'Nouveau projet', teams: 'Nouvelle équipe', accounts: 'Nouveau compte' };
  const newEditors: Record<CatalogSection, Editor> = { projects: { kind: 'project' }, teams: { kind: 'team' }, accounts: { kind: 'account' } };

  return <>
    <div className="section-heading"><h1>{titles[section]}</h1>{admin && <button className="button primary" disabled={loading || Boolean(error)} type="button" onClick={() => { setNotice(''); setEditor(newEditors[section]); }}><span aria-hidden="true">+</span> {newLabels[section]}</button>}</div>
    {notice && <p className="notice" role="status">{notice}</p>}
    {error && <div className="error" role="alert">{error} <button className="text-button" onClick={() => setRevision((current) => current + 1)} type="button">Réessayer</button></div>}
    {section === 'projects' && <form className="filters" onSubmit={filter} onReset={() => { setFilterDraft(emptyFilters); setFilters(''); }}>
      <label>Recherche<input name="search" type="search" maxLength={100} placeholder="Nom ou description" value={filterDraft.search} onChange={(event) => setFilterDraft({ ...filterDraft, search: event.target.value })} /></label>
      <label>Équipe<select name="teamId" value={filterDraft.teamId} onChange={(event) => setFilterDraft({ ...filterDraft, teamId: event.target.value })}><option value="">Toutes</option>{teams.map(({ id, name }) => <option value={id} key={id}>{name}</option>)}</select></label>
      <label>Environnement<select name="environment" value={filterDraft.environment} onChange={(event) => setFilterDraft({ ...filterDraft, environment: event.target.value })}><option value="">Tous</option>{environments.map((type) => <option key={type}>{type}</option>)}</select></label>
      <button className="button secondary">Filtrer</button><button className="text-button reset" type="reset">Réinitialiser</button>
    </form>}
    {loading ? <p className="empty" role="status">Chargement…</p> : !error && <>
      {section === 'projects' && <>
        <p className="result-count">{projects.length} {projects.length === 1 ? 'projet' : 'projets'}</p>
        <ProjectCards projects={projects} admin={admin} edit={setEditor} />
      </>}
      {section === 'teams' && (teams.length ? <div className="table-wrap"><table>
        <thead><tr><th scope="col">Équipe</th><th scope="col">Membres</th><th scope="col">Actions</th></tr></thead>
        <tbody>{teams.map((team) => <tr key={team.id}>
          <td><strong>{team.name}</strong></td><td>{team.members?.length ? team.members.map(({ fullName }) => fullName).join(', ') : 'Aucun membre'}</td>
          <td><div className="row-actions"><button type="button" className="text-button" onClick={() => setEditor({ kind: 'team', team })}>Modifier<span className="sr-only"> {team.name}</span></button><button type="button" className="text-button remove" onClick={() => setEditor({ kind: 'delete', resource: 'teams', id: team.id, name: team.name })}>Supprimer<span className="sr-only"> {team.name}</span></button></div></td>
        </tr>)}</tbody>
      </table></div> : <div className="empty">Aucune équipe créée.</div>)}
      {section === 'accounts' && <div className="table-wrap"><table>
        <thead><tr><th scope="col">Nom</th><th scope="col">Adresse e-mail</th><th scope="col">Rôle</th><th scope="col">Actions</th></tr></thead>
        <tbody>{accounts.map((account) => <tr key={account.id}>
          <td><strong>{account.fullName}</strong></td><td>{account.email}</td><td><span className="tag role">{roles[account.role]}</span></td>
          <td>{account.protectedRole ? <span className="muted">Compte initial</span> : <button type="button" className="text-button" onClick={() => setEditor({ kind: 'account', account })}>Modifier le rôle<span className="sr-only"> de {account.fullName}</span></button>}</td>
        </tr>)}</tbody>
      </table></div>}
    </>}
    {admin && editor && <EditorDialog editor={editor} context={{ teams, accounts }} close={() => setEditor(null)} saved={saved} />}
  </>;
}
