import {
  formatBytes,
  type ListResponse,
  type ScreenDto,
  type StatsDto,
  type UpcomingChangeDto,
} from '@lookatme/shared';
import { useQuery } from '@tanstack/react-query';
import { Images, Layers, Monitor, Tv } from 'lucide-react';
import { Link } from 'react-router';
import { apiFetch } from '../../lib/api.js';
import { useTimezone } from '../../lib/auth.js';
import { formatDateTime, formatNumber } from '../../lib/format.js';
import { Card, CardHeader, StatCard } from '../../ui/Card.js';
import { EmptyState, PageHeading } from '../../ui/Feedback.js';
import { Spinner } from '../../ui/Spinner.js';
import { Table, TD, TH, THead, TR } from '../../ui/Table.js';
import { ProgressBar } from '../../ui/Upload.js';
import { lastSeenLabel, useChannelOptions } from './screens/screenMeta.js';
import { StatusDot } from './screens/screenUi.js';

/** Dashboard: statistiche e stato degli schermi, aggiornati in tempo reale via WebSocket. */
export function DashboardPage() {
  const stats = useQuery({ queryKey: ['stats'], queryFn: () => apiFetch<StatsDto>('/api/stats') });
  const screens = useQuery({
    queryKey: ['screens', 'dashboard'],
    queryFn: () =>
      apiFetch<ListResponse<ScreenDto>>('/api/screens?sort=status&order=asc&pageSize=10'),
  });
  const channels = useChannelOptions();
  const channelName = (id: number | null) => channels.data?.items.find((c) => c.id === id)?.name;
  const s = stats.data;

  return (
    <>
      <PageHeading title="Dashboard" />
      <div className="mb-6 grid gap-6 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Schermi online"
          value={s ? `${s.screens.online} / ${s.screens.total}` : '—'}
          icon={Monitor}
          color={
            s && s.screens.total > 0 && s.screens.online < s.screens.total ? 'warning' : 'success'
          }
        />
        <StatCard
          label="Canali"
          value={s ? formatNumber(s.channels) : '—'}
          icon={Tv}
          color="primary"
        />
        <StatCard
          label="Slide"
          value={s ? formatNumber(s.slides) : '—'}
          icon={Layers}
          color="info"
        />
        <StatCard
          label="Spazio media"
          value={s ? formatBytes(s.media.bytes) : '—'}
          icon={Images}
          color="warning"
        >
          {s && (
            <div className="mt-1 text-xs text-gray-500">{formatNumber(s.media.count)} file</div>
          )}
        </StatCard>
      </div>

      <Card>
        <CardHeader
          title="Stato degli schermi"
          actions={
            <Link to="/admin/screens" className="text-sm text-primary hover:underline">
              Tutti gli schermi
            </Link>
          }
        />
        {screens.isPending ? (
          <div className="flex justify-center py-10">
            <Spinner />
          </div>
        ) : !screens.data?.items.length ? (
          <EmptyState icon={Monitor} title="Nessuno schermo">
            <Link to="/admin/screens" className="text-primary hover:underline">
              Aggiungi il primo schermo
            </Link>{' '}
            e apri il suo indirizzo sul dispositivo.
          </EmptyState>
        ) : (
          <Table>
            <THead>
              <TH>Schermo</TH>
              <TH>Stato</TH>
              <TH>Canale in onda</TH>
              <TH>Ultimo contatto</TH>
            </THead>
            <tbody>
              {screens.data.items.map((sc) => (
                <TR key={sc.id}>
                  <TD>
                    <Link
                      to={`/admin/screens/${sc.id}`}
                      className="font-bold text-gray-800 hover:text-primary hover:underline"
                    >
                      {sc.name}
                    </Link>
                    {sc.location && <div className="text-sm text-gray-500">{sc.location}</div>}
                  </TD>
                  <TD>
                    <StatusDot online={sc.online} />
                  </TD>
                  <TD>
                    {(sc.online && channelName(sc.currentChannelId)) ||
                      sc.defaultChannel?.name ||
                      '—'}
                  </TD>
                  <TD className="text-sm">{lastSeenLabel(sc)}</TD>
                </TR>
              ))}
            </tbody>
          </Table>
        )}
        {s && s.screens.total > 0 && (
          <div className="border-t border-border px-5 py-3">
            <ProgressBar
              value={s.screens.online / s.screens.total}
              tone={s.screens.online === s.screens.total ? 'success' : 'warning'}
              label="Schermi online"
            />
          </div>
        )}
      </Card>

      <UpcomingChanges />
    </>
  );
}

function UpcomingChanges() {
  const tz = useTimezone();
  const upcoming = useQuery({
    queryKey: ['schedules', 'upcoming'],
    queryFn: () => apiFetch<UpcomingChangeDto[]>('/api/schedules/upcoming?hours=24'),
    refetchInterval: 5 * 60_000,
  });
  return (
    <Card>
      <CardHeader
        title="Prossimi cambi di programmazione (24 ore)"
        actions={
          <Link to="/admin/schedules" className="text-sm text-primary hover:underline">
            Programmazione
          </Link>
        }
      />
      {upcoming.isPending ? (
        <div className="flex justify-center py-8">
          <Spinner />
        </div>
      ) : !upcoming.data?.length ? (
        <p className="px-5 py-4 text-sm text-gray-500">
          Nessun cambio di canale previsto nelle prossime 24 ore.
        </p>
      ) : (
        <Table>
          <THead>
            <TH>Quando</TH>
            <TH>Schermo</TH>
            <TH>Passa a</TH>
          </THead>
          <tbody>
            {upcoming.data.map((u, i) => (
              <TR key={i}>
                <TD className="whitespace-nowrap">{formatDateTime(u.at, tz)}</TD>
                <TD>
                  <Link
                    to={`/admin/screens/${u.screen.id}`}
                    className="text-gray-800 hover:text-primary hover:underline"
                  >
                    {u.screen.name}
                  </Link>
                </TD>
                <TD>
                  {u.channel ? (
                    u.channel.name
                  ) : (
                    <span className="text-gray-400">Nessun canale</span>
                  )}
                  <span className="ml-2 text-xs text-gray-500">
                    {u.scheduleName ? `(${u.scheduleName})` : u.channel ? '(predefinito)' : ''}
                  </span>
                </TD>
              </TR>
            ))}
          </tbody>
        </Table>
      )}
    </Card>
  );
}
