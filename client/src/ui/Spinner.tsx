import { LoaderCircle } from 'lucide-react';
import { cn } from '../lib/cn.js';
import { t } from '../lib/i18n.js';

export function Spinner({
  className,
  label = t('common.loading'),
}: {
  className?: string;
  label?: string;
}) {
  return (
    <LoaderCircle
      className={cn('size-5 animate-spin text-primary', className)}
      role="status"
      aria-label={label}
    />
  );
}

export function FullPageSpinner() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-gray-100">
      <Spinner className="size-8" />
    </div>
  );
}
