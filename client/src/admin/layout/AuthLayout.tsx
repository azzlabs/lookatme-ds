import { MonitorPlay } from 'lucide-react';
import type { ReactNode } from 'react';

/**
 * Pagine fuori dalla dashboard (login, configurazione iniziale, cambio password):
 * sfondo a gradiente e card centrata, come la pagina di login di SB Admin 2.
 */
export function AuthLayout({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="bg-gradient-primary flex min-h-screen items-center justify-center px-4 py-12">
      <div className="grid w-full max-w-4xl overflow-hidden rounded-default bg-white shadow-[0_1rem_3rem_rgba(0,0,0,0.175)] lg:grid-cols-2">
        <div
          className="relative hidden items-center justify-center overflow-hidden bg-gray-100 lg:flex"
          aria-hidden
        >
          <div className="absolute -top-16 -left-16 size-64 rounded-full bg-primary/10" />
          <div className="absolute -right-10 -bottom-20 size-72 rounded-full bg-info/10" />
          <div className="relative flex flex-col items-center gap-4 p-12 text-center">
            <div className="flex size-28 items-center justify-center rounded-3xl bg-gradient-primary shadow-card">
              <MonitorPlay className="size-14 -rotate-12 text-white" />
            </div>
            <p className="text-xl font-extrabold tracking-[.05rem] text-gray-800 uppercase">
              LookAtMe-DS
            </p>
            <p className="max-w-xs text-sm">
              Gestisci schermi, canali e contenuti del tuo digital signage.
            </p>
          </div>
        </div>
        <div className="px-6 py-12 sm:px-12">
          <div className="mb-6 text-center">
            <h1 className="mb-2 text-2xl text-gray-900">{title}</h1>
            {subtitle && <p className="text-sm">{subtitle}</p>}
          </div>
          {children}
        </div>
      </div>
    </div>
  );
}
