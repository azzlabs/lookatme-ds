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
  Tags,
  Tv,
  Users,
} from 'lucide-react';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Milestone in cui la pagina arriverà; finché c'è mostra "In arrivo". */
  comingIn?: string;
}

export interface NavSection {
  heading?: string;
  role?: Role;
  items: NavItem[];
}

/** Menu della sidebar (vedi specs/05-dashboard-ui.md#sidebar). */
export const NAV: NavSection[] = [
  { items: [{ to: '/admin', label: 'Dashboard', icon: Gauge }] },
  {
    heading: 'Gestione',
    items: [
      { to: '/admin/screens', label: 'Schermi', icon: Monitor, comingIn: 'M3' },
      { to: '/admin/schedules', label: 'Programmazione', icon: CalendarClock, comingIn: 'M4' },
    ],
  },
  {
    heading: 'Contenuti',
    items: [
      { to: '/admin/channels', label: 'Canali', icon: Tv, comingIn: 'M3' },
      { to: '/admin/slides', label: 'Slide', icon: Layers, comingIn: 'M2' },
      { to: '/admin/tags', label: 'Tag', icon: Tags, comingIn: 'M2' },
      { to: '/admin/media', label: 'Media', icon: Images, comingIn: 'M2' },
      { to: '/admin/imports', label: 'Importazioni', icon: FileUp, comingIn: 'M2' },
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
