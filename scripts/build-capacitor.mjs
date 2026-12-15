import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";

const root = process.cwd();
const backupDir = path.join(root, ".cap-export-backup");

const serverOnlyTargets = [
  { src: path.join(root, "app", "api"), dest: path.join(backupDir, "app-api") },
  { src: path.join(root, "app", "auth"), dest: path.join(backupDir, "app-auth") },
  { src: path.join(root, "middleware.ts"), dest: path.join(backupDir, "middleware.ts") },
];

function moveSafe(from, to) {
  if (!fs.existsSync(from)) return false;
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.cpSync(from, to, { recursive: true });
  fs.rmSync(from, { recursive: true, force: true });
  return true;
}

const moved = [];

try {
  if (fs.existsSync(backupDir)) {
    fs.rmSync(backupDir, { recursive: true, force: true });
  }
  fs.mkdirSync(backupDir, { recursive: true });

  for (const target of serverOnlyTargets) {
    if (moveSafe(target.src, target.dest)) {
      moved.push(target);
    }
  }

  // Clear .next cache before export build so server route types don't linger
  const nextDir = path.join(root, ".next");
  if (fs.existsSync(nextDir)) {
    fs.rmSync(nextDir, { recursive: true, force: true });
  }

  console.log("Building standalone static bundle (out/) for mobile apps...");
  execSync("npx next build", {
    stdio: "inherit",
    env: {
      ...process.env,
      CAPACITOR_EXPORT: "true",
    },
  });
} finally {
  for (const target of moved) {
    if (fs.existsSync(target.dest)) {
      moveSafe(target.dest, target.src);
    }
  }
  if (fs.existsSync(backupDir)) {
    fs.rmSync(backupDir, { recursive: true, force: true });
  }
  console.log("Restored server routes and middleware.");
}
