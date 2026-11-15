import { zodResolver } from '@hookform/resolvers/zod';
import { listTimeZones, setupSchema, type MeDto } from '@lookatme/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useForm } from 'react-hook-form';
import { Navigate, useNavigate } from 'react-router';
import { z } from 'zod';
import { apiFetch } from '../../lib/api.js';
import { useSetupStatus } from '../../lib/auth.js';
import { applyServerErrors } from '../../lib/forms.js';
import { ME_QUERY_KEY } from '../../lib/queryClient.js';
import { Button } from '../../ui/Button.js';
import { Alert } from '../../ui/Feedback.js';
import { Field, Input, Select } from '../../ui/Form.js';
import { FullPageSpinner } from '../../ui/Spinner.js';
import { AuthLayout } from '../layout/AuthLayout.js';

const formSchema = setupSchema
  .and(z.object({ confirm: z.string() }))
  .refine((v) => v.password === v.confirm, {
    message: 'Le password non coincidono',
    path: ['confirm'],
  });
type FormValues = z.input<typeof formSchema>;

function browserTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Rome';
  } catch {
    return 'Europe/Rome';
  }
}

export function SetupPage() {
  const setup = useSetupStatus();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const zones = useMemo(() => listTimeZones(), []);

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: { name: '', email: '', password: '', confirm: '', timezone: browserTimeZone() },
  });

  const mutation = useMutation({
    mutationFn: ({ confirm: _c, ...values }: FormValues) =>
      apiFetch<MeDto>('/api/setup', { method: 'POST', body: values }),
    onSuccess: (me) => {
      qc.setQueryData(['setup'], { needsSetup: false });
      qc.setQueryData(ME_QUERY_KEY, me);
      void navigate('/admin', { replace: true });
    },
  });

  if (setup.isPending) return <FullPageSpinner />;
  if (!setup.data?.needsSetup) return <Navigate to="/login" replace />;

  const { errors } = form.formState;
  const onSubmit = form.handleSubmit((values) =>
    mutation.mutate(values, {
      onError: (err) => {
        const msg = applyServerErrors(err, form.setError, [
          'name',
          'email',
          'password',
          'timezone',
        ]);
        if (msg) form.setError('root', { message: msg });
      },
    }),
  );

  return (
    <AuthLayout
      title="Configurazione iniziale"
      subtitle="Crea l'account amministratore per iniziare."
    >
      <form onSubmit={onSubmit} noValidate>
        {errors.root?.message && <Alert tone="danger">{errors.root.message}</Alert>}
        <Field label="Nome" required error={errors.name?.message}>
          {(a) => <Input autoComplete="name" autoFocus {...a} {...form.register('name')} />}
        </Field>
        <Field label="Email" required error={errors.email?.message}>
          {(a) => <Input type="email" autoComplete="username" {...a} {...form.register('email')} />}
        </Field>
        <div className="grid gap-x-4 sm:grid-cols-2">
          <Field
            label="Password"
            required
            error={errors.password?.message}
            hint="Almeno 10 caratteri"
          >
            {(a) => (
              <Input
                type="password"
                autoComplete="new-password"
                {...a}
                {...form.register('password')}
              />
            )}
          </Field>
          <Field label="Conferma password" required error={errors.confirm?.message}>
            {(a) => (
              <Input
                type="password"
                autoComplete="new-password"
                {...a}
                {...form.register('confirm')}
              />
            )}
          </Field>
        </div>
        <Field
          label="Fuso orario"
          required
          error={errors.timezone?.message}
          hint="Usato per la programmazione di tutti gli schermi. Si può cambiare nelle impostazioni."
        >
          {(a) => (
            <Select {...a} {...form.register('timezone')}>
              {zones.map((z) => (
                <option key={z} value={z}>
                  {z}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Button type="submit" block loading={mutation.isPending} className="mt-2">
          Crea amministratore
        </Button>
      </form>
    </AuthLayout>
  );
}
