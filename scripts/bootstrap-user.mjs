import postgres from 'postgres';

const [firebaseUid, email, name = 'User', role = 'admin'] = process.argv.slice(2);
if (!firebaseUid || !email) {
  console.log('usage: node --env-file=.env.local scripts/bootstrap-user.mjs <firebaseUid> <email> [name] [role]');
  process.exit(1);
}

const sql = postgres(process.env.DATABASE_URL, { max: 1, prepare: false });
try {
  const [user] = await sql`
    insert into users (firebase_uid, email, name, email_verified)
    values (${firebaseUid}, ${email}, ${name}, true)
    on conflict (firebase_uid) do update set email = excluded.email, name = excluded.name, email_verified = true, updated_at = now()
    returning id, email, name
  `;
  await sql`insert into user_roles (user_id, role) values (${user.id}, 'customer'::app_role) on conflict do nothing`;
  if (role && role !== 'customer') {
    await sql`insert into user_roles (user_id, role) values (${user.id}, ${role}::app_role) on conflict do nothing`;
  }
  const roles = await sql`select role from user_roles where user_id = ${user.id} order by role`;
  console.log(JSON.stringify({ ok: true, user: { id: user.id, email: user.email, name: user.name, roles: roles.map((r) => r.role) } }, null, 2));
} finally {
  await sql.end();
}
