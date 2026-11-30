import postgres from 'postgres';

const url = process.argv[2] || process.env.NEXT_PUBLIC_APP_URL;
const secret = process.env.CRON_SECRET;

if (!url || !secret) {
  console.error('usage: CRON_SECRET=... node --env-file=.env.local scripts/setup-job-scheduler.mjs <base-url>');
  process.exit(1);
}

const endpoint = `${url.replace(/\/$/, '')}/api/jobs/run?max=2`;
const sql = postgres(process.env.DATABASE_URL, { max: 1, prepare: false });

try {
  await sql`create extension if not exists pg_cron`;
  await sql`create extension if not exists pg_net with schema extensions`;

  await sql`
    do $$
    begin
      perform cron.unschedule('digital-heroes-jobs');
    exception when others then
      null;
    end
    $$;
  `;

  const command = `select net.http_get(url := '${endpoint}', headers := jsonb_build_object('Authorization', 'Bearer ${secret}'), timeout_milliseconds := 55000);`;
  await sql`select cron.schedule('digital-heroes-jobs', '* * * * *', ${command})`;

  const rows = await sql`
    select jobid, schedule, command, active
    from cron.job
    where jobname = 'digital-heroes-jobs'
  `;
  console.log(JSON.stringify(rows.map((row) => ({
    jobid: row.jobid,
    schedule: row.schedule,
    active: row.active,
    command: String(row.command).replace(secret, '<redacted>'),
  })), null, 2));
  console.log('scheduled:', endpoint);
} finally {
  await sql.end();
}
