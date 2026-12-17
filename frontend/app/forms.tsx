'use client';

import { useEffect, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { api, environments, errorMessage, roles } from './client';
import type { Account, Project, Team } from './client';

export type Editor =
  | { kind: 'project'; project?: Project }
  | { kind: 'team'; team?: Team }
  | { kind: 'account'; account?: Account }
  | { kind: 'delete'; resource: 'projects' | 'teams'; id: string; name: string };

type EditorProps = { editor: Editor; teams: Team[]; accounts: Account[]; close: () => void; saved: () => void };

function Checkboxes({ label, name, options, selected = [] }: {
  label: string; name: string; options: { value: string; label: string }[]; selected?: string[];
}) {
  return <fieldset>
    <legend>{label}</legend>
    {options.length ? <div className="checklist">{options.map((option) =>
      <label className="check" key={option.value}>
        <input type="checkbox" name={name} value={option.value} defaultChecked={selected.includes(option.value)} />
        <span>{option.label}</span>
      </label>,
    )}</div> : <p className="muted">{name === 'teams' ? 'Créez une équipe pour pouvoir l’affecter.' : 'Aucun compte disponible.'}</p>}
  </fieldset>;
}

export function EditorDialog({ editor, teams, accounts, close, saved }: EditorProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  let title: string;
  let fields: ReactNode;
  switch (editor.kind) {
    case 'project': {
      const { project } = editor;
      title = project ? 'Modifier le projet' : 'Nouveau projet';
      fields = <>
        <label>Nom du projet<input name="name" required maxLength={100} defaultValue={project?.name} placeholder="Site e-commerce" /></label>
        <label>Description<textarea name="description" rows={3} maxLength={2000} defaultValue={project?.description} /></label>
        <Checkboxes label="Équipes affectées" name="teams" options={teams.map(({ id, name }) => ({ value: id, label: name }))} selected={project?.teams.map(({ id }) => id)} />
        <Checkboxes label="Environnements (au moins un)" name="environments" options={environments.map((type) => ({ value: type, label: type }))} selected={project ? project.environments.map(({ type }) => type) : ['dev']} />
      </>;
      break;
    }
    case 'team': {
      const { team } = editor;
      title = team ? 'Modifier l’équipe' : 'Nouvelle équipe';
      fields = <>
        <label>Nom de l’équipe<input name="name" required maxLength={80} defaultValue={team?.name} placeholder="Équipe Web" /></label>
        <Checkboxes label="Membres" name="members" options={accounts.map((account) => ({ value: account.id, label: `${account.fullName} · ${account.email}` }))} selected={team?.members?.map(({ id }) => id)} />
      </>;
      break;
    }
    case 'account': {
      const { account } = editor;
      title = account ? 'Modifier le rôle' : 'Nouveau compte';
      fields = <>
        {account ? <p className="muted">{account.fullName} · {account.email}</p> : <>
          <label>Nom complet<input name="fullName" required maxLength={80} autoComplete="off" /></label>
          <label>Adresse e-mail<input name="email" type="email" required maxLength={254} autoComplete="off" /></label>
          <label>Mot de passe<input name="password" type="password" required minLength={12} maxLength={128} autoComplete="new-password" /><small>12 caractères minimum</small></label>
        </>}
        <label>Rôle<select name="role" defaultValue={account?.role ?? 'VIEWER'}>{Object.entries(roles).map(([role, label]) => <option key={role} value={role}>{label}</option>)}</select></label>
      </>;
      break;
    }
    case 'delete':
      title = editor.resource === 'projects' ? 'Supprimer le projet' : 'Supprimer l’équipe';
      fields = <p className="muted">Supprimer <strong>{editor.name}</strong> et ses affectations ?</p>;
      break;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      switch (editor.kind) {
        case 'project': {
          const selected = form.getAll('environments');
          if (!selected.length) throw new Error('Sélectionnez au moins un environnement.');
          await api(editor.project ? `projects/${editor.project.id}` : 'projects', editor.project ? 'PUT' : 'POST', {
            name: form.get('name'), description: form.get('description'), teamIds: form.getAll('teams'), environments: selected,
          });
          break;
        }
        case 'team':
          await api(editor.team ? `teams/${editor.team.id}` : 'teams', editor.team ? 'PUT' : 'POST', {
            name: form.get('name'), memberIds: form.getAll('members'),
          });
          break;
        case 'account':
          if (editor.account) await api(`users/${editor.account.id}/role`, 'PATCH', { role: form.get('role') });
          else await api('users', 'POST', Object.fromEntries(form));
          break;
        case 'delete':
          await api(`${editor.resource}/${editor.id}`, 'DELETE');
          break;
      }
      saved();
    } catch (failure) {
      setError(errorMessage(failure));
      setBusy(false);
    }
  }

  return <dialog ref={dialog} aria-labelledby="dialog-title" onCancel={(event) => { event.preventDefault(); if (!busy) close(); }}>
    <form className="editor" onSubmit={submit}>
      <h2 id="dialog-title">{title}</h2>
      {fields}
      {error && <p role="alert" className="error">{error}</p>}
      <div className="dialog-actions">
        <button className="button secondary" type="button" disabled={busy} onClick={close}>Annuler</button>
        <button className={`button ${editor.kind === 'delete' ? 'danger' : 'primary'}`} disabled={busy}>
          {busy ? 'En cours…' : editor.kind === 'delete' ? 'Supprimer' : 'Enregistrer'}
        </button>
      </div>
    </form>
  </dialog>;
}
