import { getDb } from '@/lib/db';
import { notifications } from '@/lib/db/schema';
import { queueTransactionalEmail, type EmailTemplate } from '@/lib/email';

export async function createNotification(args: { userId: string; orderId?: string | null; type: string; title: string; body: string; email?: string; template?: EmailTemplate; data?: Record<string, any> }) {
  const db = getDb();
  const [row] = await db.insert(notifications).values({
    userId: args.userId, orderId: args.orderId ?? null, type: args.type, title: args.title, body: args.body,
  }).returning();
  if (args.email && args.template) {
    await queueTransactionalEmail({ to: args.email, template: args.template, notificationId: row.id });
  }
  return row;
}
