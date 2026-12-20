'use client';

import { useEffect, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import {
  api, appStatuses, environments, errorMessage, metricLabels, providerSuggestions, roles, serverStatuses, severities,
} from './client';
import type { Account, AlertRule, AppRow, Profile, Project, Ref, ServerRow, Team } from './client';

export type DeleteResource = 'projects' | 'teams' | 'servers' | 'applications' | 'alert-rules';

export type Editor =
  | { kind: 'project'; project?: Project }
  | { kind: 'team'; team?: Team }
  | { kind: 'account'; account?: Account }
  | { kind: 'server'; server?: ServerRow }
  | { kind: 'application'; application?: AppRow; serverId?: string }
  | { kind: 'rule'; rule?: AlertRule; serverId?: string }
  | { kind: 'metric'; server: Ref }
  | { kind: 'profile' }
  | { kind: 'delete'; resource: DeleteResource; id: string; name: string };

export interface EditorContext {
  teams?: Team[];
  accounts?: Account[];
  projects?: Project[];
  servers?: { id: string; name: string; projectId: string | null }[];
  profile?: Profile;
  setProfile?: (profile: Profile) => void;
}

type EditorProps = { editor: Editor; context: EditorContext; close: () => void; saved: (notice?: string) => void };

const deleteTitles: Record<DeleteResource, [string, string]> = {
  projects: ['Supprimer le projet', 'et ses environnements ?'],
  teams: ['Supprimer l’équipe', 'et ses affectations ?'],
  servers: ['Supprimer le serveur', 'avec ses applications, mesures, seuils et alertes ?'],
  applications: ['Supprimer l’application', '?'],
  'alert-rules': ['Supprimer le seuil', '? Les alertes déjà créées restent dans l’historique.'],
};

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

function ApplicationFields({ editor, context }: { editor: Extract<Editor, { kind: 'application' }>; context: EditorContext }) {
  const { application } = editor;
  const servers = context.servers ?? [];
  const [serverId, setServerId] = useState(application?.serverId ?? editor.serverId ?? servers[0]?.id ?? '');
  const server = servers.find(({ id }) => id === serverId);
  const project = context.projects?.find(({ id }) => id === server?.projectId);

  return <>
    <label>Serveur
      <select name="serverId" required value={serverId} disabled={Boolean(application)} onChange={(event) => setServerId(event.target.value)}>
        {!servers.length && <option value="">Aucun serveur</option>}
        {servers.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
      </select>
    </label>
    <div className="form-grid">
      <label>Nom<input name="name" required maxLength={100} defaultValue={application?.name} placeholder="nginx" /></label>
      <label>Version<input name="version" required maxLength={30} defaultValue={application?.version} placeholder="1.27.2" /></label>
    </div>
    <div className="form-grid">
      <label>Statut<select name="status" defaultValue={application?.status ?? 'running'}>{Object.entries(appStatuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label>Environnement
        <select name="environmentId" key={serverId} defaultValue={application?.serverId === serverId ? application.environmentId ?? '' : ''} disabled={!project}>
          <option value="">Aucun</option>
          {project?.environments.map(({ id, type }) => <option key={id} value={id}>{type}</option>)}
        </select>
        {!project && <small>Rattachez d’abord le serveur à un projet.</small>}
      </label>
    </div>
  </>;
}

export function EditorDialog({ editor, context, close, saved }: EditorProps) {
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
        <Checkboxes label="Équipes affectées" name="teams" options={(context.teams ?? []).map(({ id, name }) => ({ value: id, label: name }))} selected={project?.teams.map(({ id }) => id)} />
        <Checkboxes label="Environnements (au moins un)" name="environments" options={environments.map((type) => ({ value: type, label: type }))} selected={project ? project.environments.map(({ type }) => type) : ['dev']} />
      </>;
      break;
    }
    case 'team': {
      const { team } = editor;
      title = team ? 'Modifier l’équipe' : 'Nouvelle équipe';
      fields = <>
        <label>Nom de l’équipe<input name="name" required maxLength={80} defaultValue={team?.name} placeholder="Équipe Web" /></label>
        <Checkboxes label="Membres" name="members" options={(context.accounts ?? []).map((account) => ({ value: account.id, label: `${account.fullName} · ${account.email}` }))} selected={team?.members?.map(({ id }) => id)} />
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
    case 'server': {
      const { server } = editor;
      title = server ? 'Modifier le serveur' : 'Nouveau serveur';
      fields = <>
        <div className="form-grid">
          <label>Nom<input name="name" required maxLength={100} defaultValue={server?.name} placeholder="web-prod-01" /></label>
          <label>Adresse IP<input name="ip" required maxLength={45} defaultValue={server?.ip} placeholder="203.0.113.10" /></label>
        </div>
        <div className="form-grid">
          <label>Fournisseur<input name="provider" required maxLength={60} list="providers" defaultValue={server?.provider} placeholder="OVH" /><datalist id="providers">{providerSuggestions.map((name) => <option key={name} value={name} />)}</datalist></label>
          <label>Région<input name="region" required maxLength={60} defaultValue={server?.region} placeholder="Gravelines" /></label>
        </div>
        <div className="form-grid three">
          <label>CPU (vCPU)<input name="cpu" type="number" required min={1} max={1024} step={1} defaultValue={server?.cpu ?? 2} /></label>
          <label>RAM (Go)<input name="ram" type="number" required min={1} max={65536} step={1} defaultValue={server?.ram ?? 4} /></label>
          <label>Stockage (Go)<input name="storage" type="number" required min={1} max={1000000} step={1} defaultValue={server?.storage ?? 50} /></label>
        </div>
        <div className="form-grid">
          <label>Statut<select name="status" defaultValue={server?.status ?? 'running'}>{Object.entries(serverStatuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          <label>Projet<select name="projectId" defaultValue={server?.projectId ?? ''}><option value="">Aucun projet</option>{(context.projects ?? []).map(({ id, name }) => <option key={id} value={id}>{name}</option>)}</select></label>
        </div>
      </>;
      break;
    }
    case 'application':
      title = editor.application ? 'Modifier l’application' : 'Nouvelle application';
      fields = <ApplicationFields editor={editor} context={context} />;
      break;
    case 'rule': {
      const { rule } = editor;
      const servers = context.servers ?? [];
      title = rule ? 'Modifier le seuil' : 'Nouveau seuil d’alerte';
      fields = <>
        <label>Serveur
          <select name="serverId" required defaultValue={rule?.serverId ?? editor.serverId ?? servers[0]?.id ?? ''} disabled={Boolean(rule)}>
            {rule ? <option value={rule.serverId}>{rule.server?.name}</option> : servers.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
        <div className="form-grid">
          <label>Mesure<select name="metricType" defaultValue={rule?.metricType ?? 'cpu'}>{Object.entries(metricLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          <label>Seuil (%)<input name="threshold" type="number" required min={1} max={100} step={0.01} defaultValue={rule?.threshold ?? 90} /><small>L’alerte se déclenche au-dessus du seuil.</small></label>
        </div>
        <label>Gravité<select name="severity" defaultValue={rule?.severity ?? 'HIGH'}>{Object.entries(severities).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <label className="check inline"><input type="checkbox" name="enabled" defaultChecked={rule?.enabled ?? true} /><span>Seuil actif</span></label>
      </>;
      break;
    }
    case 'metric':
      title = `Mesure manuelle · ${editor.server.name}`;
      fields = <>
        <p className="muted">Enregistre une mesure immédiate. Utile en démonstration pour franchir un seuil et déclencher une alerte.</p>
        <div className="form-grid">
          <label>CPU (%)<input name="cpuUsage" type="number" required min={0} max={100} step={0.1} defaultValue={95} /></label>
          <label>RAM (%)<input name="ramUsage" type="number" required min={0} max={100} step={0.1} defaultValue={50} /></label>
        </div>
        <label className="check inline"><input type="checkbox" name="isUp" defaultChecked /><span>Serveur joignable</span></label>
      </>;
      break;
    case 'profile':
      title = 'Mon profil';
      fields = <>
        <p className="muted">{context.profile?.email} · {context.profile ? roles[context.profile.role] : ''}</p>
        <label>Nom complet<input name="fullName" required maxLength={80} defaultValue={context.profile?.fullName} /></label>
        <fieldset className="password-set">
          <legend>Changer le mot de passe (facultatif)</legend>
          <label>Mot de passe actuel<input name="currentPassword" type="password" maxLength={128} autoComplete="current-password" /></label>
          <label>Nouveau mot de passe<input name="newPassword" type="password" minLength={12} maxLength={128} autoComplete="new-password" /><small>12 caractères minimum</small></label>
        </fieldset>
      </>;
      break;
    case 'delete': {
      const [heading, suffix] = deleteTitles[editor.resource];
      title = heading;
      fields = <p className="muted">Supprimer <strong>{editor.name}</strong> {suffix}</p>;
      break;
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      let notice: string | undefined;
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
        case 'server': {
          const payload = {
            name: form.get('name'), provider: form.get('provider'), region: form.get('region'),
            cpu: Number(form.get('cpu')), ram: Number(form.get('ram')), storage: Number(form.get('storage')),
            ip: form.get('ip'), status: form.get('status'), projectId: form.get('projectId') || null,
          };
          await api(editor.server ? `servers/${editor.server.id}` : 'servers', editor.server ? 'PUT' : 'POST', payload);
          break;
        }
        case 'application': {
          const serverId = editor.application?.serverId ?? String(form.get('serverId') ?? '');
          if (!serverId) throw new Error('Choisissez un serveur.');
          const payload = {
            name: form.get('name'), version: form.get('version'), status: form.get('status'),
            environmentId: form.get('environmentId') || null,
          };
          await api(editor.application ? `applications/${editor.application.id}` : `servers/${serverId}/applications`, editor.application ? 'PUT' : 'POST', payload);
          break;
        }
        case 'rule': {
          const rule = { metricType: form.get('metricType'), threshold: Number(form.get('threshold')), severity: form.get('severity'), enabled: form.has('enabled') };
          if (editor.rule) await api(`alert-rules/${editor.rule.id}`, 'PUT', rule);
          else await api('alert-rules', 'POST', { serverId: form.get('serverId'), ...rule });
          break;
        }
        case 'metric': {
          const result = await api<{ alertsCreated: number }>(`servers/${editor.server.id}/metrics`, 'POST', {
            cpuUsage: Number(form.get('cpuUsage')), ramUsage: Number(form.get('ramUsage')), isUp: form.has('isUp'),
          });
          notice = result.alertsCreated ? `Mesure enregistrée : ${result.alertsCreated} alerte(s) déclenchée(s).` : 'Mesure enregistrée. Aucune nouvelle alerte (seuil non dépassé ou alerte déjà active).';
          break;
        }
        case 'profile': {
          const currentPassword = String(form.get('currentPassword') ?? '');
          const newPassword = String(form.get('newPassword') ?? '');
          if (newPassword && !currentPassword) throw new Error('Saisissez le mot de passe actuel pour en définir un nouveau.');
          const updated = await api<Profile>('auth/me', 'PATCH', {
            fullName: form.get('fullName'), ...(newPassword ? { currentPassword, newPassword } : {}),
          });
          context.setProfile?.(updated);
          notice = 'Profil mis à jour.';
          break;
        }
        case 'delete':
          await api(`${editor.resource}/${editor.id}`, 'DELETE');
          break;
      }
      saved(notice);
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
          {busy ? 'En cours…' : editor.kind === 'delete' ? 'Supprimer' : editor.kind === 'metric' ? 'Enregistrer la mesure' : 'Enregistrer'}
        </button>
      </div>
    </form>
  </dialog>;
}
