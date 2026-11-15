import { screenKeyFromPath } from './screenKey.js';

/**
 * Player provvisorio della milestone M0: verifica che il bundle separato
 * venga servito su /play/<chiave>. La riproduzione arriva in M3.
 */
export function Player() {
  const key = screenKeyFromPath(window.location.pathname);

  return (
    <div className="flex h-screen w-screen cursor-none items-center justify-center bg-black text-white/60">
      <div className="text-center">
        <p className="text-2xl font-light">LookAtMe-DS</p>
        <p className="mt-2 text-sm">{key ? `Schermo ${key}` : 'Schermo non configurato'}</p>
      </div>
    </div>
  );
}
