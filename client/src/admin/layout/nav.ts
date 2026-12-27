import type { Role } from '@lookatme/shared';
import {
  CalendarClock,
  FileUp,
  Gauge,
  History,
  Images,
  Layers,
  type LucideIcon,
  Monitor,
  Settings,
  Ticket,
  Tags,
  Tv,
  Users,
} from 'lucide-react';
import { t } from '../../lib/i18n.js';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Milestone in which the page will arrive; while set it shows "Coming soon". */
  comingIn?: string;
}

export interface NavSection {
  heading?: string;
  role?: Role;
  items: NavItem[];
}

/** Sidebar menu (see specs/05-dashboard-ui.md#sidebar). */
export const NAV: NavSection[] = [
  { items: [{ to: '/admin', label: t('nav.dashboard'), icon: Gauge }] },
  {
    heading: t('nav.management'),
    items: [
      { to: '/admin/screens', label: t('nav.screens'), icon: Monitor },
      { to: '/admin/schedules', label: t('nav.schedules'), icon: CalendarClock },
      { to: '/admin/counters', label: t('nav.counters'), icon: Ticket },
    ],
  },
  {
    heading: t('nav.content'),
    items: [
      { to: '/admin/channels', label: t('nav.channels'), icon: Tv },
      { to: '/admin/slides', label: t('nav.slides'), icon: Layers },
      { to: '/admin/tags', label: t('nav.tags'), icon: Tags },
      { to: '/admin/media', label: t('nav.media'), icon: Images },
      { to: '/admin/imports', label: t('nav.imports'), icon: FileUp },
    ],
  },
  {
    heading: t('nav.administration'),
    role: 'admin',
    items: [
      { to: '/admin/users', label: t('nav.users'), icon: Users },
      { to: '/admin/settings', label: t('nav.settings'), icon: Settings },
      { to: '/admin/audit-log', label: t('nav.auditLog'), icon: History },
    ],
  },
];

export const COMING_SOON = NAV.flatMap((s) => s.items).filter((i) => i.comingIn);
