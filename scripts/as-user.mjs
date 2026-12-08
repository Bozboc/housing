// Usage: node scripts/as-user.mjs <email> "<sql>" — runs SQL as that user under RLS (read-only debugging)
import pg from "pg"; import fs from "node:fs";
const env = Object.fromEntries(fs.readFileSync(".env.local","utf8").split(/\r?\n/).filter(l=>l.includes("=")&&!l.startsWith("#")).map(l=>[l.slice(0,l.indexOf("=")),l.slice(l.indexOf("=")+1).replace(/^"|"$/g,"")]));
const c = new pg.Client({connectionString: env.DATABASE_URL, ssl:{rejectUnauthorized:false}}); await c.connect();
const u = (await c.query("select id from profiles where email=$1",[process.argv[2]])).rows[0];
await c.query("begin read only"); await c.query("set local role authenticated");
await c.query("select set_config('request.jwt.claims',$1,true)",[JSON.stringify({sub:u.id,role:"authenticated"})]);
try { console.table((await c.query(process.argv[3])).rows); } catch(e){ console.error("ERR", e.message); }
await c.query("rollback"); await c.end();
