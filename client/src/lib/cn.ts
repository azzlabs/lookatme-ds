import { extendTailwindMerge } from 'tailwind-merge';

/** tailwind-merge with the theme tokens (see ui/theme.css). */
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
 * Joins CSS classes ignoring falsy values; on conflict
 * (e.g. `w-full` and `w-auto`) the last one wins.
 */
export function cn(...classes: (string | false | null | undefined)[]): string {
  return twMerge(classes.filter(Boolean).join(' '));
}
