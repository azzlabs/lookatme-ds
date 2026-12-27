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
  { items: [{ to: '/admin', label: 'Dashboard', icon: Gauge }] },
  {
    heading: 'Gestione',
    items: [
      { to: '/admin/screens', label: 'Schermi', icon: Monitor },
      { to: '/admin/schedules', label: 'Programmazione', icon: CalendarClock },
      { to: '/admin/counters', label: 'Contatori', icon: Ticket },
    ],
  },
  {
    heading: 'Contenuti',
    items: [
      { to: '/admin/channels', label: 'Canali', icon: Tv },
      { to: '/admin/slides', label: 'Slide', icon: Layers },
      { to: '/admin/tags', label: 'Tag', icon: Tags },
      { to: '/admin/media', label: 'Media', icon: Images },
      { to: '/admin/imports', label: 'Importazioni', icon: FileUp },
    ],
  },
  {
    heading: 'Amministrazione',
    role: 'admin',
    items: [
      { to: '/admin/users', label: 'Utenti', icon: Users },
      { to: '/admin/settings', label: 'Impostazioni', icon: Settings },
      { to: '/admin/audit-log', label: 'Registro attività', icon: History },
    ],
  },
];

export const COMING_SOON = NAV.flatMap((s) => s.items).filter((i) => i.comingIn);
