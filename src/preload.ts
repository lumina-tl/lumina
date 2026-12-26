/** Preload bridge — expose LuminaAPI. */
import { contextBridge, ipcRenderer } from "electron";
import { IPC } from "./shared/bridge";
import type { LuminaAPI } from "./shared/bridge";

function invoke<T>(channel: string, ...args: unknown[]): Promise<T> {
  return ipcRenderer.invoke(channel, ...args) as Promise<T>;
}

function on<T>(channel: string, cb: (msg: T) => void): () => void {
  const handler = (_e: Electron.IpcRendererEvent, msg: T) => cb(msg);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
}

const api: LuminaAPI = {
  getMcpClientConfigs: () => invoke(IPC.mcpClientConfigs),
  getMcpReadiness: (provider) => invoke(IPC.mcpReadiness, provider),
  setMcpEnabled: (enabled) => invoke(IPC.mcpSetEnabled, enabled),
  onMcpRequest: (cb) => on(IPC.mcpRequest, cb),
  respondMcp: (id, result) => invoke(IPC.mcpRespond, { id, result }),
  releaseMcpLease: (leaseId) => invoke(IPC.mcpReleaseLease, leaseId),
  onMcpBridgeDisconnected: (cb) => on(IPC.mcpBridgeDisconnected, cb),
  writeLayerClipboard: (text) => invoke(IPC.clipboardWriteLayer, text),
  readClipboard: () => invoke(IPC.clipboardRead),
  configureDiscord: (enabled, mode) => invoke(IPC.discordConfigure, { enabled, mode }),
  reconnectDiscord: () => invoke(IPC.discordReconnect),
  setDiscordContext: (context) => invoke(IPC.discordContext, context),
  onDiscordStatus: (cb) => { on(IPC.discordStatus, cb); },
  importImage: () => invoke(IPC.importImage),
  importImages: () => invoke(IPC.importImages),
  importImageFolder: () => invoke(IPC.importImageFolder),
  setGenerativeFillCredentials: (credentials) =>
    invoke(IPC.setGenerativeFillCredentials, credentials),
  getGenerativeFillCredentials: () => invoke(IPC.getGenerativeFillCredentials),
  apiPost: <T>(endpoint: string, body: unknown) =>
    invoke<T>(IPC.apiPost, endpoint, body),
  apiPostStream: <T>(
    endpoint: string,
    body: unknown,
    onProgress?: (progress: import("./shared/types/api").StreamProgress) => void,
  ) => {
    const streamId = Math.random().toString(36).slice(2);
    let cleanup: (() => void) | null = null;
    if (onProgress) {
      cleanup = on(`stream-progress:${streamId}`, onProgress);
    }
    return invoke<T>(IPC.apiPostStream, endpoint, body, streamId).finally(() => {
      cleanup?.();
    });
  },
  getDevice: () => invoke(IPC.device),
  setUseGpu: (useGpu) => invoke(IPC.deviceConfigure, useGpu),
  checkModel: () => invoke(IPC.checkModel),
  downloadModel: (models) => invoke(IPC.downloadModel, models ?? []),
  deleteModel: (modelId) => invoke(IPC.deleteModel, modelId),
  cancelDownload: () => invoke(IPC.cancelDownload),
  onDownloadProgress: (cb) => {
    on(IPC.modelDownloadProgress, cb);
  },
  getFonts: () => invoke(IPC.getFonts),
  getFontMarketCatalog: () => invoke(IPC.fontMarketCatalog),
  searchGoogleFonts: (params) => invoke(IPC.fontMarketSearchGoogle, params),
  installFont: (payload) => invoke(IPC.fontMarketInstall, payload),
  uninstallFont: (payload) => invoke(IPC.fontMarketUninstall, payload),
  openFontsFolder: () => invoke(IPC.fontMarketOpenDir),
  loadTranslations: () => invoke(IPC.loadTranslations),
  loadDefaultInstruction: () => invoke(IPC.loadDefaultInstruction),
  setSecret: (key, value) => invoke(IPC.secretsSet, key, value),
  getSecret: (key) => invoke(IPC.secretsGet, key),
  getSecrets: (keys) => invoke(IPC.secretsGetMany, keys),
  deleteSecret: (key) => invoke(IPC.secretsDelete, key),
  getModelsPath: () => invoke(IPC.modelsPathGet),
  setModelsPath: (value) => invoke(IPC.modelsPathSet, value),
  chooseModelsPath: () => invoke(IPC.modelsPathChoose),
  getSettingsSync: () =>
    ipcRenderer.sendSync(IPC.settingsGetAllSync) as Record<string, string>,
  setSetting: (key, value) => invoke(IPC.settingsSet, key, value),
  deleteSetting: (key) => invoke(IPC.settingsDelete, key),
  setSettingsBatch: (entries) => invoke(IPC.settingsSetBatch, entries),
  saveProject: (payload) => invoke(IPC.saveProject, payload),
  openProject: (path) => invoke(IPC.openProject, path ?? undefined),
  getPendingOpenPath: () => invoke(IPC.pendingOpenPath),
  onOpenProjectRequest: (cb) => {
    on(IPC.openProjectRequest, cb);
  },
  getRecents: () => invoke(IPC.recentsList),
  removeRecent: (path) => invoke(IPC.recentsRemove, path),
  confirmDiscard: (message) => invoke(IPC.confirmDiscard, message),
  onRequestCloseCheck: (cb) => {
    on(IPC.requestCloseCheck, cb);
  },
  confirmClose: (ok) => invoke(IPC.confirmClose, ok),
  exportImages: (payload) => invoke(IPC.exportImages, payload),
  exportOcrText: (content) => invoke(IPC.exportOcrText, content),
  showSaveDialog: (opts) => invoke(IPC.showSaveDialog, opts),
  choosePsdFolder: (opts) => invoke(IPC.choosePsdFolder, opts),
  writePsdFile: (payload) => invoke(IPC.writePsdFile, payload),
  writeTempPng: (payload) => invoke(IPC.writeTempPng, payload),
  getAppInfo: () => invoke(IPC.appInfo),
  checkForUpdates: () => invoke(IPC.checkForUpdates),
  downloadUpdate: () => invoke(IPC.downloadUpdate),
  installUpdate: () => invoke(IPC.installUpdate),
  onUpdateProgress: (cb) => {
    on(IPC.updateProgress, cb);
  },
  openUpdateUrl: (url) => invoke(IPC.openUpdateUrl, url),
  getRuntimeStatus: () => invoke(IPC.runtimeStatus),
  onRuntimeProgress: (cb) => {
    on(IPC.runtimeProgress, cb);
  },
  onRuntimeBusy: (cb) => {
    on(IPC.runtimeBusy, cb);
  },
  onCheckModel: (cb) => {
    on(IPC.checkModel, cb);
  },
  log: (level, tag, msg) => {
    ipcRenderer.send(IPC.log, level, tag, msg);
  },
};

contextBridge.exposeInMainWorld("lumina", api);
