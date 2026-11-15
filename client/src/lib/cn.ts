import { extendTailwindMerge } from 'tailwind-merge';

/** tailwind-merge con i token del tema (vedi ui/theme.css). */
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      color: [
        'primary',
        'primary-dark',
        'secondary',
        'success',
        'info',
        'warning',
        'danger',
        'light',
        'dark',
        'border',
        'focus',
      ],
      radius: ['default'],
      shadow: ['card'],
      spacing: ['sidebar', 'sidebar-collapsed', 'topbar'],
    },
  },
});

/**
 * Unisce classi CSS ignorando i valori falsy; in caso di conflitto
 * (es. `w-full` e `w-auto`) vince l'ultima.
 */
export function cn(...classes: (string | false | null | undefined)[]): string {
  return twMerge(classes.filter(Boolean).join(' '));
}
