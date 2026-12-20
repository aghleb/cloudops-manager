'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { api, ApiError, errorMessage, roles } from './client';
import type { AlertPage, Profile } from './client';
import { Catalog } from './catalog';
import { EditorDialog } from './forms';
import { SessionContext, useApi, useSession } from './hooks';
import { Applications, Servers } from './infra';
import type { Navigate } from './infra';
import { Alerts, DashboardView, Monitoring } from './ops';

type Section = 'dashboard' | 'monitoring' | 'projects' | 'servers' | 'applications' | 'alerts' | 'teams' | 'accounts';

const navigation: { key: Section; label: string; admin?: boolean; icon: ReactNode }[] = [
  { key: 'dashboard', label: 'Tableau de bord', icon: <><rect x="2" y="2" width="5" height="5" rx="1" /><rect x="9" y="2" width="5" height="3" rx="1" /><rect x="9" y="7" width="5" height="7" rx="1" /><rect x="2" y="9" width="5" height="5" rx="1" /></> },
  { key: 'monitoring', label: 'Monitoring', icon: <polyline points="1.5,8.5 4.5,8.5 6.5,3 9.5,13 11.5,8.5 14.5,8.5" /> },
  { key: 'projects', label: 'Projets', icon: <path d="M2 4.5h4l1.5 1.5H14v6.5H2z" /> },
  { key: 'servers', label: 'Serveurs', icon: <><rect x="2" y="2.5" width="12" height="4.5" rx="1" /><rect x="2" y="9" width="12" height="4.5" rx="1" /><path d="M4.5 4.8h.01M4.5 11.3h.01" /></> },
  { key: 'applications', label: 'Applications', icon: <path d="M8 2l6 3v6l-6 3-6-3V5zM2 5l6 3 6-3M8 8v6" /> },
  { key: 'alerts', label: 'Alertes', icon: <path d="M4 11V7a4 4 0 0 1 8 0v4l1.5 1.5h-11zM6.5 14a1.6 1.6 0 0 0 3 0" /> },
  { key: 'teams', label: 'Équipes', admin: true, icon: <><circle cx="5.5" cy="5.5" r="2.2" /><circle cx="11" cy="6.5" r="1.8" /><path d="M1.5 13c0-2.2 1.8-3.8 4-3.8s4 1.6 4 3.8M10 9.5c2.2-.2 4.5 1 4.5 3.5" /></> },
  { key: 'accounts', label: 'Comptes', admin: true, icon: <><circle cx="8" cy="5.5" r="2.8" /><path d="M2.5 14c0-3 2.5-5 5.5-5s5.5 2 5.5 5" /></> },
];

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
    <div className="login-aside"><Brand /><div className="login-identity"><span className="identity-mark" aria-hidden="true">◇</span><p>Projets, serveurs<br />et supervision</p></div></div>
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

function Workspace() {
  const { profile, admin, canManage, expire, setProfile } = useSession();
  const [section, setSection] = useState<Section>('dashboard');
  const [serverId, setServerId] = useState('');
  const [visit, setVisit] = useState(0);
  const [profileDialog, setProfileDialog] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const active = useApi<AlertPage>('alerts?status=ACTIVE&limit=1', 15_000);

  const allowed = navigation.filter((item) => admin || !item.admin);
  const visible = allowed.some((item) => item.key === section) ? section : 'dashboard';

  const open = useCallback((key: Section, params?: { serverId?: string }) => {
    setSection(key);
    setServerId(params?.serverId ?? '');
    setVisit((count) => count + 1);
    setNotice('');
  }, []);
  const go: Navigate = open;

  async function logout() {
    try {
      await api('auth/logout', 'POST');
      expire();
    } catch (failure) { setError(errorMessage(failure)); }
  }

  const initial = profile.fullName.trim().charAt(0).toUpperCase();
  const view = `${visible}:${visit}`;

  return <div className="workspace">
    <aside className="sidebar">
      <Brand />
      <nav aria-label="Espace de travail">{allowed.map((item) =>
        <button key={item.key} type="button" aria-current={visible === item.key ? 'page' : undefined} onClick={() => open(item.key)}>
          <svg className="nav-icon" viewBox="0 0 16 16" aria-hidden="true">{item.icon}</svg>{item.label}
          {item.key === 'alerts' && Boolean(active.data?.total) && <span className="nav-badge" aria-label={`${active.data!.total} alertes actives`}>{active.data!.total}</span>}
        </button>,
      )}</nav>
      <div className="sidebar-footer"><span className="status-dot" />{admin ? 'Administration' : canManage ? 'Gestion de l’infrastructure' : 'Accès en lecture'}</div>
    </aside>
    <div className="workspace-main">
      <header className="topbar">
        <span>Gestion CloudOps</span>
        <details className="profile-menu">
          <summary><span className="avatar" aria-hidden="true">{initial}</span><span className="profile-label"><strong>{profile.fullName}</strong><small>{roles[profile.role]}</small></span></summary>
          <div className="profile-popover">
            <p>{profile.email}</p>
            <button type="button" className="text-button" onClick={(event) => { event.currentTarget.closest('details')?.removeAttribute('open'); setNotice(''); setProfileDialog(true); }}>Mon profil</button>
            <button type="button" className="text-button" onClick={() => void logout()}>Se déconnecter</button>
          </div>
        </details>
      </header>
      <main className="content">
        {notice && <p className="notice" role="status">{notice}</p>}
        {error && <p className="error" role="alert">{error}</p>}
        {visible === 'dashboard' && <DashboardView key={view} />}
        {visible === 'monitoring' && <Monitoring key={view} initialServerId={serverId} />}
        {visible === 'servers' && <Servers key={view} go={go} />}
        {visible === 'applications' && <Applications key={view} initialServerId={serverId} />}
        {visible === 'alerts' && <Alerts key={view} />}
        {(visible === 'projects' || visible === 'teams' || visible === 'accounts') && <Catalog key={view} section={visible} />}
      </main>
    </div>
    {profileDialog && <EditorDialog editor={{ kind: 'profile' }} context={{ profile, setProfile }} close={() => setProfileDialog(false)}
      saved={(message) => { setProfileDialog(false); setNotice(message ?? 'Profil mis à jour.'); }} />}
  </div>;
}

export default function Home() {
  const [profile, setProfile] = useState<Profile | null | undefined>();
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const expire = useCallback(() => setProfile(null), []);
  const update = useCallback((value: Profile) => setProfile(value), []);

  useEffect(() => {
    let alive = true;
    setError('');
    api<Profile>('auth/me').then((account) => { if (alive) setProfile(account); }).catch((failure: unknown) => {
      if (!alive) return;
      if (failure instanceof ApiError && failure.status === 401) setProfile(null);
      else setError(errorMessage(failure));
    });
    return () => { alive = false; };
  }, [attempt]);

  const session = useMemo(() => profile ? {
    profile, admin: profile.role === 'ADMIN', canManage: profile.role !== 'VIEWER', expire, setProfile: update,
  } : null, [profile, expire, update]);

  if (profile === undefined) return <main className="startup"><Brand />{error ? <div className="error" role="alert">{error} <button className="text-button" type="button" onClick={() => setAttempt((current) => current + 1)}>Réessayer</button></div> : <p role="status">Chargement…</p>}</main>;
  if (!session) return <Login connected={setProfile} />;
  return <SessionContext.Provider value={session}><Workspace /></SessionContext.Provider>;
}
