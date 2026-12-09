import { Client } from "@xhayper/discord-rpc";
import { app } from "electron";
import { IPC } from "../../shared/bridge";
import { handle, send } from "../core/ipc";
import { getWindow } from "../core/window";
import { log } from "../core/logger";

const CLIENT_ID = "1578981775965683806";
type PresenceMode = "general" | "detailed";
type Status = "disabled" | "connecting" | "connected" | "offline";
interface Context { project?: string; file?: string; activity?: string }
let enabled = false;
let mode: PresenceMode = "general";
let status: Status = "disabled";
let lastConnected: number | null = null;
let context: Context = {};
let client: Client | null = null;
let connecting = false;
let startedAt: number | null = null;

function publish(): void {
  send(getWindow(), IPC.discordStatus, { status, lastConnected, mode });
}
function setStatus(next: Status): void { status = next; publish(); }
function updateActivity(): void {
  if (status !== "connected" || !client?.user) return;
  const activity = context.activity === "Translating"
    ? "Translating manga"
    : context.activity === "Editing"
      ? "Editing manga pages"
      : "Working in Lumina";
  const details = mode === "detailed" ? context.project || "Working in Lumina" : activity;
  const state = mode === "detailed"
    ? [context.file, context.activity === "Translating" ? "Translating manga" : context.activity ? "Editing manga pages" : undefined].filter(Boolean).join(" · ")
    : undefined;
  void client.user.setActivity({ name: "Lumina", details, state, startTimestamp: startedAt ?? undefined }).catch((error) => log.warn(`Discord activity update failed: ${error}`, "discord"));
}
async function connect(): Promise<void> {
  if (!enabled || connecting || status === "connected") return;
  connecting = true;
  setStatus("connecting");
  const next = new Client({ clientId: CLIENT_ID });
  client = next;
  try {
    next.on("ready", () => {
      if (client !== next || !enabled) return;
      lastConnected = Date.now();
      startedAt = lastConnected;
      setStatus("connected");
      updateActivity();
    });
    next.on("disconnected", () => {
      if (client !== next || !enabled) return;
      client = null;
      connecting = false;
      startedAt = null;
      setStatus("offline");
    });
    await next.login();
    if (client === next) connecting = false;
  } catch (error) {
    if (client !== next) return;
    connecting = false;
    log.warn(`Discord connection failed: ${error}`, "discord");
    if (client) { const old = client; client = null; void old.destroy().catch(() => {}); }
    if (!enabled) return;
    startedAt = null;
    setStatus("offline");
  }
}
async function disable(): Promise<void> {
  enabled = false;
  const old = client;
  client = null;
  connecting = false;
  if (old) await old.destroy().catch(() => {});
  startedAt = null;
  setStatus("disabled");
}

export function registerDiscordPresence(): void {
  handle(IPC.discordConfigure, async (_event, config: { enabled: boolean; mode: PresenceMode }) => {
    mode = config.mode === "detailed" ? "detailed" : "general";
    enabled = Boolean(config.enabled);
    if (enabled) {
      if (status === "disabled") await connect();
    } else await disable();
    updateActivity();
  });
  handle(IPC.discordReconnect, async () => {
    if (!enabled) return;
    if (client) { const old = client; client = null; await old.destroy().catch(() => {}); }
    startedAt = null;
    status = "offline";
    await connect();
  });
  handle(IPC.discordContext, (_event, next: Context) => {
    context = {
      project: typeof next?.project === "string" ? next.project.slice(0, 120) : undefined,
      file: typeof next?.file === "string" ? next.file.split(/[\\/]/).pop()?.slice(0, 120) : undefined,
      activity: typeof next?.activity === "string" ? next.activity.slice(0, 80) : undefined,
    };
    updateActivity();
  });
  app.on("before-quit", () => { void disable(); });
}
