import { zodResolver } from '@hookform/resolvers/zod';
import {
  LANGUAGE_NAMES,
  LANGUAGES,
  updateMeSchema,
  type MeDto,
  type SessionDto,
  type UpdateMeInput,
} from '@lookatme/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { LogOut, MonitorSmartphone } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { apiFetch } from '../../lib/api.js';
import { useCurrentUser, useTimezone } from '../../lib/auth.js';
import { describeUserAgent, formatDateTime, formatRelative } from '../../lib/format.js';
import { applyServerErrors, errorMessage } from '../../lib/forms.js';
import { setLanguage, t } from '../../lib/i18n.js';
import { ME_QUERY_KEY } from '../../lib/queryClient.js';
import { Button } from '../../ui/Button.js';
import { Card, CardBody, CardHeader } from '../../ui/Card.js';
import { useConfirm } from '../../ui/Confirm.js';
import { Alert, Badge, PageHeading } from '../../ui/Feedback.js';
import { Field, Input, Select } from '../../ui/Form.js';
import { Spinner } from '../../ui/Spinner.js';
import { useToast } from '../../ui/Toast.js';
import { ChangePasswordForm } from './ChangePasswordForm.js';

export function ProfilePage() {
  const toast = useToast();
  return (
    <>
      <PageHeading title={t('profile.title')} />
      <div className="grid gap-x-6 lg:grid-cols-2">
        <div>
          <PersonalDataCard />
        </div>
        <div>
          <Card>
            <CardHeader title={t('profile.changePassword')} />
            <CardBody>
              <ChangePasswordForm onDone={() => toast.success(t('profile.passwordChanged'))} />
            </CardBody>
          </Card>
        </div>
      </div>
      <SessionsCard />
    </>
  );
}

function PersonalDataCard() {
  const me = useCurrentUser();
  const qc = useQueryClient();
  const toast = useToast();
  const form = useForm<UpdateMeInput>({
    resolver: zodResolver(updateMeSchema),
    values: { name: me.name, email: me.email, language: me.language },
  });
  const mutation = useMutation({
    mutationFn: (body: UpdateMeInput) => apiFetch<MeDto>('/api/auth/me', { method: 'PATCH', body }),
    onSuccess: (updated) => {
      qc.setQueryData(ME_QUERY_KEY, updated);
      toast.success(t('profile.saved'));
      setLanguage(updated.language);
    },
    onError: (err) => {
      const msg = applyServerErrors(err, form.setError, ['name', 'email', 'language']);
      if (msg) form.setError('root', { message: msg });
    },
  });
  const { errors, isDirty } = form.formState;

  return (
    <Card>
      <CardHeader title={t('profile.personalData')} />
      <CardBody>
        <form onSubmit={form.handleSubmit((v) => mutation.mutate(v))} noValidate>
          {errors.root?.message && <Alert tone="danger">{errors.root.message}</Alert>}
          <Field label={t('fields.name')} required error={errors.name?.message}>
            {(a) => <Input autoComplete="name" {...a} {...form.register('name')} />}
          </Field>
          <Field label={t('fields.email')} required error={errors.email?.message}>
            {(a) => <Input type="email" autoComplete="email" {...a} {...form.register('email')} />}
          </Field>
          <Field
            label={t('profile.language')}
            error={errors.language?.message}
            hint={t('profile.languageHint')}
          >
            {(a) => (
              <Select {...a} {...form.register('language')}>
                {LANGUAGES.map((l) => (
                  <option key={l} value={l}>
                    {LANGUAGE_NAMES[l]}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <p className="mb-4 text-sm">
            {t('profile.role')} <Badge tone="secondary">{t(`roles.${me.role}`)}</Badge>
          </p>
          <Button type="submit" variant="info" loading={mutation.isPending} disabled={!isDirty}>
            {t('common.save')}
          </Button>
        </form>
      </CardBody>
    </Card>
  );
}

function SessionsCard() {
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const tz = useTimezone();
  const key = ['auth', 'sessions'];
  const sessions = useQuery({
    queryKey: key,
    queryFn: () => apiFetch<SessionDto[]>('/api/auth/me/sessions'),
  });
  const revoke = useMutation({
    mutationFn: (id: string) => apiFetch<void>(`/api/auth/me/sessions/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: key }),
    onError: (err) => toast.error(errorMessage(err)),
  });
  const revokeOthers = useMutation({
    mutationFn: () => apiFetch<void>('/api/auth/me/sessions/revoke-others', { method: 'POST' }),
    onSuccess: () => {
      toast.success(t('profile.sessionsClosed'));
      return qc.invalidateQueries({ queryKey: key });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });
  const others = sessions.data?.filter((s) => !s.current).length ?? 0;

  return (
    <Card>
      <CardHeader
        title={t('profile.activeSessions')}
        actions={
          others > 0 && (
            <Button
              size="sm"
              variant="danger"
              icon={LogOut}
              loading={revokeOthers.isPending}
              onClick={async () => {
                if (
                  await confirm({
                    title: t('profile.closeOthersTitle'),
                    message: t('profile.closeOthersMessage', { count: others }),
                    confirmLabel: t('profile.closeSessions'),
                    variant: 'danger',
                  })
                )
                  revokeOthers.mutate();
              }}
            >
              {t('profile.signOutOthers')}
            </Button>
          )
        }
      />
      {sessions.isPending ? (
        <CardBody className="flex justify-center">
          <Spinner />
        </CardBody>
      ) : (
        <ul className="divide-y divide-border">
          {sessions.data?.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center gap-4 px-5 py-3">
              <MonitorSmartphone className="size-6 text-gray-400" aria-hidden />
              <div className="min-w-0 flex-1">
                <div className="font-bold text-gray-800">
                  {describeUserAgent(s.userAgent)}{' '}
                  {s.current && <Badge tone="success">{t('profile.thisSession')}</Badge>}
                </div>
                <div className="text-sm">
                  {t('profile.sessionInfo', {
                    ip: s.ip ?? t('profile.unknownIp'),
                    lastUsed: formatRelative(s.lastUsedAt),
                    createdAt: formatDateTime(s.createdAt, tz),
                  })}
                </div>
              </div>
              {!s.current && (
                <Button
                  size="sm"
                  variant="light"
                  loading={revoke.isPending && revoke.variables === s.id}
                  onClick={() => revoke.mutate(s.id)}
                >
                  {t('auth.signOut')}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
