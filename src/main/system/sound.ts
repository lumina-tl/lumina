/** Windows system notification sounds. */
import { execFile } from "child_process";
import { IPC } from "../../shared/bridge";
import { handle } from "../core/ipc";
import { log } from "../core/logger";

export function registerSoundHandler(): void {
  handle(IPC.notificationSound, (_event, kind: "success" | "error") => {
    if (kind !== "success" && kind !== "error") {
      throw new Error("Unsupported notification sound");
    }
    if (process.platform !== "win32") return;

    const sound = kind === "error" ? "Hand" : "Asterisk";
    return new Promise<void>((resolve) => {
      execFile(
        "powershell.exe",
        [
          "-NoProfile",
          "-NonInteractive",
          "-Command",
          `[System.Media.SystemSounds]::${sound}.Play()`,
        ],
        { windowsHide: true, timeout: 5000 },
        (error) => {
          if (error) log.error(`Could not play ${kind} notification sound: ${error.message}`);
          resolve();
        },
      );
    });
  });
}
