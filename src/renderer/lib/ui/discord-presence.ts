import * as storage from "../storage";
import { state } from "../state";
import { getSavePath } from "../project/dirty";
import { createIcons } from "./icons";

const enabledKey = "discord-presence-enabled";
const modeKey = "discord-presence-mode";
type PresenceStatus = "disabled" | "connecting" | "connected" | "offline";
const STATUS_LABELS: Record<PresenceStatus, string> = {
  disabled: "Disabled",
  connecting: "Connecting",
  connected: "Connected",
  offline: "Offline",
};
let current: { status: PresenceStatus; attempts: number; lastConnected: number | null; mode: "general" | "detailed" } = { status: "disabled", attempts: 0, lastConnected: null, mode: "general" };
let lastContext = "";

function syncContext(): void {
  const page = state.getActivePage();
  const projectPath = getSavePath();
  const project = projectPath?.split(/[\\/]/).pop() || undefined;
  const activity = state.isTranslating ? "Translating" : page ? "Editing" : undefined;
  const value = JSON.stringify([project, page?.fileName, activity]);
  if (value === lastContext) return;
  lastContext = value;
  void window.lumina.setDiscordContext({ project, file: page?.fileName, activity });
}
function render(): void {
  const button = document.getElementById("status-discord");
  if (!button) return;
  const icons: Record<PresenceStatus, string> = { disabled: "gamepad-2", connecting: "loader-circle", connected: "gamepad-2", offline: "gamepad-2" };
  button.dataset.status = current.status;
  button.title = `Discord: ${STATUS_LABELS[current.status]}`;
  button.setAttribute("aria-label", `Discord Rich Presence: ${current.status}`);
  button.innerHTML = `<i data-lucide="${icons[current.status]}" class="w-3.5 h-3.5${current.status === "connecting" ? " animate-spin" : ""}"></i>`;
  createIcons({ root: button });
}
function openDetails(): void {
  let modal = document.getElementById("discord-presence-modal");
  if (!modal) {
    modal = document.createElement("div");
    modal.id = "discord-presence-modal";
    modal.className = "discord-presence-popover";
    modal.setAttribute("role", "status");
    document.body.appendChild(modal);
    document.addEventListener("mousedown", (event) => {
      const target = event.target as Node;
      if (!modal?.contains(target) && !document.getElementById("status-discord")?.contains(target)) modal?.remove();
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") modal?.remove();
    });
  }
  const button = document.getElementById("status-discord");
  if (!button) return;
  const rect = button.getBoundingClientRect();
  const canToggleConnection = current.status === "connected" || current.status === "offline";
  const statusAction = current.status === "connected" ? "disconnect" : "reconnect";
  const statusLabel = canToggleConnection
    ? `<button id="discord-status-action" class="discord-presence-status-action" type="button">${STATUS_LABELS[current.status]}</button>`
    : `<strong data-status="${current.status}">${STATUS_LABELS[current.status]}</strong>`;
  modal.innerHTML = `<div class="discord-presence-head"><i data-lucide="${current.status === "connecting" ? "loader-circle" : "gamepad-2"}" class="w-3.5 h-3.5"></i><span>Discord Activity</span></div><div class="discord-presence-row"><span>Status</span>${statusLabel}</div><div class="discord-presence-row"><span>Mode</span><span>${current.mode === "general" ? "General" : "Detailed"}</span></div><div class="discord-presence-row"><span>Attempts</span><span>${current.attempts}/3</span></div><div class="discord-presence-row"><span>Last connected</span><span>${current.lastConnected ? new Date(current.lastConnected).toLocaleTimeString() : "Never"}</span></div>`;
  modal.style.left = `${Math.max(4, Math.min(rect.right - 220, window.innerWidth - 224))}px`;
  modal.style.top = `${Math.max(4, rect.top - 10 - Math.min(180, modal.offsetHeight))}px`;
  createIcons({ root: modal });
  modal.querySelector("#discord-status-action")?.addEventListener("click", () => {
    discordPresence.configure(statusAction === "reconnect", current.mode);
  });
}
export const discordPresence = {
  init(): void {
    document.getElementById("status-discord")?.addEventListener("click", openDetails);
    window.lumina.onDiscordStatus((status) => {
      current = status;
      render();
      if (document.getElementById("discord-presence-modal")) openDetails();
    });
    current.mode = storage.getItem(modeKey) === "detailed" ? "detailed" : "general";
    const enabled = storage.getItem(enabledKey) === "true";
    void window.lumina.configureDiscord(enabled, current.mode);
    syncContext();
    window.setInterval(syncContext, 2000);
    render();
  },
  configure(enabled: boolean, mode: "general" | "detailed"): void {
    current.mode = mode;
    storage.setItem(enabledKey, String(enabled));
    storage.setItem(modeKey, mode);
    void window.lumina.configureDiscord(enabled, mode);
    syncContext();
  },
};
