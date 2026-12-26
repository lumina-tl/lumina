/** IPC channels — main/renderer contract. */
export const IPC = {
  // Image import
  importImage: "import-image",
  importImages: "import-images",
  importImageFolder: "import-image-folder",
  clipboardWriteLayer: "clipboard-write-layer",
  clipboardRead: "clipboard-read",
  discordConfigure: "discord-configure",
  discordReconnect: "discord-reconnect",
  discordContext: "discord-context",
  discordStatus: "discord-status",
  mcpSetEnabled: "mcp-set-enabled",
  mcpClientConfigs: "mcp-client-configs",
  mcpReadiness: "mcp-readiness",
  mcpRequest: "mcp-request",
  mcpRespond: "mcp-respond",
  mcpReleaseLease: "mcp-release-lease",
  mcpBridgeDisconnected: "mcp-bridge-disconnected",

  // Backend proxy
  apiPost: "api-post",
  setGenerativeFillCredentials: "generative-fill-set-credentials",
  getGenerativeFillCredentials: "generative-fill-get-credentials",
  apiPostStream: "api-post-stream",

  // Device / GPU
  device: "device",
  deviceConfigure: "device-configure",

  // Models
  checkModel: "check-model",
  downloadModel: "download-model",
  deleteModel: "delete-model",
  cancelDownload: "cancel-download",
  modelDownloadProgress: "model-download-progress",

  // Fonts / i18n
  getFonts: "get-fonts",
  fontMarketCatalog: "font-market-catalog",
  fontMarketSearchGoogle: "font-market-search-google",
  fontMarketInstall: "font-market-install",
  fontMarketUninstall: "font-market-uninstall",
  fontMarketOpenDir: "font-market-open-dir",
  loadTranslations: "load-translations",
  loadDefaultInstruction: "load-default-instruction",

  // Secrets
  secretsSet: "secrets-set",
  secretsGet: "secrets-get",
  secretsGetMany: "secrets-get-many",
  secretsDelete: "secrets-delete",

  // Models directory
  modelsPathGet: "models-path-get",
  modelsPathSet: "models-path-set",
  modelsPathChoose: "models-path-choose",

  // App settings
  settingsGetAllSync: "settings-get-all-sync",
  settingsSet: "settings-set",
  settingsDelete: "settings-delete",
  settingsSetBatch: "settings-set-batch",

  // Project
  saveProject: "save-project",
  openProject: "open-project",
  pendingOpenPath: "pending-open-path",
  openProjectRequest: "open-project-request",

  // Recents
  recentsList: "recents-list",
  recentsRemove: "recents-remove",

  // Close / discard
  confirmDiscard: "confirm-discard",
  requestCloseCheck: "request-close-check",
  confirmClose: "confirm-close",

  // Export
  exportImages: "export-images",
  exportOcrText: "export-ocr-text",

  // Save as PSD
  showSaveDialog: "show-save-dialog",
  choosePsdFolder: "choose-psd-folder",
  writePsdFile: "write-psd-file",

  // Paint tool
  writeTempPng: "write-temp-png",

  // Updates
  appInfo: "app-info",
  checkForUpdates: "check-for-updates",
  downloadUpdate: "download-update",
  installUpdate: "install-update",
  updateProgress: "update-progress",
  openUpdateUrl: "open-update-url",

  // Logging
  log: "log",

  // CUDA runtime
  runtimeStatus: "runtime-status",
  runtimeProgress: "runtime-progress",
  runtimeBusy: "runtime-busy",
} as const;
