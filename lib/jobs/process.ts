import { claimNextJob, completeJob, failJob } from '@/lib/jobs';
import { renderAndStoreProof, renderAndStorePrintFile } from '@/lib/print/pipeline';
import { runVdpBatch } from '@/lib/vdp';
import { retryEmailDelivery } from '@/lib/email';
import { getUserWithRolesById } from '@/lib/rbac';

export type QueueJob = {
  id: string;
  type: string;
  payload: Record<string, unknown> | null;
  attempts: number;
  maxAttempts: number;
};

/** Execute a single claimed job. Shared by the persistent worker and the HTTP runner. */
export async function processJob(job: QueueJob) {
  switch (job.type) {
    case 'render_proof': {
      const orderId = String(job.payload?.orderId || '');
      if (!orderId) throw new Error('render_proof missing orderId');
      return renderAndStoreProof({
        orderId,
        designVersionId: job.payload?.designVersionId ? String(job.payload.designVersionId) : null,
      });
    }
    case 'render_print': {
      const orderId = String(job.payload?.orderId || '');
      if (!orderId) throw new Error('render_print missing orderId');
      return renderAndStorePrintFile({ orderId });
    }
    case 'vdp_batch': {
      const orderId = String(job.payload?.orderId || '');
      const csvPath = String(job.payload?.csvPath || '');
      const actorId = String(job.payload?.actorId || '');
      if (!orderId || !csvPath || !actorId) {
        throw new Error('vdp_batch requires orderId, csvPath and actorId');
      }
      const actor = await getUserWithRolesById(actorId);
      if (!actor) throw new Error('VDP actor not found');
      return runVdpBatch({
        orderId,
        actor,
        csvPath,
        csvOriginalName: job.payload?.csvOriginalName
          ? String(job.payload.csvOriginalName)
          : undefined,
      });
    }
    case 'email_retry': {
      const deliveryId = String(job.payload?.deliveryId || '');
      if (!deliveryId) throw new Error('email_retry requires deliveryId');
      return retryEmailDelivery(deliveryId);
    }
    default:
      console.warn('Unknown job type', job.type);
      return { ok: true, skipped: 'unknown_type' };
  }
}

export type RunJobsSummary = {
  processed: number;
  completed: number;
  failed: number;
  empty: boolean;
};

/**
 * Drain up to `max` jobs. Serverless invocations have a hard time limit, so the
 * runner is deliberately bounded; the scheduler calls it again shortly after.
 */
export async function runJobs(max = 3): Promise<RunJobsSummary> {
  const summary: RunJobsSummary = { processed: 0, completed: 0, failed: 0, empty: false };

  for (let index = 0; index < max; index += 1) {
    const job = await claimNextJob();
    if (!job) {
      summary.empty = true;
      break;
    }

    summary.processed += 1;
    try {
      const result = await processJob(job as QueueJob);
      await completeJob(job.id, (result ?? { ok: true }) as Record<string, unknown>);
      summary.completed += 1;
    } catch (error: unknown) {
      summary.failed += 1;
      await failJob(job.id, error instanceof Error ? error.message : String(error), job.attempts, job.maxAttempts);
    }
  }

  return summary;
}
