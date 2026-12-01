/**
 * Build standalone base Python + non-CUDA ORT runtime archives for Lumina.
 *
 * Usage:
 *   node scripts/build-base-runtime.mjs --platform=win32
 *   node scripts/build-base-runtime.mjs --platform=linux
 *   node scripts/build-base-runtime.mjs --merge-manifest
 */
import { spawnSync } from "child_process";
import { createHash } from "crypto";
import {
  createReadStream,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "fs";
import path from "path";
import { fileURLToPath } from "url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SCRIPTS = path.join(ROOT, "scripts");
const BUILD = path.join(ROOT, "build");
const SEVENZR_EXE = path.join(BUILD, "7zr.exe");

function sh(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { stdio: "inherit", ...opts });
  if (r.error) {
    console.error(`Failed to run ${cmd}: ${r.error.message}`);
    process.exit(1);
  }
  if (r.status !== 0) process.exit(r.status ?? 1);
}

async function sha512File(file) {
  const h = createHash("sha512");
  for await (const chunk of createReadStream(file)) h.update(chunk);
  return h.digest("hex");
}

function computeBaseRuntimeVersion() {
  const h = createHash("sha256");
  for (const name of ["requirements-backend.txt", "requirements-ort.txt"]) {
    const p = path.join(SCRIPTS, name);
    if (existsSync(p)) h.update(readFileSync(p));
  }
  return `base-${h.digest("hex").slice(0, 8)}`;
}

async function buildWindows() {
  const version = computeBaseRuntimeVersion();
  console.log(`=== Building Windows base runtime (${version}) ===`);
  mkdirSync(BUILD, { recursive: true });

  const entries = {};
  for (const variant of ["dml", "cuda"]) {
    sh("node", [path.join(SCRIPTS, "bundle.mjs"), `--variant=${variant}`, "--bundled"], {
      cwd: ROOT,
    });
    const bundleDir = path.join(BUILD, `bundle-${variant}`);
    const archiveName = `base-runtime-win-${variant}.7z`;
    const archivePath = path.join(BUILD, archiveName);
    rmSync(archivePath, { force: true });

    const targets = variant === "dml" ? ["python", "ort"] : ["python"];
    sh(SEVENZR_EXE, ["a", "-t7z", "-mx=5", archivePath, ...targets], {
      cwd: bundleDir,
    });

    entries[`win32-${variant}`] = {
      url: archiveName,
      sha512: await sha512File(archivePath),
      size: statSync(archivePath).size,
    };
    console.log(
      `Windows ${variant} base runtime ready: ${(entries[`win32-${variant}`].size / 1024 / 1024).toFixed(0)} MB`,
    );
  }

  writeFileSync(
    path.join(BUILD, "base-runtime-win.json"),
    JSON.stringify({ version, platforms: entries }, null, 2),
  );
}

async function buildLinux() {
  const version = computeBaseRuntimeVersion();
  console.log(`=== Building Linux base runtime (${version}) ===`);
  mkdirSync(BUILD, { recursive: true });

  const entries = {};
  for (const variant of ["cpu", "cuda"]) {
    sh(
      "node",
      [path.join(SCRIPTS, "bundle-linux.mjs"), `--variant=${variant}`, "--bundled"],
      { cwd: ROOT },
    );
    const bundleDir = path.join(BUILD, `bundle-linux-${variant}`);
    const archiveName = `base-runtime-linux-${variant}.tar.gz`;
    const archivePath = path.join(BUILD, archiveName);
    rmSync(archivePath, { force: true });

    const targets = variant === "cpu" ? ["python", "ort"] : ["python"];
    sh("tar", ["-czf", archivePath, "-C", bundleDir, ...targets]);

    entries[`linux-${variant}`] = {
      url: archiveName,
      sha512: await sha512File(archivePath),
      size: statSync(archivePath).size,
    };
    console.log(
      `Linux ${variant} base runtime ready: ${(entries[`linux-${variant}`].size / 1024 / 1024).toFixed(0)} MB`,
    );
  }

  writeFileSync(
    path.join(BUILD, "base-runtime-linux.json"),
    JSON.stringify({ version, platforms: entries }, null, 2),
  );
}

function mergeManifest() {
  console.log("=== Merging base runtime manifest ===");
  mkdirSync(BUILD, { recursive: true });
  const version = computeBaseRuntimeVersion();
  const platforms = {};

  for (const file of ["base-runtime-win.json", "base-runtime-linux.json"]) {
    const p = path.join(BUILD, file);
    if (!existsSync(p)) continue;
    const data = JSON.parse(readFileSync(p, "utf-8"));
    Object.assign(platforms, data.platforms || {});
  }

  const manifest = {
    version,
    platforms,
    updatedAt: new Date().toISOString(),
  };
  writeFileSync(
    path.join(BUILD, "base-runtime.json"),
    JSON.stringify(manifest, null, 2),
  );
  console.log(`Unified base manifest written (${version})`);
}

async function main() {
  if (process.argv.includes("--merge-manifest")) {
    mergeManifest();
    return;
  }
  const platformArg = process.argv.find((a) => a.startsWith("--platform="));
  const platform = platformArg ? platformArg.split("=")[1] : process.platform;
  if (platform === "win32") await buildWindows();
  else if (platform === "linux") await buildLinux();
  else throw new Error(`Unsupported platform: ${platform}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
