#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const databaseUrl = process.env.DATABASE_URL;
const file = process.argv[2];
const confirm = process.env.CONFIRM_RESTORE;

if (!databaseUrl) {
  console.error("DATABASE_URL is required.");
  process.exit(1);
}
if (!file) {
  console.error("Usage: node scripts/restore-db.mjs <backup-file>");
  process.exit(1);
}
if (confirm !== "YES_RESTORE") {
  console.error("Refusing to restore without CONFIRM_RESTORE=YES_RESTORE.");
  console.error("This operation can overwrite data. Use a staging/test database first.");
  process.exit(1);
}

const resolved = path.resolve(file);
if (!fs.existsSync(resolved)) {
  console.error(`Backup file not found: ${resolved}`);
  process.exit(1);
}

const isPlain = resolved.endsWith(".sql");
const cmd = isPlain ? "psql" : "pg_restore";
const args = isPlain
  ? ["--dbname", databaseUrl, "--file", resolved]
  : ["--dbname", databaseUrl, "--clean", "--if-exists", "--no-owner", "--no-privileges", resolved];

console.log(`Restoring ${resolved} using ${cmd}...`);
const result = spawnSync(cmd, args, { stdio: "inherit", shell: process.platform === "win32" });

if (result.error) {
  console.error(`Failed to run ${cmd}. Ensure PostgreSQL client tools are installed and ${cmd} is in PATH.`);
  console.error(result.error.message);
  process.exit(1);
}

if (result.status !== 0) {
  process.exit(result.status ?? 1);
}

console.log("Restore completed.");
