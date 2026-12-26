import { app, BrowserWindow, ipcMain } from "electron";
import crypto from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import * as z from "zod/v4";
import { IPC } from "../../shared/bridge";
import { MCP_TOOL_NAMES } from "../../shared/mcp/tools";
import { getSecret } from "../system/secrets";
import { RequestRegistry } from "./request-registry";

const MAX_MESSAGE = 1024 * 1024;
let server: net.Server | null = null;
let token = "";
let address = "";
let sequence = 0;
const pending = new RequestRegistry<unknown>();
type Lease = { id: string; socket: net.Socket; generation: number; epoch?: number; jobId?: string; released?: boolean };
let onBridgeDisconnect: ((lease: { leaseId: string; epoch?: number }) => void) | null = null;
let currentLease: Lease | null = null;
let leaseGeneration = 0;
let latestOwnedGeneration = 0;
const sockets = new Set<net.Socket>();

function connectionPath(): string {
  return path.join(app.getPath("userData"), "mcp", "connection.json");
}

function emitRequest(window: BrowserWindow, owner: object, method: string, args: unknown, leaseId?: string): Promise<unknown> {
  const id = String(++sequence);
  return new Promise((resolve) => {
    const timeout = setTimeout(() => { pending.resolve(id, { error: "Renderer request timed out" }); }, 30000);
    pending.add(id, owner, (value) => { clearTimeout(timeout); resolve(value); });
    window.webContents.send(IPC.mcpRequest, { id, method, args, leaseId });
  });
}

