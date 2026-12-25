import { describe, expect, it } from "vitest";
import { mcpTab } from "../renderer/lib/settings/mcp";

describe("MCP client config paths", () => {
  it("serializes Windows paths once for TOML and JSON clients", () => {
    const configs = mcpTab.configs({ command: "C:\\Program Files\\Lumina\\Lumina.exe", bridge: "C:\\Users\\A\\AppData\\Roaming\\Lumina\\bridge.mjs", connection: "C:\\Users\\A\\AppData\\Roaming\\Lumina\\connection.json" });
    expect(configs[0][1]).toContain(`args = [${JSON.stringify("C:\\Users\\A\\AppData\\Roaming\\Lumina\\bridge.mjs")}]`);
    expect(configs[0][1]).toContain(`ELECTRON_RUN_AS_NODE = "1", LUMINA_MCP_CONNECTION = ${JSON.stringify("C:\\Users\\A\\AppData\\Roaming\\Lumina\\connection.json")}`);
    expect(configs[0][1]).toContain(`LUMINA_MCP_CONNECTION = ${JSON.stringify("C:\\Users\\A\\AppData\\Roaming\\Lumina\\connection.json")}`);
    expect(configs[1][1]).toContain(JSON.stringify("C:\\Users\\A\\AppData\\Roaming\\Lumina\\bridge.mjs"));
  });
});
