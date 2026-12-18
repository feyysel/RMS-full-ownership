#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import path from "node:path";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error("DATABASE_URL is required.");
  process.exit(1);
}

const outDir = path.resolve(process.env.BACKUP_DIR || "backups");
mkdirSync(outDir, { recursive: true });

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const format = (process.env.BACKUP_FORMAT || "custom").toLowerCase(); // custom | plain
const ext = format === "plain" ? "sql" : "dump";
const outFile = path.join(outDir, `rms-backup-${stamp}.${ext}`);

const args =
  format === "plain"
    ? ["--dbname", databaseUrl, "--no-owner", "--no-privileges", "--format=plain", "--file", outFile]
    : ["--dbname", databaseUrl, "--no-owner", "--no-privileges", "--format=custom", "--file", outFile];

console.log(`Creating ${format} backup: ${outFile}`);
const result = spawnSync("pg_dump", args, { stdio: "inherit", shell: process.platform === "win32" });

if (result.error) {
  console.error("Failed to run pg_dump. Ensure PostgreSQL client tools are installed and pg_dump is in PATH.");
  console.error(result.error.message);
  process.exit(1);
}

if (result.status !== 0) {
  process.exit(result.status ?? 1);
}

console.log("Backup completed successfully.");
console.log(outFile);
