import postgres from 'postgres';

const url = process.env.DATABASE_URL;
if (!url) {
  console.log('NO DATABASE_URL');
  process.exit(1);
}

try {
  const u = new URL(url);
  console.log('URL parts:', {
    protocol: u.protocol,
    user: decodeURIComponent(u.username),
    host: u.hostname,
    port: u.port,
    database: u.pathname.replace(/^\//, ''),
    hasPassword: !!u.password,
    passwordLen: u.password.length,
  });
} catch (e) {
  console.log('URL parse error:', e.message);
}

const sql = postgres(url, { max: 1, prepare: false, connect_timeout: 15 });
try {
  const r = await sql`select current_database() as db, current_user as usr, version() as ver`;
  console.log('CONNECT OK:', { db: r[0].db, usr: r[0].usr, version: String(r[0].ver).slice(0, 40) });
  const t = await sql`select table_name from information_schema.tables where table_schema='public' order by table_name`;
  console.log('TABLES:', t.map((x) => x.table_name).join(', ') || '(none)');
} catch (e) {
  console.log('DB ERROR:', e.code || '', e.message);
} finally {
  await sql.end();
}
