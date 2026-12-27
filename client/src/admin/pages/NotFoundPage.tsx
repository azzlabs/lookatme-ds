import { ArrowLeft } from 'lucide-react';
import { ButtonLink } from '../../ui/Button.js';
import { t } from '../../lib/i18n.js';

export function NotFoundPage() {
  return (
    <div className="py-12 text-center">
      <div className="mb-2 text-[7rem] leading-none font-black text-gray-800">404</div>
      <p className="mb-6 text-lg text-gray-800">{t('notFound.title')}</p>
      <ButtonLink to="/admin" variant="link" icon={ArrowLeft}>
        {t('notFound.back')}
      </ButtonLink>
    </div>
  );
}
