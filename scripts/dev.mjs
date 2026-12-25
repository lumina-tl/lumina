/**
 * Dev runner — launches Electron with platform-specific flags.
 *
 * Reads .env before spawning Electron so flags like --no-sandbox can be
 * passed on the CLI (Chromium ignores no-sandbox if appended inside main.js).
 * Pass `--watch` (used by `npm run dev`) for incremental esbuild watching,
 * CSS hot-swap, renderer live-reload, and main/preload auto-restart.
 */
import { spawn } from "child_process";
import fs from "fs";
import path from "path";
import electron from "electron";
import { fileURLToPath } from "url";
import { buildStyles } from "./build-styles.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const rawArgs = process.argv.slice(2);
const WATCH = rawArgs.includes("--watch");
const passthroughArgs = rawArgs.filter((a) => a !== "--watch");

// Load .env before Electron boots
const envFile = path.join(ROOT, ".env");
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, "utf-8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = val;
  }
}

const electronArgs = [];
if (process.platform === "linux" && process.env.LUMINA_NO_SANDBOX === "1") {
  electronArgs.push("--no-sandbox");
}
electronArgs.push(path.join(ROOT, "dist", "main", "main.js"), ...passthroughArgs);

if (!WATCH) {
  const child = spawn(electron, electronArgs, { stdio: "inherit" });
  child.on("close", (code) => process.exit(code ?? 0));
} else {
  const esbuild = await import("esbuild");
  const SRC_RENDERER = path.join(ROOT, "src", "renderer");
  const DST_RENDERER = path.join(ROOT, "dist", "renderer");

  function copyRendererAssets(which = "all") {
    fs.mkdirSync(DST_RENDERER, { recursive: true });
    if (which === "all" || which === "html") {
      fs.cpSync(
        path.join(SRC_RENDERER, "index.html"),
        path.join(DST_RENDERER, "index.html"),
      );
    }
    if (which === "all" || which === "styles") {
      try {
        buildStyles();
      } catch (error) {
        console.error("[dev] Failed to build renderer styles:", error);
      }
    }
    if (which === "all" || which === "i18n") {
      fs.cpSync(
        path.join(SRC_RENDERER, "i18n"),
        path.join(DST_RENDERER, "i18n"),
        { recursive: true },
      );
    }
  }

  let child = null;
  let restarting = false;
  let restartTimer = null;

  function startElectron() {
    child = spawn(electron, electronArgs, {
      stdio: "inherit",
      env: { ...process.env, LUMINA_DEV_WATCH: "1" },
    });
    child.on("close", (code) => {
      if (restarting) return;
      cleanup().finally(() => process.exit(code ?? 0));
    });
  }

  function scheduleRestart(label) {
    if (restartTimer) clearTimeout(restartTimer);
    restartTimer = setTimeout(() => {
      restartTimer = null;
      console.log(`[dev] ${label} rebuilt — restarting Electron`);
      if (!child || child.exitCode !== null) {
        startElectron();
        return;
      }
      restarting = true;
      child.once("close", () => {
        restarting = false;
        startElectron();
      });
      child.kill();
    }, 120);
  }

  function onRebuildPlugin(name, onInitial, onRebuild) {
    let initial = true;
    return {
      name: `dev-watch-${name}`,
      setup(build) {
        build.onEnd((result) => {
          if (initial) {
            initial = false;
            onInitial(result);
            return;
          }
          if (result.errors.length > 0) return;
          onRebuild();
        });
      },
    };
  }

  copyRendererAssets("all");

  function deferred() {
    let resolve;
    const promise = new Promise((r) => {
      resolve = r;
    });
    return { promise, resolve };
  }
  const mainReady = deferred();
  const preloadReady = deferred();
  const rendererReady = deferred();

  const mainCtx = await esbuild.context({
    entryPoints: [path.join(ROOT, "src", "main", "main.ts")],
    bundle: true,
    platform: "node",
    format: "esm",
    external: ["electron", "electron-updater", "@xhayper/discord-rpc"],
    outfile: path.join(ROOT, "dist", "main", "main.js"),
    plugins: [
      onRebuildPlugin(
        "main",
        () => mainReady.resolve(),
        () => scheduleRestart("main"),
      ),
    ],
  });

  const preloadCtx = await esbuild.context({
    entryPoints: [path.join(ROOT, "src", "preload.ts")],
    bundle: true,
    platform: "node",
    format: "cjs",
    external: ["electron"],
    outfile: path.join(ROOT, "dist", "preload", "preload.cjs"),
    plugins: [
      onRebuildPlugin(
        "preload",
        () => preloadReady.resolve(),
        () => scheduleRestart("preload"),
      ),
    ],
  });

  const mcpCtx = await esbuild.context({
    entryPoints: [path.join(ROOT, "src", "mcp", "bridge.ts")],
    bundle: true,
    platform: "node",
    format: "esm",
    outfile: path.join(ROOT, "dist", "mcp", "bridge.mjs"),
  });

  const rendererCtx = await esbuild.context({
    entryPoints: [path.join(ROOT, "src", "renderer", "renderer.ts")],
    bundle: true,
    outfile: path.join(DST_RENDERER, "bundle.js"),
    format: "iife",
    target: "es2022",
    loader: { ".html": "text", ".md": "text" },
    plugins: [
      onRebuildPlugin(
        "renderer",
        () => rendererReady.resolve(),
        () => {
          console.log("[dev] renderer rebuilt — reloading window");
        },
      ),
    ],
  });

  await Promise.all([mainCtx.watch(), preloadCtx.watch(), rendererCtx.watch(), mcpCtx.watch()]);
  await Promise.all([
    mainReady.promise,
    preloadReady.promise,
    rendererReady.promise,
  ]);

  const watchers = [];
  let assetTimer = null;
  const pendingAssets = new Set();
  function watchAsset(target, kind) {
    const w = fs.watch(target, { recursive: fs.statSync(target).isDirectory() }, () => {
      pendingAssets.add(kind);
      if (assetTimer) clearTimeout(assetTimer);
      assetTimer = setTimeout(() => {
        assetTimer = null;
        for (const k of pendingAssets) copyRendererAssets(k);
        console.log(`[dev] updated ${[...pendingAssets].join(", ")}`);
        pendingAssets.clear();
      }, 60);
    });
    watchers.push(w);
  }
  watchAsset(path.join(SRC_RENDERER, "styles"), "styles");
  watchAsset(path.join(SRC_RENDERER, "index.html"), "html");
  watchAsset(path.join(SRC_RENDERER, "i18n"), "i18n");

  async function cleanup() {
    for (const w of watchers) w.close();
    await Promise.allSettled([
      mainCtx.dispose(),
      preloadCtx.dispose(),
      rendererCtx.dispose(),
      mcpCtx.dispose(),
    ]);
  }

  process.on("SIGINT", () => {
    if (child && child.exitCode === null) child.kill();
    cleanup().finally(() => process.exit(0));
  });

  console.log("[dev] watch mode active (CSS hot-swap, renderer live-reload, main auto-restart)");
  startElectron();
}
