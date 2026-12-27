import type { ChannelDto, ListResponse, Orientation, ScreenDto } from '@lookatme/shared';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../../../lib/api.js';
import { formatRelative } from '../../../lib/format.js';
import { t } from '../../../lib/i18n.js';

export function lastSeenLabel(s: Pick<ScreenDto, 'online' | 'lastSeenAt'>): string {
  if (s.online) return t('format.now');
  return s.lastSeenAt ? formatRelative(s.lastSeenAt) : t('screens.neverConnected');
}

/** Full address of a screen's player. */
export const playerUrl = (publicKey: string) => `${location.origin}/play/${publicKey}`;

export function useChannelOptions() {
  return useQuery({
    queryKey: ['channels', 'options'],
    queryFn: () => apiFetch<ListResponse<ChannelDto>>('/api/channels?pageSize=100&sort=name'),
    staleTime: 60_000,
  });
}

export interface ScreenFormValues {
  name: string;
  slug: string;
  location: string;
  width: number;
  height: number;
  orientation: Orientation;
  defaultChannelId: number | null;
}
