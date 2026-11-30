import { redirect } from 'next/navigation';
import { requireUser } from '@/lib/auth/server';
import NotificationCenter from '@/components/notification-center';

export default async function NotificationsPage() {
  const user = await requireUser().catch(() => null);
  if (!user) redirect('/login?next=/notifications');

  return (
    <main className="wrap page-shell">
      <div className="dashboard-title">
        <div>
          <p className="eyebrow">NOTIFICATIONS</p>
          <h1>Stay in the <em>loop.</em></h1>
          <p className="lead">Order updates, proof reviews, payment confirmations, and production milestones.</p>
        </div>
      </div>
      <NotificationCenter />
    </main>
  );
}
