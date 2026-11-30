import postgres from 'postgres';
const sql = postgres(process.env.DATABASE_URL, { max: 1, prepare: false });
try {
  const divisions = await sql`select slug, name from product_divisions order by sort_order`;
  const products = await sql`select slug, name, active from products order by name`;
  const specs = await sql`select name, dpi, bleed_mm, safe_margin_mm, color_mode from print_specs`;
  console.log(JSON.stringify({ divisions, products, specs }, null, 2));
} finally {
  await sql.end();
}
