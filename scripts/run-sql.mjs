// Usage: node scripts/run-sql.mjs <file.sql> — runs a SQL file against DATABASE_URL from .env.local
import pg from "pg";
import fs from "node:fs";
const env = Object.fromEntries(fs.readFileSync(".env.local", "utf8").split(/\r?\n/).filter((l) => l.includes("=") && !l.startsWith("#")).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).replace(/^"|"$/g, "")]));
const c = new pg.Client({ connectionString: env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
try {
  await c.connect();
  await c.query(fs.readFileSync(process.argv[2], "utf8"));
  console.log("OK:", process.argv[2]);
} catch (e) { console.error("FAILED:", e.message); process.exitCode = 1; } finally { await c.end().catch(() => {}); }
