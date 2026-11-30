import { Resend } from 'resend';
import { eq } from 'drizzle-orm';
import { getServerEnv, hasResend } from '@/lib/env';
import { getDb } from '@/lib/db';
import { notificationDeliveries } from '@/lib/db/schema';
import { enqueueJob } from '@/lib/jobs';

let resend: Resend | null = null;
function getResend() {
  if (!hasResend()) return null;
  resend ??= new Resend(getServerEnv().RESEND_API_KEY);
  return resend;
}

export type EmailTemplate = 'email_verification'|'welcome'|'password_reset'|'order_confirmation'|'payment_confirmation'|'proof_ready'|'proof_revision_requested'|'proof_approved'|'production_started'|'order_completed'|'shipping_notification';

const subjects: Record<EmailTemplate, string> = {
  email_verification: 'Verify your email - Digital Heroes',
  welcome: 'Welcome to Digital Heroes',
  password_reset: 'Reset your password - Digital Heroes',
  order_confirmation: 'Order confirmed - Digital Heroes',
  payment_confirmation: 'Payment received - Digital Heroes',
  proof_ready: 'Your proof is ready - Digital Heroes',
  proof_revision_requested: 'Proof revision requested - Digital Heroes',
  proof_approved: 'Proof approved - Digital Heroes',
  production_started: 'Your order is in production - Digital Heroes',
  order_completed: 'Your order is completed - Digital Heroes',
  shipping_notification: 'Your order has shipped - Digital Heroes',
};

function renderTemplate(template: EmailTemplate, data: Record<string, any>) {
  const title = subjects[template];
  const rows = Object.entries(data).map(([k,v]) => `<tr><td style="padding:4px 8px;color:#666">${k}</td><td style="padding:4px 8px"><strong>${String(v)}</strong></td></tr>`).join('');
  return `<!doctype html><html><body style="font-family:Arial,sans-serif;background:#f5f2e8;padding:24px;color:#121412"><div style="max-width:640px;margin:0 auto;background:#fff;border:1px solid #ddd;padding:24px"><h1 style="margin-top:0;color:#173c30">${title}</h1><p>${data.message || 'You have a new update from Digital Heroes.'}</p><table style="width:100%;border-collapse:collapse">${rows}</table><p style="color:#777;font-size:12px;margin-top:24px">Digital Heroes Web-to-Print</p></div></body></html>`;
}

export async function retryEmailDelivery(deliveryId: string) {
  const db = getDb();
  const delivery = await db.query.notificationDeliveries.findFirst({
    where: eq(notificationDeliveries.id, deliveryId),
  });
  if (!delivery) throw new Error('Email delivery not found');
  if (delivery.status === 'sent') return { ok: true, alreadySent: true };

  const notification = delivery.notificationId
    ? await db.query.notifications.findFirst({
        where: (table, { eq: equals }) => equals(table.id, delivery.notificationId!),
      })
    : null;

  await db.update(notificationDeliveries).set({ status: 'retry_queued', lastAttemptAt: new Date() })
    .where(eq(notificationDeliveries.id, delivery.id));

  return sendTransactionalEmail({
    to: delivery.recipient,
    template: delivery.template as EmailTemplate,
    data: { message: notification?.body || 'You have a new update from Digital Heroes.' },
    notificationId: delivery.notificationId ?? undefined,
  });
}

export async function sendTransactionalEmail(args: { to: string; template: EmailTemplate; data: Record<string, any>; notificationId?: string }) {
  const env = getServerEnv();
  const subject = subjects[args.template];
  const html = renderTemplate(args.template, args.data);
  const db = getDb();
  const [delivery] = await db.insert(notificationDeliveries).values({
    notificationId: args.notificationId, channel: 'email', provider: 'resend', recipient: args.to, template: args.template, status: 'queued', attempts: 0,
  }).returning();

  const client = getResend();
  if (!client) {
    await db.update(notificationDeliveries).set({ status: 'skipped', error: 'RESEND_API_KEY not configured', attempts: 1, lastAttemptAt: new Date() }).where(eq(notificationDeliveries.id, delivery.id));
    return { skipped: true, reason: 'RESEND_API_KEY not configured' };
  }
  try {
    const result = await client.emails.send({ from: env.EMAIL_FROM || 'Digital Heroes <onboarding@resend.dev>', to: args.to, subject, html, replyTo: env.EMAIL_REPLY_TO });
    await db.update(notificationDeliveries).set({ status: 'sent', providerMessageId: (result as any)?.data?.id, attempts: 1, lastAttemptAt: new Date() }).where(eq(notificationDeliveries.id, delivery.id));
    return { ok: true, id: (result as any)?.data?.id };
  } catch (e: any) {
    await db.update(notificationDeliveries).set({ status: 'failed', error: e?.message || String(e), attempts: 1, lastAttemptAt: new Date() }).where(eq(notificationDeliveries.id, delivery.id));
    console.error('[email] send failed', e);
    return { ok: false, error: e?.message };
  }
}

/** Queue email delivery so proof, payment and order actions do not wait for
 * the email provider response. The worker retries failed deliveries. */
export async function queueTransactionalEmail(args: { to: string; template: EmailTemplate; notificationId?: string }) {
  const db = getDb();
  const [delivery] = await db.insert(notificationDeliveries).values({
    notificationId: args.notificationId,
    channel: 'email',
    provider: 'resend',
    recipient: args.to,
    template: args.template,
    status: 'queued',
    attempts: 0,
  }).returning({ id: notificationDeliveries.id });
  await enqueueJob('email_retry', { deliveryId: delivery.id });
  return { queued: true, deliveryId: delivery.id };
}
