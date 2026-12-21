import { spawnSync } from "node:child_process";
import { mkdirSync, copyFileSync, readdirSync, statSync, unlinkSync } from "node:fs";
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
const result = spawnSync("pg_dump", args, { stdio: "inherit", shell: false });

if (result.error) {
  console.error("Failed to run pg_dump. Ensure PostgreSQL client tools are installed and pg_dump is in PATH.");
  console.error(result.error.message);
  process.exit(1);
}
if (result.status !== 0) process.exit(result.status ?? 1);

console.log("Backup completed successfully.");
console.log(outFile);

const offsiteDir = process.env.BACKUP_OFFSITE_DIR;
if (offsiteDir) {
  const resolvedOffsite = path.resolve(offsiteDir);
  mkdirSync(resolvedOffsite, { recursive: true });
  const offsiteFile = path.join(resolvedOffsite, path.basename(outFile));
  copyFileSync(outFile, offsiteFile);
  console.log(`Off-site copy: ${offsiteFile}`);

  const retentionDays = Number(process.env.BACKUP_RETENTION_DAYS || "30");
  if (Number.isFinite(retentionDays) && retentionDays > 0) {
    const cutoff = Date.now() - retentionDays * 24 * 60 * 60 * 1000;
    for (const dir of [outDir, resolvedOffsite]) {
      for (const name of readdirSync(dir)) {
        if (!name.startsWith("rms-backup-")) continue;
        const full = path.join(dir, name);
        try {
          const st = statSync(full);
          if (st.isFile() && st.mtimeMs < cutoff) unlinkSync(full);
        } catch {}
      }
    }
    console.log(`Retention applied: ${retentionDays} days`);
  }
} else {
  console.log("BACKUP_OFFSITE_DIR not set; local backup only (set it for off-site copy).");
}
