import { zodResolver } from '@hookform/resolvers/zod';
import { changePasswordSchema } from '@lookatme/shared';
import { useMutation } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { apiFetch } from '../../lib/api.js';
import { applyServerErrors } from '../../lib/forms.js';
import { Button } from '../../ui/Button.js';
import { Alert } from '../../ui/Feedback.js';
import { Field, Input } from '../../ui/Form.js';

const formSchema = changePasswordSchema
  .and(z.object({ confirm: z.string() }))
  .refine((v) => v.newPassword === v.confirm, {
    message: 'Le password non coincidono',
    path: ['confirm'],
  });
type FormValues = z.input<typeof formSchema>;

/** Password change form, used in the profile and in the mandatory change. */
export function ChangePasswordForm({
  onDone,
  submitLabel = 'Cambia password',
  block,
}: {
  onDone: () => void;
  submitLabel?: string;
  block?: boolean;
}) {
  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: { currentPassword: '', newPassword: '', confirm: '' },
  });
  const mutation = useMutation({
    mutationFn: ({ confirm: _c, ...body }: FormValues) =>
      apiFetch<void>('/api/auth/me/password', { method: 'POST', body }),
  });
  const { errors } = form.formState;

  const onSubmit = form.handleSubmit((values) =>
    mutation.mutate(values, {
      onSuccess: () => {
        form.reset();
        onDone();
      },
      onError: (err) => {
        const msg = applyServerErrors(err, form.setError, ['currentPassword', 'newPassword']);
        if (msg) form.setError('root', { message: msg });
      },
    }),
  );

  return (
    <form onSubmit={onSubmit} noValidate>
      {errors.root?.message && <Alert tone="danger">{errors.root.message}</Alert>}
      <Field label="Password attuale" required error={errors.currentPassword?.message}>
        {(a) => (
          <Input
            type="password"
            autoComplete="current-password"
            {...a}
            {...form.register('currentPassword')}
          />
        )}
      </Field>
      <Field
        label="Nuova password"
        required
        error={errors.newPassword?.message}
        hint="Almeno 10 caratteri"
      >
        {(a) => (
          <Input
            type="password"
            autoComplete="new-password"
            {...a}
            {...form.register('newPassword')}
          />
        )}
      </Field>
      <Field label="Conferma nuova password" required error={errors.confirm?.message}>
        {(a) => (
          <Input type="password" autoComplete="new-password" {...a} {...form.register('confirm')} />
        )}
      </Field>
      <Button type="submit" block={block} loading={mutation.isPending}>
        {submitLabel}
      </Button>
    </form>
  );
}
