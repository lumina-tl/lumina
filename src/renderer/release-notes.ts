/** Developer notices & release advisories */

export type LocalizedText = string | Record<string, string>;

export interface DeveloperNoticeAction {
  label: LocalizedText;
  target: "models" | "settings";
}

export interface DeveloperNotice {
  id: string;
  version?: string;
  type: "warning" | "info" | "critical";
  badge?: LocalizedText;
  title: LocalizedText;
  message: LocalizedText;
  action?: DeveloperNoticeAction;
}

export function resolveLocalized(text: LocalizedText | undefined, lang: string): string {
  if (!text) return "";
  if (typeof text === "string") return text;
  return text[lang] || text.en || Object.values(text)[0] || "";
}

export const developerNotices: DeveloperNotice[] = [
  {
    id: "notice-typesetting-focus-v080",
    version: "0.8.0",
    type: "info",
    badge: "Project Update",
    title: "Bug Fixes and UX Improvements",
    message:
      "After v0.8.0, Lumina’s main focus will be bug fixes and UX improvements, especially for typesetting. Found a bug or UX issue? Please open an issue. Fixes will be pushed as they’re ready for Nightly users. [Read the full announcement](https://github.com/lumina-tl/lumina#announcement).",
  },
];
