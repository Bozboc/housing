import pg from "pg"; import fs from "node:fs";
const env = Object.fromEntries(fs.readFileSync(".env.local","utf8").split(/\r?\n/).filter(l=>l.includes("=")&&!l.startsWith("#")).map(l=>[l.slice(0,l.indexOf("=")),l.slice(l.indexOf("=")+1).replace(/^"|"$/g,"")]));
const c = new pg.Client({connectionString: env.DATABASE_URL, ssl:{rejectUnauthorized:false}}); await c.connect();
const r = await c.query(process.argv[2]); console.table(r.rows); await c.end();
