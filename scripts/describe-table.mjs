import postgres from 'postgres';
const sql = postgres(process.env.DATABASE_URL, { max: 1, prepare: false });
const table = process.argv[2] || 'orders';
const rows = await sql`
  select column_name, data_type, is_nullable, column_default
  from information_schema.columns
  where table_name = ${table}
  order by ordinal_position
`;
for (const r of rows) console.log(`${r.column_name} | ${r.data_type} | nullable=${r.is_nullable} | default=${r.column_default ?? ''}`);
await sql.end();
