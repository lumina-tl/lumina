/** Runtime variant — detect cuda/dml/none. */
import { app } from "electron";
import fs from "fs";
import path from "path";

export function runtimeDir(): string {
  return path.join(app.getPath("userData"), "runtime");
}

export function baseDir(): string {
  return path.join(runtimeDir(), "base");
}

export function baseMarkerFile(): string {
  return path.join(runtimeDir(), "base-runtime.json");
}

export function cudaDir(): string {
  return path.join(runtimeDir(), "cuda");
}

export function markerFile(): string {
  return path.join(runtimeDir(), "cuda-runtime.json");
}

export interface RuntimeMarker {
  version: string;
  sha512: string;
  size: number;
}

function readJsonMarker(file: string): RuntimeMarker | null {
  try {
    if (!fs.existsSync(file)) return null;
    return JSON.parse(fs.readFileSync(file, "utf-8")) as RuntimeMarker;
  } catch {
    return null;
  }
}

export function readBaseMarker(): RuntimeMarker | null {
  return readJsonMarker(baseMarkerFile());
}

export function readMarker(): RuntimeMarker | null {
  return readJsonMarker(markerFile());
}

export function pythonExecutable(pyRoot: string): string {
  return process.platform === "win32"
    ? path.join(pyRoot, "python.exe")
    : path.join(pyRoot, "bin", "python3");
}

export function hasBundledPython(): boolean {
  return fs.existsSync(pythonExecutable(path.join(process.resourcesPath, "python")));
}

export function activePythonRoot(): string {
  if (hasBundledPython()) {
    return path.join(process.resourcesPath, "python");
  }
  return path.join(baseDir(), "python");
}

export function installerVariant(): string {
  const res = process.resourcesPath;
  const has = (d: string) => fs.existsSync(path.join(d, "onnxruntime"));
  if (has(path.join(res, "ort", "cuda"))) return "cuda";
  if (has(path.join(res, "ort", "dml"))) return "dml";
  if (has(path.join(res, "ort", "cpu"))) return "cpu";
  try {
    const manifest = JSON.parse(
      fs.readFileSync(path.join(res, "manifest.json"), "utf-8"),
    ) as { variant?: string };
    if (
      manifest?.variant === "cuda" ||
      manifest?.variant === "dml" ||
      manifest?.variant === "cpu"
    ) {
      return manifest.variant;
    }
  } catch {
    /* no manifest */
  }
  return "none";
}

export function activeOrtDir(): string | null {
  const has = (d: string) => fs.existsSync(path.join(d, "onnxruntime"));
  const res = process.resourcesPath;
  const userCuda = cudaDir();
  const variant = installerVariant();
  const bundledCuda = path.join(res, "ort", "cuda");
  const bundledDml = path.join(res, "ort", "dml");
  const bundledCpu = path.join(res, "ort", "cpu");

  // A CUDA runtime left in user data must not override the provider bundled
  // with the currently installed app (for example after switching to DML).
  if (variant === "dml") {
    if (has(bundledDml)) return bundledDml;
    const userDml = path.join(baseDir(), "ort", "dml");
    return has(userDml) ? userDml : null;
  }
  if (variant === "cpu") {
    if (has(bundledCpu)) return bundledCpu;
    const userCpu = path.join(baseDir(), "ort", "cpu");
    return has(userCpu) ? userCpu : null;
  }
  if (variant === "cuda") {
    if (has(userCuda)) return userCuda;
    if (has(bundledCuda)) return bundledCuda;
    return null;
  }

  if (has(userCuda)) return userCuda;
  if (has(bundledCuda)) return bundledCuda;
  if (has(bundledDml)) return bundledDml;
  if (has(bundledCpu)) return bundledCpu;
  return null;
}

/** Get path of ONNX Runtime native library in a capi folder if it exists. */
export function getOrtNativeLibPath(baseDir: string): string | null {
  const capi = path.join(baseDir, "onnxruntime", "capi");
  if (process.platform === "win32") {
    const p = path.join(capi, "onnxruntime.dll");
    return fs.existsSync(p) ? p : null;
  }
  if (!fs.existsSync(capi)) return null;
  const match = fs
    .readdirSync(capi)
    .find((f) => f.startsWith("libonnxruntime") && f.includes(".so"));
  return match ? path.join(capi, match) : null;
}

/** Check whether an ONNX Runtime native library exists in a capi folder. */
export function hasOrtNativeLib(baseDir: string): boolean {
  return getOrtNativeLibPath(baseDir) !== null;
}

export function isBaseRuntimeReady(): boolean {
  if (hasBundledPython()) return true;
  if (!fs.existsSync(pythonExecutable(path.join(baseDir(), "python")))) {
    return false;
  }
  const variant = installerVariant();
  if (variant === "dml" || variant === "cpu") {
    return hasOrtNativeLib(path.join(baseDir(), "ort", variant));
  }
  return true;
}

export function isCudaRuntimeReady(): boolean {
  if (installerVariant() !== "cuda") return true;
  const res = process.resourcesPath;
  if (hasOrtNativeLib(path.join(res, "ort", "cuda"))) {
    return true;
  }
  const m = readMarker();
  if (!m) return false;
  return hasOrtNativeLib(cudaDir());
}
