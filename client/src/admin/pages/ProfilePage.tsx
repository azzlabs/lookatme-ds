import { zodResolver } from '@hookform/resolvers/zod';
import {
  ROLE_LABELS,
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
import { ME_QUERY_KEY } from '../../lib/queryClient.js';
import { Button } from '../../ui/Button.js';
import { Card, CardBody, CardHeader } from '../../ui/Card.js';
import { useConfirm } from '../../ui/Confirm.js';
import { Alert, Badge, PageHeading } from '../../ui/Feedback.js';
import { Field, Input } from '../../ui/Form.js';
import { Spinner } from '../../ui/Spinner.js';
import { useToast } from '../../ui/Toast.js';
import { ChangePasswordForm } from './ChangePasswordForm.js';

export function ProfilePage() {
  const toast = useToast();
  return (
    <>
      <PageHeading title="Profilo" />
      <div className="grid gap-x-6 lg:grid-cols-2">
        <div>
          <PersonalDataCard />
        </div>
        <div>
          <Card>
            <CardHeader title="Cambia password" />
            <CardBody>
              <ChangePasswordForm
                onDone={() =>
                  toast.success('Password cambiata. Le altre sessioni sono state chiuse.')
                }
              />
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
    values: { name: me.name, email: me.email },
  });
  const mutation = useMutation({
    mutationFn: (body: UpdateMeInput) => apiFetch<MeDto>('/api/auth/me', { method: 'PATCH', body }),
    onSuccess: (updated) => {
      qc.setQueryData(ME_QUERY_KEY, updated);
      toast.success('Dati aggiornati');
    },
    onError: (err) => {
      const msg = applyServerErrors(err, form.setError, ['name', 'email']);
      if (msg) form.setError('root', { message: msg });
    },
  });
  const { errors, isDirty } = form.formState;

  return (
    <Card>
      <CardHeader title="Dati personali" />
      <CardBody>
        <form onSubmit={form.handleSubmit((v) => mutation.mutate(v))} noValidate>
          {errors.root?.message && <Alert tone="danger">{errors.root.message}</Alert>}
          <Field label="Nome" required error={errors.name?.message}>
            {(a) => <Input autoComplete="name" {...a} {...form.register('name')} />}
          </Field>
          <Field label="Email" required error={errors.email?.message}>
            {(a) => <Input type="email" autoComplete="email" {...a} {...form.register('email')} />}
          </Field>
          <p className="mb-4 text-sm">
            Ruolo: <Badge tone="secondary">{ROLE_LABELS[me.role]}</Badge>
          </p>
          <Button type="submit" variant="info" loading={mutation.isPending} disabled={!isDirty}>
            Salva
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
      toast.success('Sessioni chiuse');
      return qc.invalidateQueries({ queryKey: key });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });
  const others = sessions.data?.filter((s) => !s.current).length ?? 0;

  return (
    <Card>
      <CardHeader
        title="Sessioni attive"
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
                    title: 'Chiudere le altre sessioni?',
                    message: `Verrai disconnesso da ${others === 1 ? 'un altro dispositivo' : `altri ${others} dispositivi`}.`,
                    confirmLabel: 'Chiudi sessioni',
                    variant: 'danger',
                  })
                )
                  revokeOthers.mutate();
              }}
            >
              Esci da tutte le altre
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
                  {s.current && <Badge tone="success">Questa sessione</Badge>}
                </div>
                <div className="text-sm">
                  {s.ip ?? 'IP sconosciuto'} · ultimo uso {formatRelative(s.lastUsedAt)} · accesso
                  il {formatDateTime(s.createdAt, tz)}
                </div>
              </div>
              {!s.current && (
                <Button
                  size="sm"
                  variant="light"
                  loading={revoke.isPending && revoke.variables === s.id}
                  onClick={() => revoke.mutate(s.id)}
                >
                  Esci
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
