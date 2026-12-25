import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { once } from "node:events";
import net from "node:net";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lumina-mcp-smoke-"));
const address = process.platform === "win32" ? `\\\\.\\pipe\\lumina-smoke-${process.pid}` : path.join(dir, "s.sock");
const config = path.join(dir, "connection.json");
fs.writeFileSync(config, JSON.stringify({ address, token: "test-token" }));
const app = net.createServer((socket) => {
  let buffer = ""; let authenticated = false;
  socket.on("data", (chunk) => {
    buffer += chunk.toString();
    for (let end; (end = buffer.indexOf("\n")) >= 0;) {
      const line = buffer.slice(0, end); buffer = buffer.slice(end + 1);
      const message = JSON.parse(line);
      if (!authenticated) { if (message.token !== "test-token") { socket.destroy(); return; } authenticated = true; socket.write('{"ready":true}\n'); continue; }
      socket.write(JSON.stringify({ id: message.id, result: message.method === "view_page" ? { content: [{ type: "image", data: Buffer.from("png").toString("base64"), mimeType: "image/png" }] } : { ok: true } }) + "\n");
    }
  });
});
app.listen(address); await once(app, "listening");
const transport = new StdioClientTransport({ command: process.execPath, args: ["dist/mcp/bridge.mjs"], env: { ...process.env, LUMINA_MCP_CONNECTION: config } });
const client = new Client({ name: "smoke", version: "1.0.0" });
await client.connect(transport);
const { tools } = await client.listTools();
if (!tools.some((tool) => tool.name === "view_page")) throw new Error("view_page missing");
const call = await client.callTool({ name: "get_capabilities", arguments: {} });
if (call.isError) throw new Error("bridge returned closed-app error");
const image = await client.callTool({ name: "view_page", arguments: { page_id: "page-test", mode: "original" } });
if (!image.content.some((item) => item.type === "image")) throw new Error("view_page image block missing");
const closedTransport = new StdioClientTransport({ command: process.execPath, args: ["dist/mcp/bridge.mjs"], env: { ...process.env, LUMINA_MCP_CONNECTION: path.join(dir, "missing.json") } });
const closedClient = new Client({ name: "closed-smoke", version: "1.0.0" });
await closedClient.connect(closedTransport);
if (!(await closedClient.callTool({ name: "get_capabilities", arguments: {} })).isError) throw new Error("closed app call did not return isError");
await closedClient.close(); await closedTransport.close();
const wrong = net.createConnection(address); await once(wrong, "connect"); wrong.write('{"token":"wrong"}\n'); await once(wrong, "close");
await client.close(); await transport.close(); await new Promise((resolve) => app.close(resolve)); fs.rmSync(dir, { recursive: true, force: true });
console.log("protocol smoke passed: initialized, listed tools, called tool, authenticated socket, rejected wrong token");
