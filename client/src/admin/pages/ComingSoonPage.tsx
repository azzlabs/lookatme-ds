import { Construction } from 'lucide-react';
import { Card } from '../../ui/Card.js';
import { EmptyState, PageHeading } from '../../ui/Feedback.js';
import { t } from '../../lib/i18n.js';

export function ComingSoonPage({ title, milestone }: { title: string; milestone: string }) {
  return (
    <>
      <PageHeading title={title} />
      <Card>
        <EmptyState icon={Construction} title={t('comingSoon.title')}>
          {t('comingSoon.message', { milestone })}
        </EmptyState>
      </Card>
    </>
  );
}
