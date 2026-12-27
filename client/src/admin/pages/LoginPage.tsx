import { zodResolver } from '@hookform/resolvers/zod';
import { loginSchema, type LoginInput } from '@lookatme/shared';
import { useForm } from 'react-hook-form';
import { Navigate, useNavigate, useSearchParams } from 'react-router';
import { useLogin, useMe, useSetupStatus } from '../../lib/auth.js';
import { errorMessage } from '../../lib/forms.js';
import { Button } from '../../ui/Button.js';
import { Alert } from '../../ui/Feedback.js';
import { Checkbox, Field, Input } from '../../ui/Form.js';
import { FullPageSpinner } from '../../ui/Spinner.js';
import { AuthLayout } from '../layout/AuthLayout.js';
import { t } from '../../lib/i18n.js';

/** Only paths inside the dashboard (no redirects to other sites). */
function safeNext(next: string | null): string {
  return next && next.startsWith('/admin') ? next : '/admin';
}

export function LoginPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const setup = useSetupStatus();
  const me = useMe();
  const login = useLogin();
  const next = safeNext(params.get('next'));

  const form = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '', remember: false },
  });

  if (setup.isPending || me.isPending) return <FullPageSpinner />;
  if (setup.data?.needsSetup) return <Navigate to="/setup" replace />;
  if (me.data)
    return <Navigate to={me.data.mustChangePassword ? '/change-password' : next} replace />;

  const onSubmit = form.handleSubmit((values) =>
    login.mutate(values, {
      onSuccess: (user) =>
        void navigate(user.mustChangePassword ? '/change-password' : next, { replace: true }),
    }),
  );
  const { errors } = form.formState;

  return (
    <AuthLayout title={t('login.title')}>
      <form onSubmit={onSubmit} noValidate>
        {login.error && <Alert tone="danger">{errorMessage(login.error)}</Alert>}
        <Field error={errors.email?.message}>
          {(a) => (
            <Input
              pill
              type="email"
              autoComplete="username"
              placeholder={t('fields.email')}
              autoFocus
              {...a}
              {...form.register('email')}
            />
          )}
        </Field>
        <Field error={errors.password?.message}>
          {(a) => (
            <Input
              pill
              type="password"
              autoComplete="current-password"
              placeholder={t('fields.password')}
              {...a}
              {...form.register('password')}
            />
          )}
        </Field>
        <div className="mb-4 pl-4 text-sm">
          <Checkbox label={t('login.remember')} {...form.register('remember')} />
        </div>
        <Button type="submit" pill block loading={login.isPending} className="py-3 text-sm">
          {t('login.submit')}
        </Button>
      </form>
      <hr className="my-6 border-border" />
      <p className="text-center text-xs text-gray-500">{t('login.forgotPassword')}</p>
    </AuthLayout>
  );
}
