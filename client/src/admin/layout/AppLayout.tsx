import { ChevronUp } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Outlet, useLocation } from 'react-router';
import { cn } from '../../lib/cn.js';
import { storage } from '../../lib/storage.js';
import { useAdminSocket } from '../../lib/useAdminSocket.js';
import { RestWidgetDataProvider } from '../../render/widgets/context.js';
import { Sidebar } from './Sidebar.js';
import { Topbar } from './Topbar.js';
import { t } from '../../lib/i18n.js';

const SIDEBAR_KEY = 'lam:sidebarCollapsed';

/** Dashboard page structure: sidebar, topbar, content, footer. */
export function AppLayout() {
  useAdminSocket();
  const [collapsed, setCollapsed] = useState(() => storage.get(SIDEBAR_KEY) === '1');
  const toggle = () =>
    setCollapsed((c) => {
      storage.set(SIDEBAR_KEY, c ? '0' : '1');
      return !c;
    });

  const { pathname } = useLocation();
  // Body in braces: in recent browsers scrollTo() returns a Promise, which React
  // would mistake for the effect's cleanup function.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  return (
    <div className="flex min-h-screen">
      <Sidebar collapsed={collapsed} onToggle={toggle} />
      <div className="flex min-w-0 flex-1 flex-col bg-gray-100">
        <Topbar onToggleSidebar={toggle} />
        <main className="flex-1 px-4 md:px-6">
          {/* Widget data for previews and editor, shared across pages. */}
          <RestWidgetDataProvider>
            <Outlet />
          </RestWidgetDataProvider>
        </main>
        <footer className="mt-6 bg-white py-6 text-center text-xs text-gray-600">
          LookAtMe-DS © {new Date().getFullYear()}
        </footer>
      </div>
      <ScrollToTop />
    </div>
  );
}

function ScrollToTop() {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const onScroll = () => setVisible(window.scrollY > 100);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  return (
    <button
      type="button"
      aria-label={t('layout.backToTop')}
      onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
      className={cn(
        'fixed right-4 bottom-4 z-10 flex size-11 items-center justify-center rounded-default bg-gray-800/50 text-white transition-opacity hover:bg-gray-800',
        visible ? 'opacity-100' : 'pointer-events-none opacity-0',
      )}
    >
      <ChevronUp className="size-5" />
    </button>
  );
}
