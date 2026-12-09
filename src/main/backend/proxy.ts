/** API proxy — forwards renderer apiPost to backend. */
import { IPC } from "../../shared/bridge";
import { apiPost, apiPostStream } from "./client";
import { log } from "../core/logger";
import { handle, send, windowFromEvent } from "../core/ipc";
import { getSecret } from "../system/secrets";

export function registerApiHandlers(): void {
  handle(IPC.apiPost, async (_e, endpoint: string, body: unknown) => {
    try {
      if (endpoint === "/generative-fill" && body && typeof body === "object") {
        const request = body as Record<string, unknown>;
        const cloud = request.cloud as { mode?: string; provider?: string } | undefined;
        if (cloud?.mode === "cloud") {
          if (cloud.provider !== "cloudflare") {
            return { error: true, message: "Unsupported cloud generative-fill provider." };
          }
          return await apiPost(endpoint, {
            ...request,
            cloud: {
              mode: "cloud",
              provider: "cloudflare",
              accountId: getSecret("generative-fill.cloudflare.account-id"),
              apiToken: getSecret("generative-fill.cloudflare.api-token"),
            },
          });
        }
      }
      return await apiPost(endpoint, body);
    } catch (err) {
      log.error(`API proxy POST ${endpoint} failed: ${err instanceof Error ? err.message : String(err)}`, "backend");
      return { error: true, message: String(err) };
    }
  });

  handle(
    IPC.apiPostStream,
    async (
      event,
      endpoint: string,
      body: unknown,
      streamId?: string,
    ) => {
      const win = windowFromEvent(event) ?? null;
      try {
        return await apiPostStream(endpoint, body, (chunk) => {
          if (win && streamId) {
            send(win, `stream-progress:${streamId}`, chunk);
          }
        });
      } catch (err) {
        return { error: true, message: String(err), detail: String(err) };
      }
    },
  );
}
