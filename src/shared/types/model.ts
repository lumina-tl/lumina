/** Model types — info, check, download progress. */
export interface ModelInfo {
  id: string;
  name: string;
  kind: string;
  status?: string;
  ready: boolean;
  size: number | null;
  download_size?: number | null;
  description?: string;
  gpu?: string;
  prefer?: string;
}

export function modelSize(m: ModelInfo): string {
  const n = m.ready ? m.size : m.download_size;
  if (!n || !Number.isFinite(n) || n < 0) return "—";
  const mb = n / (1024 * 1024);
  const size = mb >= 100 ? Math.round(mb) + " MB" : mb.toFixed(1) + " MB";
  return m.ready ? size : `≈ ${size}`;
}

export interface ModelCheck {
  cached: boolean;
  models: ModelInfo[];
  error?: string;
}

export interface DownloadProgress {
  running: boolean;
  progress: number;
  downloaded: number;
  total: number;
  done: boolean;
  error?: string | null;
  cancelled?: boolean;
  model?: string | null;
}
