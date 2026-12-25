import * as i18n from "../i18n";

export const mcpTab = {
  build(pane: HTMLElement): void {
    pane.innerHTML = `<section class="settings-section"><h3 class="settings-section-title" data-i18n="settings.mcpTitle"></h3><p class="text-[0.7rem] text-text-muted mb-2" data-i18n="settings.mcpDesc"></p><label><input id="mcp-enabled" type="checkbox"> <span data-i18n="settings.mcpEnable"></span></label><p id="mcp-status" role="status"></p><div id="mcp-configs"></div></section>`;
    const checkbox = pane.querySelector<HTMLInputElement>("#mcp-enabled")!;
    checkbox.checked = window.lumina.getSettingsSync()["mcp-enabled"] === "true";
    void window.lumina.setMcpEnabled(checkbox.checked);
    checkbox.addEventListener("change", () => {
      void window.lumina.setMcpEnabled(checkbox.checked).then(() => window.lumina.setSetting("mcp-enabled", String(checkbox.checked))).then(() => this.refresh());
    });
    const configs = pane.querySelector<HTMLElement>("#mcp-configs")!;
    void window.lumina.getMcpClientConfigs().then((paths) => {
      for (const [label, text] of this.configs(paths)) {
        const button = document.createElement("button"); button.className = "btn btn-secondary"; button.textContent = i18n.t("settings.mcpCopy", { client: label });
        button.addEventListener("click", () => { void navigator.clipboard.writeText(text); }); configs.appendChild(button);
      }
    });
  },
  configs(paths: { command: string; bridge: string; connection: string }): Array<[string, string]> {
    const escapedBridge = paths.bridge.replace(/\\/g, "\\\\");
    const escapedConnection = paths.connection.replace(/\\/g, "\\\\");
    const env = { ELECTRON_RUN_AS_NODE: "1", LUMINA_MCP_CONNECTION: paths.connection };
    const command = JSON.stringify({ command: paths.command, args: [paths.bridge], env });
    return [["Codex", `[mcp_servers.lumina]\ncommand = ${JSON.stringify(paths.command)}\nargs = [${JSON.stringify(escapedBridge)}]\nenv = { ELECTRON_RUN_AS_NODE = "1", LUMINA_MCP_CONNECTION = ${JSON.stringify(escapedConnection)} }\ntool_timeout_sec = 300\nstartup_timeout_sec = 30`], ["Antigravity", `{"mcpServers":{"lumina":${command}}}`], ["Claude Desktop", `{"mcpServers":{"lumina":${command}}}`], ["Claude Code", `claude mcp add --transport stdio lumina -- ${JSON.stringify(paths.command)} ${JSON.stringify(paths.bridge)} --env ELECTRON_RUN_AS_NODE=1 --env LUMINA_MCP_CONNECTION=${JSON.stringify(paths.connection)}`]];
  },
  refresh(): void {
    const status = document.getElementById("mcp-status");
    if (status) status.textContent = window.lumina.getSettingsSync()["mcp-enabled"] === "true" ? i18n.t("settings.mcpEnabled") : i18n.t("settings.mcpDisabled");
  },
};
