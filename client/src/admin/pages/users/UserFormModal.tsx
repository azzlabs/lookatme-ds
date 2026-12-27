import { zodResolver } from '@hookform/resolvers/zod';
import {
  createUserSchema,
  ROLES,
  updateUserSchema,
  type CreateUserResponse,
  type UserDto,
} from '@lookatme/shared';
import { useMutation } from '@tanstack/react-query';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { apiFetch } from '../../../lib/api.js';
import { useCurrentUser } from '../../../lib/auth.js';
import { applyServerErrors } from '../../../lib/forms.js';
import { Button } from '../../../ui/Button.js';
import { Alert } from '../../../ui/Feedback.js';
import { Checkbox, Field, Input, Select } from '../../../ui/Form.js';
import { Modal } from '../../../ui/Modal.js';
import { t } from '../../../lib/i18n.js';

const ROLE_HINTS = {
  viewer: t('users.roleHints.viewer'),
  editor: t('users.roleHints.editor'),
  admin: t('users.roleHints.admin'),
};

const formSchema = z.object({
  name: createUserSchema.shape.name,
  email: createUserSchema.shape.email,
  role: z.enum(ROLES),
  isActive: z.boolean(),
  /** Creation only: empty = generated temporary password. */
  password: z.union([z.literal(''), createUserSchema.shape.password.unwrap()]),
  mustChangePassword: z.boolean(),
});
type FormValues = z.input<typeof formSchema>;

/** Creation or editing of a user. */
export function UserFormModal({
  user,
  open,
  onClose,
  onSaved,
}: {
  user: UserDto | null;
  open: boolean;
  onClose: () => void;
  onSaved: (result: { user: UserDto; temporaryPassword?: string }, created: boolean) => void;
}) {
  const me = useCurrentUser();
  const editing = !!user;
  const isSelf = user?.id === me.id;

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    values: {
      name: user?.name ?? '',
      email: user?.email ?? '',
      role: user?.role ?? 'editor',
      isActive: user?.isActive ?? true,
      password: '',
      mustChangePassword: true,
    },
  });

  const mutation = useMutation({
    mutationFn: async (v: FormValues) => {
      if (user) {
        const body = updateUserSchema.parse({
          name: v.name,
          email: v.email,
          role: v.role,
          isActive: v.isActive,
        });
        return {
          user: await apiFetch<UserDto>(`/api/users/${user.id}`, { method: 'PATCH', body }),
        };
      }
      return apiFetch<CreateUserResponse>('/api/users', {
        method: 'POST',
        body: {
          name: v.name,
          email: v.email,
          role: v.role,
          ...(v.password ? { password: v.password, mustChangePassword: v.mustChangePassword } : {}),
        },
      });
    },
    onSuccess: (result) => onSaved(result, !editing),
    onError: (err) => {
      const msg = applyServerErrors(err, form.setError, ['name', 'email', 'role', 'password']);
      if (msg) form.setError('root', { message: msg });
    },
  });

  const { errors } = form.formState;
  const role = useWatch({ control: form.control, name: 'role' });
  const password = useWatch({ control: form.control, name: 'password' });
  const close = () => {
    form.reset();
    mutation.reset();
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={close}
      title={editing ? t('users.editTitle', { name: user.name }) : t('users.new')}
      footer={
        <>
          <Button variant="secondary" onClick={close}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" form="user-form" variant="info" loading={mutation.isPending}>
            {editing ? t('common.save') : t('users.create')}
          </Button>
        </>
      }
    >
      <form id="user-form" onSubmit={form.handleSubmit((v) => mutation.mutate(v))} noValidate>
        {errors.root?.message && <Alert tone="danger">{errors.root.message}</Alert>}
        <Field label={t('fields.name')} required error={errors.name?.message}>
          {(a) => <Input autoFocus {...a} {...form.register('name')} />}
        </Field>
        <Field label={t('fields.email')} required error={errors.email?.message}>
          {(a) => <Input type="email" {...a} {...form.register('email')} />}
        </Field>
        <Field
          label={t('fields.role')}
          required
          error={errors.role?.message}
          hint={isSelf ? t('users.cantChangeOwnRole') : ROLE_HINTS[role]}
        >
          {(a) => (
            <Select disabled={isSelf} {...a} {...form.register('role')}>
              {[...ROLES].reverse().map((r) => (
                <option key={r} value={r}>
                  {t(`roles.${r}`)}
                </option>
              ))}
            </Select>
          )}
        </Field>

        {editing ? (
          !isSelf && <Checkbox label={t('users.accountActive')} {...form.register('isActive')} />
        ) : (
          <>
            <Field
              label={t('users.initialPassword')}
              error={errors.password?.message}
              hint={t('users.initialPasswordHint')}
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
            {password && (
              <Checkbox label={t('users.requireChange')} {...form.register('mustChangePassword')} />
            )}
          </>
        )}
      </form>
    </Modal>
  );
}
