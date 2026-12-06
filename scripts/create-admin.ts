/**
 * Creates (or promotes) an administrator account.
 *
 *   npx tsx scripts/create-admin.ts you@example.com "a long password"
 *
 * Deliberately a CLI, not an API route: there is no remote path to becoming an
 * administrator.
 */
import { Client } from "pg";
import { hashPassword, passwordProblem } from "@/lib/auth/password";
import { env } from "@/lib/env";

async function main() {
  const [email, password, displayName] = process.argv.slice(2);
  if (!email || !password) {
    console.error('usage: tsx scripts/create-admin.ts <email> <password> ["Display Name"]');
    process.exit(2);
  }
  const problem = passwordProblem(password);
  if (problem) {
    console.error(problem);
    process.exit(2);
  }
  const hash = await hashPassword(password);
  const client = new Client({ connectionString: process.env.DATABASE_URL ?? env().DATABASE_URL });
  await client.connect();
  try {
    const existing = await client.query<{ id: string }>("SELECT id FROM users WHERE lower(email) = lower($1)", [email]);
    if (existing.rowCount) {
      await client.query("UPDATE users SET role = 'admin', status = 'active', password_hash = $2 WHERE lower(email) = lower($1)", [
        email,
        hash,
      ]);
      console.log(`Promoted existing account to admin: ${email}`);
    } else {
      const res = await client.query<{ id: string }>(
        `INSERT INTO users (email, password_hash, role, status, plan, credit_balance)
         VALUES ($1,$2,'admin','active','studio',1000) RETURNING id`,
        [email, hash],
      );
      const id = res.rows[0]?.id;
      await client.query("INSERT INTO profiles (user_id, display_name) VALUES ($1,$2)", [id, displayName ?? email.split("@")[0]]);
      console.log(`Created administrator: ${email}`);
    }
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error((err as Error).message);
  process.exit(1);
});
