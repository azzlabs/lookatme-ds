import { zodResolver } from '@hookform/resolvers/zod';
import {
  LANGUAGE_NAMES,
  LANGUAGES,
  listTimeZones,
  setupSchema,
  type Language,
  type MeDto,
} from '@lookatme/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useForm } from 'react-hook-form';
import { Navigate, useNavigate } from 'react-router';
import { z } from 'zod';
import { apiFetch } from '../../lib/api.js';
import { useSetupStatus } from '../../lib/auth.js';
import { applyServerErrors } from '../../lib/forms.js';
import { getLanguage, setLanguage, t } from '../../lib/i18n.js';
import { ME_QUERY_KEY } from '../../lib/queryClient.js';
import { Button } from '../../ui/Button.js';
import { Alert } from '../../ui/Feedback.js';
import { Field, Input, Select } from '../../ui/Form.js';
import { FullPageSpinner } from '../../ui/Spinner.js';
import { AuthLayout } from '../layout/AuthLayout.js';

const formSchema = setupSchema
  .and(z.object({ confirm: z.string() }))
  .refine((v) => v.password === v.confirm, {
    message: 'validation.passwordsDontMatch',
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
    defaultValues: {
      name: '',
      email: '',
      password: '',
      confirm: '',
      timezone: browserTimeZone(),
      language: getLanguage(),
    },
  });

  const mutation = useMutation({
    mutationFn: ({ confirm: _c, ...values }: FormValues) =>
      apiFetch<MeDto>('/api/setup', { method: 'POST', body: values }),
    onSuccess: (me) => {
      qc.setQueryData(['setup'], { needsSetup: false });
      qc.setQueryData(ME_QUERY_KEY, me);
      void navigate('/admin', { replace: true });
      setLanguage(me.language);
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
          'language',
        ]);
        if (msg) form.setError('root', { message: msg });
      },
    }),
  );

  return (
    <AuthLayout title={t('setup.title')} subtitle={t('setup.subtitle')}>
      <form onSubmit={onSubmit} noValidate>
        {errors.root?.message && <Alert tone="danger">{errors.root.message}</Alert>}
        <Field label={t('setup.language')} hint={t('setup.languageHint')}>
          {(a) => (
            <Select
              {...a}
              {...form.register('language', {
                // The interface switches language right away (the page reloads).
                onChange: (e: { target: { value: string } }) =>
                  setLanguage(e.target.value as Language),
              })}
            >
              {LANGUAGES.map((l) => (
                <option key={l} value={l}>
                  {LANGUAGE_NAMES[l]}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label={t('fields.name')} required error={errors.name?.message}>
          {(a) => <Input autoComplete="name" autoFocus {...a} {...form.register('name')} />}
        </Field>
        <Field label={t('fields.email')} required error={errors.email?.message}>
          {(a) => <Input type="email" autoComplete="username" {...a} {...form.register('email')} />}
        </Field>
        <div className="grid gap-x-4 sm:grid-cols-2">
          <Field
            label={t('fields.password')}
            required
            error={errors.password?.message}
            hint={t('fields.passwordHint')}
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
          <Field label={t('fields.confirmPassword')} required error={errors.confirm?.message}>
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
          label={t('settings.timezone')}
          required
          error={errors.timezone?.message}
          hint={t('setup.timezoneHint')}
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
          {t('setup.submit')}
        </Button>
      </form>
    </AuthLayout>
  );
}
