import {
  screenInputSchema,
  type Manifest,
  type ScreenCommand,
  type ScreenDetailDto,
} from '@lookatme/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  ExternalLink,
  Eye,
  KeyRound,
  RefreshCw,
  Save,
  SkipBack,
  SkipForward,
  Trash2,
} from 'lucide-react';
import { useState } from 'react';
import { Link, useBlocker, useNavigate, useParams } from 'react-router';
import { apiFetch } from '../../../lib/api.js';
import { useCan, useTimezone } from '../../../lib/auth.js';
import { describeUserAgent, formatDateTime } from '../../../lib/format.js';
import { errorMessage } from '../../../lib/forms.js';
import { ScaledStage } from '../../../render/ScaledStage.js';
import { ScreenView } from '../../../render/ScreenView.js';
import { Button, ButtonLink } from '../../../ui/Button.js';
import { Card, CardBody, CardHeader } from '../../../ui/Card.js';
import { useConfirm } from '../../../ui/Confirm.js';
import { Alert, PageHeading } from '../../../ui/Feedback.js';
import { Input } from '../../../ui/Form.js';
import { Modal } from '../../../ui/Modal.js';
import { Spinner } from '../../../ui/Spinner.js';
import { useToast } from '../../../ui/Toast.js';
import { CopyButton, QrCode, ScreenFields, StatusDot } from './screenUi.js';
import { lastSeenLabel, playerUrl, type ScreenFormValues } from './screenMeta.js';
import { t } from '../../../lib/i18n.js';

export function ScreenDetailPage() {
  const id = Number(useParams().id);
  const query = useQuery({
    queryKey: ['screens', 'detail', id],
    queryFn: () => apiFetch<ScreenDetailDto>(`/api/screens/${id}`),
  });
  if (query.isPending) {
    return (
      <div className="flex justify-center py-20">
        <Spinner />
      </div>
    );
  }
  if (query.error) return <Alert tone="danger">{errorMessage(query.error)}</Alert>;
  return <ScreenDetail key={query.data.id} screen={query.data} />;
}

const toValues = (s: ScreenDetailDto): ScreenFormValues => ({
  name: s.name,
  slug: s.slug,
  location: s.location,
  width: s.width,
  height: s.height,
  orientation: s.orientation,
  defaultChannelId: s.defaultChannel?.id ?? null,
});

