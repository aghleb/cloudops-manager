'use client';

import { createContext, useContext, useEffect, useState } from 'react';
import { api, ApiError, errorMessage } from './client';
import type { Profile } from './client';

export interface Session {
  profile: Profile;
  /** Admin et DevOps gèrent serveurs, applications, seuils et alertes ; le Viewer lit seulement. */
  canManage: boolean;
  admin: boolean;
  expire: () => void;
  setProfile: (profile: Profile) => void;
}

export const SessionContext = createContext<Session | null>(null);

export function useSession() {
  const session = useContext(SessionContext);
  if (!session) throw new Error('Session absente.');
  return session;
}

/**
 * Charge une ressource de l’API, la rafraîchit périodiquement (`every` en ms) et traite une session
 * expirée (401) en renvoyant l’utilisateur à l’écran de connexion. `path === null` suspend le chargement.
 * `data` garde la dernière valeur reçue tant que la nouvelle requête n’a pas abouti.
 */
export function useApi<T>(path: string | null, every = 0) {
  const { expire } = useSession();
  const [state, setState] = useState<{ path: string | null; data?: T; error: string }>({ path, error: '' });
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    if (path === null) return;
    let active = true;
    const load = async () => {
      try {
        const data = await api<T>(path);
        if (active) setState({ path, data, error: '' });
      } catch (failure) {
        if (!active) return;
        if (failure instanceof ApiError && failure.status === 401) expire();
        else setState((previous) => ({ path, data: previous.data, error: errorMessage(failure) }));
      }
    };
    void load();
    const timer = every ? setInterval(() => { if (!document.hidden) void load(); }, every) : undefined;
    return () => { active = false; if (timer) clearInterval(timer); };
  }, [path, every, revision, expire]);

  // Les données précédentes restent affichées pendant le rechargement d’un autre filtre (pas de clignotement).
  const error = path !== null && state.path === path ? state.error : '';
  const data = path === null ? undefined : state.data;
  return { data, error, loading: path !== null && data === undefined && !error, reload: () => setRevision((value) => value + 1) };
}

/** Exécute une action d’écriture (acquitter, résoudre…) et remonte l’erreur éventuelle. */
export function useAction() {
  const { expire } = useSession();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError('');
    try { await action(); return true; } catch (failure) {
      if (failure instanceof ApiError && failure.status === 401) expire(); else setError(errorMessage(failure));
      return false;
    } finally { setBusy(false); }
  }
  return { run, busy, error, clear: () => setError('') };
}
