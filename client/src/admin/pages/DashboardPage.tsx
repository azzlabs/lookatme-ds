import { Images, Layers, Monitor, Tv } from 'lucide-react';
import { useCurrentUser } from '../../lib/auth.js';
import { Card, CardBody, CardHeader, StatCard } from '../../ui/Card.js';
import { PageHeading } from '../../ui/Feedback.js';

/** Dashboard: le statistiche reali arrivano in M3 con schermi e canali. */
export function DashboardPage() {
  const me = useCurrentUser();
  return (
    <>
      <PageHeading title="Dashboard" />
      <div className="mb-6 grid gap-6 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Schermi online" value="—" icon={Monitor} color="success" />
        <StatCard label="Canali" value="—" icon={Tv} color="primary" />
        <StatCard label="Slide" value="—" icon={Layers} color="info" />
        <StatCard label="Spazio media" value="—" icon={Images} color="warning" />
      </div>
      <Card>
        <CardHeader title={`Benvenuto, ${me.name}`} />
        <CardBody>
          <p>
            Qui troverai lo stato degli schermi e i prossimi cambi di programmazione. Le statistiche
            si attiveranno quando saranno disponibili schermi, canali e slide.
          </p>
        </CardBody>
      </Card>
    </>
  );
}
