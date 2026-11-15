import { useQueryClient } from '@tanstack/react-query';
import { Navigate, useNavigate } from 'react-router';
import { useLogout, useMe } from '../../lib/auth.js';
import { ME_QUERY_KEY } from '../../lib/queryClient.js';
import { Button } from '../../ui/Button.js';
import { FullPageSpinner } from '../../ui/Spinner.js';
import { AuthLayout } from '../layout/AuthLayout.js';
import { ChangePasswordForm } from './ChangePasswordForm.js';

/** Cambio password obbligatorio (password temporanea impostata da un admin). */
export function ChangePasswordPage() {
  const me = useMe();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const logout = useLogout();

  if (me.isPending) return <FullPageSpinner />;
  if (!me.data) return <Navigate to="/login" replace />;
  if (!me.data.mustChangePassword) return <Navigate to="/admin" replace />;

  return (
    <AuthLayout
      title="Scegli una nuova password"
      subtitle="Stai usando una password temporanea: per continuare devi sceglierne una nuova."
    >
      <ChangePasswordForm
        block
        submitLabel="Salva e continua"
        onDone={() => {
          qc.setQueryData(ME_QUERY_KEY, { ...me.data!, mustChangePassword: false });
          void navigate('/admin', { replace: true });
        }}
      />
      <div className="mt-4 text-center">
        <Button
          variant="link"
          size="sm"
          onClick={() => logout.mutate(undefined, { onSettled: () => void navigate('/login') })}
        >
          Esci
        </Button>
      </div>
    </AuthLayout>
  );
}
