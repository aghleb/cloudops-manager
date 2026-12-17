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
