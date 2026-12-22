import { rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildSync } from "esbuild";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const stylesDir = path.join(ROOT, "dist", "renderer", "styles");

/** Build renderer styles into one stylesheet, preserving import order. */
export function buildStyles() {
  rmSync(stylesDir, { recursive: true, force: true });
  buildSync({
    entryPoints: [path.join(ROOT, "src", "renderer", "styles", "app.css")],
    bundle: true,
    outfile: path.join(stylesDir, "app.css"),
    logLevel: "warning",
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  buildStyles();
}
