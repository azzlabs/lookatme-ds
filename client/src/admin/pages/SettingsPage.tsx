import { zodResolver } from '@hookform/resolvers/zod';
import {
  LANGUAGE_NAMES,
  LANGUAGES,
  listTimeZones,
  settingsSchema,
  type SettingsDto,
  type SettingsInput,
} from '@lookatme/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useForm } from 'react-hook-form';
import { apiFetch } from '../../lib/api.js';
import { useSettings } from '../../lib/auth.js';
import { applyServerErrors } from '../../lib/forms.js';
import { t } from '../../lib/i18n.js';
import { Button } from '../../ui/Button.js';
import { Card, CardBody, CardHeader } from '../../ui/Card.js';
import { Alert, PageHeading } from '../../ui/Feedback.js';
import { Field, Input, Select } from '../../ui/Form.js';
import { Spinner } from '../../ui/Spinner.js';
import { useToast } from '../../ui/Toast.js';

export function SettingsPage() {
  const settings = useSettings();
  return (
    <>
      <PageHeading title={t('settings.title')} />
      <Card className="max-w-2xl">
        <CardHeader title={t('settings.general')} />
        <CardBody>
          {settings.data ? <SettingsForm initial={settings.data} /> : <Spinner />}
        </CardBody>
      </Card>
    </>
  );
}

function SettingsForm({ initial }: { initial: SettingsDto }) {
  const qc = useQueryClient();
  const toast = useToast();
  const zones = useMemo(() => listTimeZones(), []);
  const form = useForm<SettingsInput>({
    resolver: zodResolver(settingsSchema),
    defaultValues: initial,
  });
  const mutation = useMutation({
    mutationFn: (body: SettingsInput) =>
      apiFetch<SettingsDto>('/api/settings', { method: 'PUT', body }),
    onSuccess: (saved) => {
      qc.setQueryData(['settings'], saved);
      form.reset(saved);
      toast.success(t('settings.saved'));
    },
    onError: (err) => {
      const msg = applyServerErrors(err, form.setError, ['siteName', 'timezone', 'screenLanguage']);
      if (msg) form.setError('root', { message: msg });
    },
  });
  const { errors, isDirty } = form.formState;

  return (
    <form onSubmit={form.handleSubmit((v) => mutation.mutate(v))} noValidate>
      {errors.root?.message && <Alert tone="danger">{errors.root.message}</Alert>}
      <Field
        label={t('settings.siteName')}
        required
        error={errors.siteName?.message}
        hint={t('settings.siteNameHint')}
      >
        {(a) => <Input {...a} {...form.register('siteName')} />}
      </Field>
      <Field
        label={t('settings.timezone')}
        required
        error={errors.timezone?.message}
        hint={t('settings.timezoneHint')}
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
      <Field
        label={t('settings.screenLanguage')}
        required
        error={errors.screenLanguage?.message}
        hint={t('settings.screenLanguageHint')}
      >
        {(a) => (
          <Select {...a} {...form.register('screenLanguage')}>
            {LANGUAGES.map((l) => (
              <option key={l} value={l}>
                {LANGUAGE_NAMES[l]}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Button type="submit" variant="info" loading={mutation.isPending} disabled={!isDirty}>
        {t('common.save')}
      </Button>
    </form>
  );
}
