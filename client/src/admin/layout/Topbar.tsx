import { History, LogOut, Menu, Settings, User } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { Can, useCurrentUser, useLogout } from '../../lib/auth.js';
import { initials } from '../../lib/format.js';
import { Button } from '../../ui/Button.js';
import { Dropdown, DropdownDivider, DropdownItem } from '../../ui/Dropdown.js';
import { Modal } from '../../ui/Modal.js';

export function Topbar({ onToggleSidebar }: { onToggleSidebar: () => void }) {
  const me = useCurrentUser();
  const navigate = useNavigate();
  const logout = useLogout();
  const [confirmLogout, setConfirmLogout] = useState(false);

  return (
    <header className="sticky top-0 z-20 mb-6 flex h-topbar shrink-0 items-center bg-white px-4 shadow-card">
      <button
        type="button"
        onClick={onToggleSidebar}
        aria-label="Mostra o nascondi il menu"
        className="mr-3 flex size-10 items-center justify-center rounded-full text-primary hover:bg-gray-200 md:hidden"
      >
        <Menu className="size-5" />
      </button>

      <div className="ml-auto flex h-full items-center">
        <div className="mx-4 h-[calc(var(--spacing-topbar)-2rem)] border-r border-border" />
        <Dropdown
          trigger={(props) => (
            <button type="button" {...props} className="flex h-full items-center gap-3 px-3">
              <span className="hidden text-sm text-gray-600 lg:inline">{me.name}</span>
              <span
                className="flex size-8 items-center justify-center rounded-full bg-primary text-xs font-bold text-white"
                aria-hidden
              >
                {initials(me.name)}
              </span>
              <span className="sr-only">Menu utente</span>
            </button>
          )}
        >
          {(close) => (
            <>
              <DropdownItem
                icon={User}
                onClick={() => {
                  close();
                  void navigate('/admin/profile');
                }}
              >
                Profilo
              </DropdownItem>
              <Can role="admin">
                <DropdownItem
                  icon={Settings}
                  onClick={() => {
                    close();
                    void navigate('/admin/settings');
                  }}
                >
                  Impostazioni
                </DropdownItem>
                <DropdownItem
                  icon={History}
                  onClick={() => {
                    close();
                    void navigate('/admin/audit-log');
                  }}
                >
                  Registro attività
                </DropdownItem>
              </Can>
              <DropdownDivider />
              <DropdownItem
                icon={LogOut}
                onClick={() => {
                  close();
                  setConfirmLogout(true);
                }}
              >
                Esci
              </DropdownItem>
            </>
          )}
        </Dropdown>
      </div>

      <Modal
        open={confirmLogout}
        onClose={() => setConfirmLogout(false)}
        title="Vuoi uscire?"
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmLogout(false)}>
              Annulla
            </Button>
            <Button
              loading={logout.isPending}
              onClick={() =>
                logout.mutate(undefined, {
                  onSettled: () => void navigate('/login', { replace: true }),
                })
              }
            >
              Esci
            </Button>
          </>
        }
      >
        Seleziona "Esci" se vuoi terminare la sessione corrente.
      </Modal>
    </header>
  );
}