export function registerMcpHandlers(window: BrowserWindow): void {
  currentLease = null;
  onBridgeDisconnect = (lease) => window.webContents.send(IPC.mcpBridgeDisconnected, lease);
  ipcMain.handle(IPC.mcpReadiness, (_event, provider: string) => ({
    cloudflare: !!getSecret("generative-fill.cloudflare.account-id") && !!getSecret("generative-fill.cloudflare.api-token"),
    translation: !!getSecret(({ custom: "llmApiKey", openrouter: "openrouterApiKey", grok: "grokApiKey", gemini: "geminiApiKey" } as const)[provider as "custom" | "openrouter" | "grok" | "gemini"]),
  }));
  ipcMain.handle(IPC.mcpClientConfigs, () => {
    const bridge = path.join(path.dirname(connectionPath()), "bridge.mjs");
    const command = process.env.APPIMAGE || process.execPath;
    return { command, bridge, connection: connectionPath() };
  });
  ipcMain.handle(IPC.mcpSetEnabled, async (_event, enabled: boolean) => {
    if (!enabled) { await stopMcpServer(); return { enabled: false }; }
    if (server) return { enabled: true, address };
    const dir = path.dirname(connectionPath());
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const packagedBridge = app.isPackaged ? path.join(process.resourcesPath, "mcp", "bridge.mjs") : path.join(process.cwd(), "dist", "mcp", "bridge.mjs");
    const stableBridge = path.join(dir, "bridge.mjs");
    if (fs.existsSync(packagedBridge)) { const tmp = stableBridge + ".tmp"; fs.copyFileSync(packagedBridge, tmp); fs.renameSync(tmp, stableBridge); }
    token = crypto.randomBytes(32).toString("hex");
    address = process.platform === "win32"
      ? `\\\\.\\pipe\\lumina-mcp-${crypto.createHash("sha256").update(app.getPath("userData")).digest("hex").slice(0, 24)}`
      : path.join(dir, "server.sock");
    if (process.platform !== "win32" && address.length > 100) address = path.join(app.getPath("temp"), `lumina-mcp-${crypto.createHash("sha256").update(app.getPath("userData")).digest("hex").slice(0, 24)}.sock`);
    if (process.platform !== "win32" && fs.existsSync(address)) fs.unlinkSync(address);
    server = net.createServer((socket) => {
      sockets.add(socket);
      socket.setEncoding("utf8");
      let buffer = "";
      let authenticated = false;
      let lease: Lease | null = null;
      let released = false;
      socket.on("data", (chunk) => {
        buffer += chunk;
        if (buffer.length > MAX_MESSAGE) { socket.destroy(); return; }
        let end;
        while ((end = buffer.indexOf("\n")) >= 0) {
          const line = buffer.slice(0, end); buffer = buffer.slice(end + 1);
          try {
            const message = JSON.parse(line) as { token?: string; id?: string; method?: string; args?: unknown; leaseId?: string; release?: boolean };
            if (!authenticated) {
              if (message.token !== token) { socket.destroy(); return; }
              authenticated = true;
              socket.write(JSON.stringify({ ready: true }) + "\n");
              continue;
            }
            if (message.release === true && lease && message.leaseId === lease.id) { released = true; if (currentLease === lease) currentLease = null; continue; }
            if (!message.id || !message.method) continue;
            const parsed = z.object({ id: z.string().min(1), method: z.enum(MCP_TOOL_NAMES), args: z.unknown() }).safeParse(message);
            if (!parsed.success) { socket.destroy(); return; }
            if (parsed.data.method === "end_chapter" && (!currentLease || currentLease.id !== message.leaseId)) {
              socket.write(JSON.stringify({ id: message.id, result: { error: "session lease mismatch" } }) + "\n");
              continue;
            }
            const leaseId = message.leaseId;
            if (parsed.data.method === "start_chapter") {
              if (typeof leaseId !== "string" || !leaseId) { socket.destroy(); return; }
              lease = { id: leaseId, socket, generation: ++leaseGeneration };
              if (lease.generation > latestOwnedGeneration) currentLease = lease;
            }
            const requestLease = lease;
            const owner = requestLease ?? socket;
            void emitRequest(window, owner, parsed.data.method, parsed.data.args, leaseId).then((result) => {
              if (parsed.data.method === "start_chapter" && requestLease && result && typeof result === "object" && "job_id" in result && typeof result.job_id === "string" && !("lease_owned" in result && result.lease_owned === false)) {
                requestLease.jobId = result.job_id;
                if (requestLease.generation > latestOwnedGeneration) { latestOwnedGeneration = requestLease.generation; currentLease = requestLease; }
                if (socket.destroyed && currentLease === requestLease) { currentLease = null; onBridgeDisconnect?.({ leaseId: requestLease.id }); }
              }
              if (parsed.data.method === "get_job" && currentLease && currentLease.id === leaseId && parsed.data.args && typeof parsed.data.args === "object" && "job_id" in parsed.data.args && parsed.data.args.job_id === currentLease.jobId && result && typeof result === "object" && "result" in result && result.result && typeof result.result === "object" && "session_epoch" in result.result && typeof result.result.session_epoch === "number") currentLease.epoch = result.result.session_epoch;
              if (parsed.data.method === "get_job" && currentLease && currentLease.id === leaseId && parsed.data.args && typeof parsed.data.args === "object" && "job_id" in parsed.data.args && parsed.data.args.job_id === currentLease.jobId && result && typeof result === "object" && "status" in result && result.status === "failed") { currentLease.socket.end(); currentLease = null; }
              if (parsed.data.method === "end_chapter" && currentLease && currentLease.id === leaseId && result && typeof result === "object" && !("error" in result)) { currentLease.socket.end(); currentLease = null; }
              if (!socket.destroyed) socket.write(JSON.stringify({ id: message.id, result }) + "\n");
            });
          } catch { socket.destroy(); return; }
        }
      });
      socket.on("error", () => socket.destroy());
      socket.on("close", () => {
        sockets.delete(socket);
        if (lease && currentLease === lease) { currentLease = null; if (!released && !lease.released) onBridgeDisconnect?.({ leaseId: lease.id, epoch: lease.epoch }); }
        pending.cancelOwner(socket, { error: "Bridge disconnected" });
      });
    });
    await new Promise<void>((resolve, reject) => { server?.once("error", reject); server?.listen(address, resolve); });
    const connectionTmp = connectionPath() + ".tmp";
    fs.writeFileSync(connectionTmp, JSON.stringify({ address, token }), { mode: 0o600 });
    if (process.platform !== "win32") fs.chmodSync(connectionTmp, 0o600);
    fs.renameSync(connectionTmp, connectionPath());
    if (process.platform !== "win32") fs.chmodSync(address, 0o600);
    return { enabled: true, address };
  });
  ipcMain.handle(IPC.mcpReleaseLease, (_event, leaseId: string) => {
    const lease = currentLease;
    if (!lease || lease.id !== leaseId) return false;
    currentLease = null;
    lease.released = true;
    pending.cancelOwner(lease, { error: "MCP session released" });
    lease.socket.destroy();
    return true;
  });
  ipcMain.handle(IPC.mcpRespond, (_event, payload: { id: string; result: unknown }) => {
    pending.resolve(payload.id, payload.result);
  });
}

export async function stopMcpServer(): Promise<void> {
  const current = server; server = null; token = ""; address = "";
  pending.cancelAll({ error: "MCP disabled" });
  for (const socket of sockets) socket.destroy();
  if (current) await new Promise<void>((resolve) => current.close(() => resolve()));
  try { fs.unlinkSync(connectionPath()); } catch { /* absent */ }
}
