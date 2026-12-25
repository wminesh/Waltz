import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const appDir = path.resolve(import.meta.dirname, "..");
const apiDir = path.join(appDir, "src", "app", "api");
const backupDir = path.join(appDir, ".api-route-backup");

if (fs.existsSync(backupDir)) {
  console.error(
    "Found leftover .api-route-backup directory. Restore or remove it before building."
  );
  process.exit(1);
}

const hadApiDir = fs.existsSync(apiDir);
if (hadApiDir) {
  fs.renameSync(apiDir, backupDir);
}

try {
  execSync("npx next build", {
    cwd: appDir,
    stdio: "inherit",
    env: {
      ...process.env,
      GITHUB_PAGES: "true",
    },
  });
  const outDir = path.join(appDir, "out");
  if (fs.existsSync(outDir)) {
    fs.writeFileSync(path.join(outDir, ".nojekyll"), "");
  }
} finally {
  if (hadApiDir && fs.existsSync(backupDir)) {
    fs.renameSync(backupDir, apiDir);
  }
}
