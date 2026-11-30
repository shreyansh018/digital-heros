import { existsSync } from 'node:fs';

for (const file of ['.env.local', '.env']) {
  if (existsSync(file)) {
    try {
      process.loadEnvFile(file);
    } catch {
      // ignore; env may already be provided by the shell/runtime
    }
  }
}

const { claimNextJob, completeJob, failJob } = await import('../lib/jobs');
const { processJob } = await import('../lib/jobs/process');

async function loop() {
  console.log('Worker started');
  while (true) {
    const job = await claimNextJob();
    if (!job) {
      await new Promise((resolve) => setTimeout(resolve, Number(process.env.JOB_POLL_INTERVAL_MS || 5000)));
      continue;
    }
    try {
      console.log('Processing job', job.id, job.type);
      const result = await processJob(job);
      await completeJob(job.id, (result ?? { ok: true }) as Record<string, unknown>);
      console.log('Completed job', job.id);
    } catch (error: unknown) {
      console.error('Job failed', job.id, error);
      await failJob(job.id, error instanceof Error ? error.message : String(error), job.attempts, job.maxAttempts);
    }
  }
}

loop().catch((error) => {
  console.error(error);
  process.exit(1);
});
