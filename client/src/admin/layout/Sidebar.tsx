import { hasRole } from '@lookatme/shared';
import { ChevronLeft, ChevronRight, MonitorPlay } from 'lucide-react';
import { Fragment } from 'react';
import { Link, NavLink } from 'react-router';
import { useCurrentUser, useSettings } from '../../lib/auth.js';
import { cn } from '../../lib/cn.js';
import { NAV } from './nav.js';
import { t } from '../../lib/i18n.js';

/**
 * SB Admin 2 sidebar.
 * - desktop (≥ md): 14rem wide, collapsed to 6.5rem with `collapsed`;
 * - mobile: collapsed by default, hidden with `collapsed`.
 */
export function Sidebar({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  const me = useCurrentUser();
  const siteName = useSettings().data?.siteName ?? 'LookAtMe-DS';
  return (
    <nav
      aria-label={t('layout.mainMenu')}
      className={cn(
        'bg-gradient-primary sticky top-0 flex h-screen shrink-0 flex-col overflow-x-hidden overflow-y-auto transition-[width]',
        // Narrow version = icons only with a small label below.
        collapsed ? 'w-0 md:w-sidebar-collapsed' : 'w-sidebar-collapsed md:w-sidebar',
      )}
    >
      <Link
        to="/admin"
        className="flex h-topbar shrink-0 items-center justify-center gap-3 px-4 text-white no-underline"
      >
        <MonitorPlay className="size-8 shrink-0 -rotate-12" aria-hidden />
        <span
          className={cn(
            'hidden text-base font-extrabold tracking-[.05rem] whitespace-nowrap uppercase',
            !collapsed && 'md:inline',
          )}
        >
          {siteName}
        </span>
      </Link>

      {NAV.filter((s) => !s.role || hasRole(me.role, s.role)).map((section, i) => (
        <Fragment key={section.heading ?? i}>
          <hr className="mx-4 mb-3 border-t border-white/15" />
          {!collapsed && section.heading && (
            <div
              className={cn(
                // In the narrow version long headings wrap with hyphenation.
                'px-2 text-center text-[.6rem] font-extrabold break-words hyphens-auto text-white/40 uppercase mb-2',
                !collapsed && 'md:px-4 md:text-left md:text-[.65rem]',
              )}
            >
              {section.heading}
            </div>
          )}
          <ul className="mb-2">
            {section.items.map((item) => (
              <li key={item.to}>
                <NavLink
                  to={item.to}
                  end={item.to === '/admin'}
                  title={item.label}
                  className={({ isActive }) =>
                    cn(
                      'group flex flex-col items-center gap-1 px-4 py-2 text-center text-[.65rem] no-underline',
                      !collapsed && 'md:flex-row md:gap-2 md:py-2 md:text-left md:text-[.85rem]',
                      isActive ? 'font-bold text-white' : 'text-white/80 hover:text-white',
                    )
                  }
                >
                  {({ isActive }) => (
                    <>
                      <item.icon
                        className={cn(
                          'size-4 shrink-0',
                          isActive ? 'text-white' : 'text-white/30 group-hover:text-white',
                          !collapsed && 'md:mr-1',
                        )}
                        aria-hidden
                      />
                      {!collapsed && <span>{item.label}</span>}
                    </>
                  )}
                </NavLink>
              </li>
            ))}
          </ul>
        </Fragment>
      ))}

      <div className="flex-1"></div>

      <div className="hidden justify-center py-4 md:flex">
        <button
          type="button"
          onClick={onToggle}
          aria-label={collapsed ? t('layout.expandMenu') : t('layout.collapseMenu')}
          className="flex size-10 cursor-pointer items-center justify-center rounded-full bg-white/20 text-white/50 hover:bg-white/25 hover:text-white"
        >
          {collapsed ? <ChevronRight className="size-5" /> : <ChevronLeft className="size-5" />}
        </button>
      </div>
    </nav>
  );
}