function ScreenDetail({ screen }: { screen: ScreenDetailDto }) {
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const navigate = useNavigate();
  const tz = useTimezone();
  const canEdit = useCan('editor');
  const isAdmin = useCan('admin');
  const [values, setValues] = useState(() => toValues(screen));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [dirty, setDirty] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const blocker = useBlocker(dirty && !leaving);
  const url = playerUrl(screen.publicKey);
  const [openedAt] = useState(() => Date.now());

  const manifest = useQuery({
    queryKey: ['screens', 'manifest', screen.id],
    queryFn: () => apiFetch<Manifest>(`/api/screens/${screen.id}/manifest`),
  });

  const save = useMutation({
    mutationFn: () => {
      const parsed = screenInputSchema.safeParse(values);
      if (!parsed.success) {
        setErrors(
          Object.fromEntries(parsed.error.issues.map((i) => [i.path.join('.'), i.message])),
        );
        throw new Error(t('channelEditor.checkFields'));
      }
      setErrors({});
      return apiFetch<ScreenDetailDto>(`/api/screens/${screen.id}`, {
        method: 'PUT',
        body: parsed.data,
      });
    },
    onSuccess: (saved) => {
      setDirty(false);
      setValues(toValues(saved));
      toast.success(t('screens.saved'));
      qc.setQueryData(['screens', 'detail', screen.id], saved);
      void qc.invalidateQueries({ queryKey: ['screens'] });
    },
    onError: (err) => {
      const details = (err as { details?: Record<string, string[]> }).details;
      if (details)
        setErrors(Object.fromEntries(Object.entries(details).map(([k, v]) => [k, String(v[0])])));
      toast.error(err instanceof Error ? err.message : errorMessage(err));
    },
  });
  const command = useMutation({
    mutationFn: (command: ScreenCommand) =>
      apiFetch<{ delivered: number }>(`/api/screens/${screen.id}/commands`, {
        method: 'POST',
        body: { command },
      }),
    onSuccess: (res) =>
      res.delivered ? toast.success(t('screens.commandSent')) : toast.info(t('screens.isOffline')),
    onError: (err) => toast.error(errorMessage(err)),
  });
  const regenerate = useMutation({
    mutationFn: () =>
      apiFetch<ScreenDetailDto>(`/api/screens/${screen.id}/regenerate-key`, { method: 'POST' }),
    onSuccess: (s) => {
      toast.success(t('screens.addressRegenerated'));
      qc.setQueryData(['screens', 'detail', screen.id], s);
      void qc.invalidateQueries({ queryKey: ['screens'] });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });
  const remove = useMutation({
    mutationFn: () => apiFetch<void>(`/api/screens/${screen.id}`, { method: 'DELETE' }),
    onSuccess: () => {
      setLeaving(true);
      toast.success(t('screens.deleted'));
      void qc.invalidateQueries({ queryKey: ['screens'] });
      void navigate('/admin/screens', { replace: true });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  return (
    <>
      <PageHeading
        title={screen.name}
        actions={
          <>
            <ButtonLink to="/admin/screens" variant="light" icon={ArrowLeft}>
              {t('nav.screens')}
            </ButtonLink>
            {canEdit && (
              <>
                <Button
                  variant="danger"
                  icon={Trash2}
                  loading={remove.isPending}
                  onClick={async () => {
                    if (
                      await confirm({
                        title: t('screens.deleteTitle'),
                        message: t('screens.deleteMessage', { name: screen.name }),
                        confirmLabel: t('common.delete'),
                        variant: 'danger',
                      })
                    )
                      remove.mutate();
                  }}
                >
                  {t('common.delete')}
                </Button>
                <Button
                  variant="info"
                  icon={Save}
                  split
                  disabled={!dirty}
                  loading={save.isPending}
                  onClick={() => save.mutate()}
                >
                  {t('common.save')}
                </Button>
              </>
            )}
          </>
        }
      />

      <div className="grid gap-x-6 xl:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <div className="min-w-0">
          <Card>
            <CardHeader title={t('screens.onAir')} actions={<StatusDot online={screen.online} />} />
            <CardBody>
              <ScaledStage
                width={screen.width}
                height={screen.height}
                className="aspect-video w-full rounded-default"
              >
                {manifest.data ? (
                  <ScreenView manifest={manifest.data} preview />
                ) : (
                  <div className="flex h-full items-center justify-center">
                    <Spinner />
                  </div>
                )}
              </ScaledStage>
              <p className="mt-2 text-xs text-gray-500">
                {t('screens.previewNote')}
                {screen.online && screen.currentSlideName && (
                  <>
                    {' '}
                    Ora sul dispositivo:{' '}
                    <strong className="text-gray-800">{screen.currentSlideName}</strong>.
                  </>
                )}
              </p>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title={t('nav.settings')} />
            <CardBody>
              <fieldset disabled={!canEdit}>
                <ScreenFields
                  values={values}
                  errors={errors}
                  onChange={(p) => {
                    setValues((v) => ({ ...v, ...p }));
                    setDirty(true);
                  }}
                />
              </fieldset>
            </CardBody>
          </Card>
        </div>

        <div className="min-w-0">
          <Card>
            <CardHeader
              title={t('nav.schedules')}
              actions={
                <Link
                  to={`/admin/schedules?screenId=${screen.id}`}
                  className="text-sm text-primary hover:underline"
                >
                  {t('screens.openCalendar')}
                </Link>
              }
            />
            <CardBody className="text-sm">
              {screen.scheduled.channel ? (
                <p>
                  {t('screens.onAirNow')}{' '}
                  <Link
                    to={`/admin/channels/${screen.scheduled.channel.id}`}
                    className="font-bold text-primary hover:underline"
                  >
                    {screen.scheduled.channel.name}
                  </Link>{' '}
                  {screen.scheduled.schedule
                    ? t('screens.byRule', {
                        name: screen.scheduled.schedule.name || t('screens.unnamed'),
                      })
                    : t('screens.byDefault')}
                </p>
              ) : (
                <p>{t('screens.nothingOnAir')}</p>
              )}
              {screen.scheduleCount > 0 && screen.scheduled.until - openedAt < 7 * 86_400_000 && (
                <p className="mt-1 text-gray-500">
                  {t('screens.nextChange', { at: formatDateTime(screen.scheduled.until, tz) })}
                </p>
              )}
              <p className="mt-1 text-gray-500">
                {screen.scheduleCount === 0
                  ? t('screens.noRules')
                  : t('screens.rulesCount', { count: screen.scheduleCount })}
              </p>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title={t('screens.playerUrl')} />
            <CardBody>
              <p className="mb-3 text-sm">{t('screens.playerUrlHint')}</p>
              <div className="mb-3 flex gap-2">
                <Input
                  readOnly
                  value={url}
                  onFocus={(e) => e.target.select()}
                  className="font-mono text-xs"
                  aria-label={t('screens.playerUrl')}
                />
                <CopyButton text={url} />
              </div>
              <div className="flex flex-wrap items-start gap-4">
                <QrCode value={url} />
                <div className="flex flex-col gap-2">
                  <a href={url} target="_blank" rel="noreferrer">
                    <Button size="sm" variant="light" icon={ExternalLink} tabIndex={-1}>
                      {t('screens.openPlayer')}
                    </Button>
                  </a>
                  {isAdmin && (
                    <Button
                      size="sm"
                      variant="warning"
                      icon={KeyRound}
                      loading={regenerate.isPending}
                      onClick={async () => {
                        if (
                          await confirm({
                            title: t('screens.newAddressTitle'),
                            message: t('screens.newAddressMessage'),
                            confirmLabel: t('counters.generate'),
                            variant: 'warning',
                          })
                        )
                          regenerate.mutate();
                      }}
                    >
                      {t('screens.newAddress')}
                    </Button>
                  )}
                </div>
              </div>
            </CardBody>
          </Card>

          {canEdit && (
            <Card>
              <CardHeader title={t('screens.commands')} />
              <CardBody>
                {!screen.online && <Alert tone="info">{t('screens.offlineCommandsNote')}</Alert>}
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="light"
                    icon={Eye}
                    disabled={!screen.online}
                    onClick={() => command.mutate('identify')}
                  >
                    {t('screens.identify')}
                  </Button>
                  <Button
                    size="sm"
                    variant="light"
                    icon={RefreshCw}
                    disabled={!screen.online}
                    onClick={() => command.mutate('reload')}
                  >
                    {t('screens.reload')}
                  </Button>
                  <Button
                    size="sm"
                    variant="light"
                    icon={SkipBack}
                    disabled={!screen.online}
                    onClick={() => command.mutate('prev')}
                  >
                    {t('screens.previous')}
                  </Button>
                  <Button
                    size="sm"
                    variant="light"
                    icon={SkipForward}
                    disabled={!screen.online}
                    onClick={() => command.mutate('next')}
                  >
                    {t('screens.next')}
                  </Button>
                </div>
              </CardBody>
            </Card>
          )}

          <Card>
            <CardHeader title={t('screens.diagnostics')} />
            <CardBody>
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
                <dt className="text-gray-500">{t('dashboard.lastContact')}</dt>
                <dd>
                  {lastSeenLabel(screen)}
                  {!screen.online &&
                    screen.lastSeenAt &&
                    ` (${formatDateTime(screen.lastSeenAt, tz)})`}
                </dd>
                <dt className="text-gray-500">{t('screens.defaultChannel')}</dt>
                <dd>
                  {screen.defaultChannel ? (
                    <Link
                      to={`/admin/channels/${screen.defaultChannel.id}`}
                      className="text-primary hover:underline"
                    >
                      {screen.defaultChannel.name}
                    </Link>
                  ) : (
                    t('common.none')
                  )}
                </dd>
                <dt className="text-gray-500">{t('screens.device')}</dt>
                <dd>{screen.playerInfo ? describeUserAgent(screen.playerInfo.userAgent) : '—'}</dd>
                <dt className="text-gray-500">{t('screens.window')}</dt>
                <dd>
                  {screen.playerInfo
                    ? `${screen.playerInfo.viewport.w} × ${screen.playerInfo.viewport.h} px`
                    : '—'}
                </dd>
                <dt className="text-gray-500">{t('screens.playerVersion')}</dt>
                <dd>{screen.playerInfo?.playerVersion ?? '—'}</dd>
              </dl>
              {screen.recentErrors.length > 0 && (
                <>
                  <h6 className="mt-4 mb-2 font-bold text-gray-800">{t('screens.lastErrors')}</h6>
                  <ul className="max-h-48 overflow-y-auto rounded-default border border-border text-xs">
                    {screen.recentErrors.map((e, i) => (
                      <li key={i} className="border-b border-border px-3 py-1.5 last:border-0">
                        <span className="text-gray-500">{formatDateTime(e.at, tz)}</span> —{' '}
                        {e.message}
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </CardBody>
          </Card>
        </div>
      </div>

      <Modal
        open={blocker.state === 'blocked'}
        onClose={() => blocker.reset?.()}
        title={t('channelEditor.unsavedTitle')}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => blocker.reset?.()}>
              {t('channelEditor.stay')}
            </Button>
            <Button variant="danger" onClick={() => blocker.proceed?.()}>
              {t('channelEditor.leaveWithoutSaving')}
            </Button>
          </>
        }
      >
        {t('screens.unsavedMessage')}
      </Modal>
    </>
  );
}
