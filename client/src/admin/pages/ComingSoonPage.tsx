import { Construction } from 'lucide-react';
import { Card } from '../../ui/Card.js';
import { EmptyState, PageHeading } from '../../ui/Feedback.js';

export function ComingSoonPage({ title, milestone }: { title: string; milestone: string }) {
  return (
    <>
      <PageHeading title={title} />
      <Card>
        <EmptyState icon={Construction} title="In arrivo">
          Questa sezione verrà realizzata nella milestone {milestone}.
        </EmptyState>
      </Card>
    </>
  );
}
