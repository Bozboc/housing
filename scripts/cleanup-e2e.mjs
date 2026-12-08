// Removes only what the e2e suite created: societies named "ZZ E2E ..." and users e2e-*@example.com.
import pg from "pg"; import fs from "node:fs";
const env = Object.fromEntries(fs.readFileSync(".env.local","utf8").split(/\r?\n/).filter(l=>l.includes("=")&&!l.startsWith("#")).map(l=>[l.slice(0,l.indexOf("=")),l.slice(l.indexOf("=")+1).replace(/^"|"$/g,"")]));
const c = new pg.Client({ connectionString: env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
await c.connect();
try {
  await c.query("begin");
  await c.query("set local session_replication_role = replica"); // skip audit / week-must-be-open triggers during delete
  const ids = (await c.query("select id from associations where name like 'ZZ E2E%'")).rows.map((r) => r.id);
  await c.query("delete from audit_log where association_id = any($1)", [ids]);
  const a = await c.query("delete from associations where id = any($1)", [ids]);
  const u = await c.query("delete from auth.users where email like 'e2e-%@example.com'");
  await c.query("commit");
  console.log(`cleanup: removed ${a.rowCount} test societies, ${u.rowCount} test users`);
} catch (e) { await c.query("rollback").catch(() => {}); console.error("cleanup failed:", e.message); process.exitCode = 1; }
finally { await c.end(); }
