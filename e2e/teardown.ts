import { execFileSync } from "node:child_process";
// Runs after the suite: delete the test society and users so the real database stays clean.
export default async function globalTeardown() {
  try { execFileSync("node", ["scripts/cleanup-e2e.mjs"], { stdio: "inherit" }); } catch { console.warn("e2e cleanup failed; run `node scripts/cleanup-e2e.mjs`"); }
}
