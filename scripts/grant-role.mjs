import postgres from 'postgres';

const [email, role = 'admin'] = process.argv.slice(2);
const allowed = ['customer', 'admin', 'designer', 'production'];
if (!email) {
  console.log('usage: node --env-file=.env.local scripts/grant-role.mjs <email> [customer|admin|designer|production]');
  process.exit(1);
}
if (!allowed.includes(role)) {
  console.log('Invalid role. Use one of:', allowed.join(', '));
  process.exit(1);
}

const sql = postgres(process.env.DATABASE_URL, { max: 1, prepare: false });
try {
  const rows = await sql`select id, email, name from users where lower(email) = lower(${email}) limit 1`;
  if (!rows.length) {
    console.log(`No user found for ${email}. Sign up first at http://localhost:3000/login, then run this again.`);
    process.exit(0);
  }
  const user = rows[0];
  await sql`insert into user_roles (user_id, role) values (${user.id}, ${role}::app_role) on conflict do nothing`;
  await sql`insert into user_roles (user_id, role) values (${user.id}, 'customer'::app_role) on conflict do nothing`;
  const roles = await sql`select role from user_roles where user_id = ${user.id} order by role`;
  console.log(`Granted ${role} to ${user.email}. Current roles: ${roles.map((r) => r.role).join(', ')}`);
} finally {
  await sql.end();
}
