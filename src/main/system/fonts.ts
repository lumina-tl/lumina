/** Fonts — scan system fonts. */
import fs from "fs";
import path from "path";
import { app } from "electron";
import { IPC } from "../../shared/bridge";
import type { FontInfo } from "../../shared/bridge";
import { handle } from "../core/ipc";

export function getUserFontsDir(): string {
  const dir = path.join(app.getPath("userData"), "fonts");
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

function readMeta(
  buf: Buffer,
  numTables: number,
  dirOffset: number,
): { weight: number; italic: boolean } {
  let weight = 400;
  let italic = false;
  for (let i = 0; i < numTables; i++) {
    const off = dirOffset + i * 16;
    if (buf.slice(off, off + 4).toString() === "OS/2") {
      const tableOff = buf.readUInt32BE(off + 8);
      weight = buf.readUInt16BE(tableOff + 4);
      italic = (buf.readUInt16BE(tableOff + 62) & 1) === 1;
      break;
    }
  }
  return { weight, italic };
}

/** Read a record from the OpenType `name` table (e.g. 1 = Family, 6 = PostScript). */
function readNameRecord(
  buf: Buffer,
  numTables: number,
  dirOffset: number,
  nameId: number,
): string | null {
  for (let i = 0; i < numTables; i++) {
    const off = dirOffset + i * 16;
    if (off + 12 > buf.length) break;
    if (buf.subarray(off, off + 4).toString() !== "name") continue;
    const nameOff = buf.readUInt32BE(off + 8);
    if (nameOff + 6 > buf.length) return null;
    const count = buf.readUInt16BE(nameOff + 2);
    const strOff = nameOff + buf.readUInt16BE(nameOff + 4);
    for (let j = 0; j < count; j++) {
      const rec = nameOff + 6 + j * 12;
      if (rec + 12 > buf.length) break;
      if (buf.readUInt16BE(rec + 6) !== nameId) continue;
      const len = buf.readUInt16BE(rec + 8);
      const o = buf.readUInt16BE(rec + 10);
      if (strOff + o + len > buf.length) continue;
      const platform = buf.readUInt16BE(rec);
      const raw = buf.subarray(strOff + o, strOff + o + len);
      if (platform === 3 || platform === 0) {
        if (len % 2 !== 0) continue;
        return Buffer.from(raw).swap16().toString("utf16le");
      }
      return raw.toString("latin1");
    }
    break;
  }
  return null;
}

function fontDirs(): string[] {
  const dirs: string[] = [];
  if (process.platform === "win32") {
    dirs.push(path.join(process.env.WINDIR || "C:\\Windows", "Fonts"));
    const local = path.join(
      process.env.LOCALAPPDATA || "",
      "Microsoft",
      "Windows",
      "Fonts",
    );
    if (fs.existsSync(local)) dirs.push(local);
  } else if (process.platform === "darwin") {
    dirs.push("/Library/Fonts", "/System/Library/Fonts");
    if (process.env.HOME)
      dirs.push(path.join(process.env.HOME, "Library", "Fonts"));
  } else {
    dirs.push(
      "/usr/share/fonts",
      "/usr/local/share/fonts",
      "/run/host/fonts",
      "/run/current-system/sw/share/X11/fonts",
    );
    const xdgData =
      process.env.XDG_DATA_HOME ||
      (process.env.HOME ? path.join(process.env.HOME, ".local", "share") : "");
    if (xdgData) dirs.push(path.join(xdgData, "fonts"));
    if (process.env.HOME) dirs.push(path.join(process.env.HOME, ".fonts"));
  }
  const appFonts = getUserFontsDir();
  if (fs.existsSync(appFonts)) dirs.push(appFonts);
  return dirs;
}

export function scanFonts(dirs: string[] = fontDirs()): FontInfo[] {
  const fonts: FontInfo[] = [];
  const seen = new Set<string>();
  const validExts = new Set([".ttf", ".otf"]);
  const pushFile = (filePath: string, fallback: string) => {
    try {
      const buf = fs.readFileSync(filePath);
      let dirOffset = 12;
      if (buf.subarray(0, 4).toString() === "ttcf") {
        dirOffset = buf.readUInt32BE(12) + 12;
      }
      const numTables = buf.readUInt16BE(dirOffset - 8);
      const family = readNameRecord(buf, numTables, dirOffset, 1) || fallback;
      const meta = readMeta(buf, numTables, dirOffset);
      const psName = readNameRecord(buf, numTables, dirOffset, 6) || "";
      const key = `${family}|${meta.weight}|${meta.italic}`;
      if (!seen.has(key)) {
        seen.add(key);
        fonts.push({ family, path: filePath, ...meta, postScriptName: psName });
      }
    } catch {
      const key = `${fallback}|400|false`;
      if (!seen.has(key)) {
        seen.add(key);
        fonts.push({
          family: fallback,
          path: filePath,
          weight: 400,
          italic: false,
          postScriptName: "",
        });
      }
    }
  };
  const visitedDirs = new Set<string>();
  const stack = [...dirs];
  while (stack.length > 0) {
    const dir = stack.pop()!;
    let realDir: string;
    try {
      realDir = fs.realpathSync(dir);
    } catch {
      continue;
    }
    if (visitedDirs.has(realDir)) continue;
    visitedDirs.add(realDir);

    let entries: import("fs").Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      let isDir = entry.isDirectory();
      let isFile = entry.isFile();
      if (!isDir && !isFile && entry.isSymbolicLink()) {
        try {
          const stat = fs.statSync(fullPath);
          isDir = stat.isDirectory();
          isFile = stat.isFile();
        } catch {
          continue;
        }
      }
      if (isDir) {
        stack.push(fullPath);
      } else if (isFile) {
        if (!validExts.has(path.extname(entry.name).toLowerCase())) continue;
        pushFile(fullPath, entry.name.replace(/\.[^.]+$/, ""));
      }
    }
  }
  fonts.sort((a, b) => a.family.localeCompare(b.family));
  return fonts;
}

export function registerFontHandlers(): void {
  handle(IPC.getFonts, async () => scanFonts());
}
