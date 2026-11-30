import postgres from 'postgres';

const sql = postgres(process.env.DATABASE_URL, { max: 1, prepare: false });
try {
  const rows = await sql`
    select name, default_version, installed_version
    from pg_available_extensions
    where name in ('pg_cron', 'pg_net', 'vault')
    order by name
  `;
  console.log(JSON.stringify(rows, null, 2));
} finally {
  await sql.end();
}
