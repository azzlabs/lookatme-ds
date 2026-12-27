import { Bell, History, LogOut, Menu, Settings, User } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { Can, useCurrentUser, useLogout } from '../../lib/auth.js';
import { formatRelative, initials } from '../../lib/format.js';
import { useNotifications } from '../../lib/notifications.js';
import { cn } from '../../lib/cn.js';
import { Button } from '../../ui/Button.js';
import { Dropdown, DropdownDivider, DropdownItem } from '../../ui/Dropdown.js';
import { Modal } from '../../ui/Modal.js';
import { t } from '../../lib/i18n.js';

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
        aria-label={t('layout.toggleMenu')}
        className="mr-3 flex size-10 items-center justify-center rounded-full text-primary hover:bg-gray-200 md:hidden"
      >
        <Menu className="size-5" />
      </button>

      <div className="ml-auto flex h-full items-center">
        <NotificationBell />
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
              <span className="sr-only">{t('layout.userMenu')}</span>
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
                {t('nav.profile')}
              </DropdownItem>
              <Can role="admin">
                <DropdownItem
                  icon={Settings}
                  onClick={() => {
                    close();
                    void navigate('/admin/settings');
                  }}
                >
                  {t('nav.settings')}
                </DropdownItem>
                <DropdownItem
                  icon={History}
                  onClick={() => {
                    close();
                    void navigate('/admin/audit-log');
                  }}
                >
                  {t('nav.auditLog')}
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
                {t('auth.signOut')}
              </DropdownItem>
            </>
          )}
        </Dropdown>
      </div>

      <Modal
        open={confirmLogout}
        onClose={() => setConfirmLogout(false)}
        title={t('auth.signOutTitle')}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmLogout(false)}>
              {t('common.cancel')}
            </Button>
            <Button
              loading={logout.isPending}
              onClick={() =>
                logout.mutate(undefined, {
                  onSettled: () => void navigate('/login', { replace: true }),
                })
              }
            >
              {t('auth.signOut')}
            </Button>
          </>
        }
      >
        {t('auth.signOutMessage')}
      </Modal>
    </header>
  );
}

const LEVEL_DOT = {
  success: 'bg-success',
  info: 'bg-info',
  warning: 'bg-warning',
  danger: 'bg-danger',
} as const;

function NotificationBell() {
  const { items, unread, markAllRead, clear } = useNotifications();
  const navigate = useNavigate();
  return (
    <Dropdown
      className="w-80"
      trigger={(props) => (
        <button
          type="button"
          {...props}
          onClick={() => {
            props.onClick();
            if (unread) markAllRead();
          }}
          aria-label={
            unread ? t('notifications.unread', { count: unread }) : t('notifications.title')
          }
          className="relative flex size-10 items-center justify-center rounded-full text-gray-400 hover:text-gray-600"
        >
          <Bell className="size-5" />
          {unread > 0 && (
            <span className="absolute top-1 right-0.5 min-w-4 rounded-full bg-danger px-1 text-center text-[10px] leading-4 font-bold text-white">
              {unread > 9 ? '9+' : unread}
            </span>
          )}
        </button>
      )}
    >
      {(close) => (
        <div className="-my-2">
          <div className="rounded-t-default border-b border-primary bg-primary px-4 py-3 text-xs font-extrabold text-white uppercase">
            {t('notifications.title')}
          </div>
          {items.length === 0 ? (
            <p className="px-4 py-4 text-sm text-gray-500">{t('notifications.empty')}</p>
          ) : (
            <ul className="max-h-80 overflow-y-auto">
              {items.map((n) => (
                <li key={n.id} className="border-b border-border last:border-0">
                  <button
                    type="button"
                    disabled={!n.link}
                    onClick={() => {
                      close();
                      if (n.link) void navigate(n.link);
                    }}
                    className="flex w-full gap-3 px-4 py-2 text-left hover:bg-gray-100 disabled:cursor-default"
                  >
                    <span
                      className={cn('mt-1.5 size-2.5 shrink-0 rounded-full', LEVEL_DOT[n.level])}
                    />
                    <span className="min-w-0">
                      <span className="block text-xs text-gray-500">{formatRelative(n.at)}</span>
                      <span className="block text-sm text-gray-800">{n.message}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {items.length > 0 && (
            <button
              type="button"
              onClick={clear}
              className="block w-full border-t border-border py-2 text-center text-xs text-gray-500 hover:bg-gray-100"
            >
              {t('notifications.clear')}
            </button>
          )}
        </div>
      )}
    </Dropdown>
  );
}
