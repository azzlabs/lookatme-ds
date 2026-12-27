import {
  hasRole,
  type LoginInput,
  type MeDto,
  type Role,
  type SettingsDto,
  type SetupStatusDto,
} from '@lookatme/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router';
import { ApiClientError, apiFetch } from './api.js';
import { ME_QUERY_KEY } from './queryClient.js';
import { FullPageSpinner } from '../ui/Spinner.js';
import { setLanguage } from './i18n.js';

/** Current user; `null` if not authenticated. */
export function useMe() {
  return useQuery({
    queryKey: ME_QUERY_KEY,
    queryFn: async () => {
      try {
        const me = await apiFetch<MeDto>('/api/auth/me');
        setLanguage(me.language);
        return me;
      } catch (err) {
        if (err instanceof ApiClientError && err.status === 401) return null;
        throw err;
      }
    },
    staleTime: 5 * 60_000,
  });
}

/** Current user in protected pages (always present inside `RequireAuth`). */
export function useCurrentUser(): MeDto {
  const { data } = useMe();
  if (!data) throw new Error('useCurrentUser used outside RequireAuth');
  return data;
}

export function useCan(role: Role): boolean {
  const { data } = useMe();
  return !!data && hasRole(data.role, role);
}

export function useSetupStatus() {
  return useQuery({
    queryKey: ['setup'],
    queryFn: () => apiFetch<SetupStatusDto>('/api/setup'),
    staleTime: Infinity,
  });
}

export function useSettings() {
  const { data: me } = useMe();
  return useQuery({
    queryKey: ['settings'],
    queryFn: () => apiFetch<SettingsDto>('/api/settings'),
    enabled: !!me,
    staleTime: 5 * 60_000,
  });
}

/** Global time zone (default until the settings are loaded). */
export function useTimezone(): string {
  return useSettings().data?.timezone ?? 'Europe/Rome';
}

export function useLogin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: LoginInput) =>
      apiFetch<MeDto>('/api/auth/login', { method: 'POST', body: input }),
    onSuccess: (me) => {
      qc.clear();
      qc.setQueryData(ME_QUERY_KEY, me);
      setLanguage(me.language);
    },
  });
}

export function useLogout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => apiFetch<void>('/api/auth/logout', { method: 'POST' }),
    onSettled: () => {
      qc.clear();
      qc.setQueryData(ME_QUERY_KEY, null);
    },
  });
}

/**
 * Protects the dashboard pages:
 * initial setup → login → mandatory password change → role.
 */
export function RequireAuth({ children, role = 'viewer' }: { children: ReactNode; role?: Role }) {
  const location = useLocation();
  const setup = useSetupStatus();
  const me = useMe();

  if (setup.isPending || me.isPending) return <FullPageSpinner />;
  if (setup.data?.needsSetup) return <Navigate to="/setup" replace />;
  if (!me.data) {
    const next = location.pathname + location.search;
    return <Navigate to={`/login?next=${encodeURIComponent(next)}`} replace />;
  }
  if (me.data.mustChangePassword) return <Navigate to="/change-password" replace />;
  if (!hasRole(me.data.role, role)) return <Navigate to="/admin" replace />;
  return children;
}

/** Hides the content if the user doesn't have the required role. */
export function Can({ role, children }: { role: Role; children: ReactNode }) {
  return useCan(role) ? children : null;
}
