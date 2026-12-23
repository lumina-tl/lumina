import { createDropdown } from "../ui/dropdown";
/** Settings: General and editing preferences. */
import * as i18n from "../i18n";
import { canvas } from "../canvas/index";
import { sidebar } from "../sidebar";
import { tools } from "../ui/tools";
import { shortcutsTab } from "./shortcuts-tab";
import * as autosave from "../project/autosave";
import {
  getOcrNormalizeMode,
  setOcrNormalizeMode,
} from "../pipeline/text-norm";
import {
  getRetryVariantCount,
  setRetryVariantCount,
} from "../pipeline/inpaint-preferences";
import { openChangelogModal } from "../ui/changelog-modal";
import { checkUpdatesNow } from "../ui/auto-update";
import { fontMarketModal } from "../font-market/modal";
import { createIcons } from "../ui/icons";
import * as storage from "../storage";
import { ui } from "../ui";

let modelRamSection: HTMLElement | null = null;
export function getModelRamSection(): HTMLElement | null {
  return modelRamSection;
}

export const editingTab = {
  build(pane: HTMLElement): void {
    pane.dataset.settingsCategory = "editing";
  },
  refresh(): void {},
};

export const generalTab = {
  build(pane: HTMLElement): void {
    pane.innerHTML = "";

    const section = document.createElement("div");
    section.className = "settings-section";

    const row = document.createElement("div");
    row.className = "field-row items-center justify-between mb-3";

    const label = document.createElement("span");
    label.className = "text-[0.78rem] text-text-primary";
    label.dataset.i18n = "settings.language";
    label.textContent = i18n.t("settings.language");

    const sel = document.createElement("select");
    sel.id = "settings-lang";
    sel.className = "field-select";
    const en = document.createElement("option");
    en.value = "en";
    en.textContent = "English";
    const id = document.createElement("option");
    id.value = "id";
    id.textContent = "Bahasa Indonesia";
    const es = document.createElement("option");
    es.value = "es";
    es.textContent = "Español";
    sel.appendChild(en);
    sel.appendChild(id);
    sel.appendChild(es);

    row.appendChild(label);
    row.appendChild(sel);
    sel.setAttribute("aria-label", label.textContent || "Language");
    createDropdown(sel);
    section.appendChild(row);

    const hint = document.createElement("p");
    hint.className = "text-[0.68rem] text-text-muted leading-relaxed";
    hint.dataset.i18n = "settings.langHint";
    hint.textContent = i18n.t("settings.langHint");
    section.appendChild(hint);

    pane.appendChild(section);

    const discordSection = document.createElement("div");
    discordSection.className = "settings-section";
    const discordRow = document.createElement("div");
    discordRow.className = "discord-presence-setting-row";
    const discordLabel = document.createElement("span");
    discordLabel.className = "text-[0.78rem] text-text-primary";
    discordLabel.textContent = "Discord Activity";
    const discordToggle = document.createElement("label");
    discordToggle.className = "toggle";
    const discordInput = document.createElement("input");
    discordInput.type = "checkbox";
    discordInput.id = "settings-discord-presence";
    discordInput.checked = storage.getItem("discord-presence-enabled") === "true";
    const discordTrack = document.createElement("span");
    discordTrack.className = "track";
    discordToggle.append(discordInput, discordTrack);
    discordRow.append(discordLabel, discordToggle);
    discordSection.appendChild(discordRow);

    const discordOptions = document.createElement("div");
    discordOptions.className = "discord-presence-options";
    discordOptions.hidden = !discordInput.checked;
    const discordMode = document.createElement("div");
    discordMode.className = "discord-presence-modes";
    const savedMode = storage.getItem("discord-presence-mode") === "detailed" ? "detailed" : "general";
    const modeInputs: HTMLInputElement[] = [];
    ([
      ["general", "General", "Show only that Lumina is in use."],
      ["detailed", "Detailed", "Share project and active image names; never share file paths."],
    ] as const).forEach(([value, title, description]) => {
      const option = document.createElement("label");
      option.className = "discord-presence-mode-option";
      const input = document.createElement("input");
      input.type = "radio";
      input.name = "settings-discord-mode";
      input.value = value;
      input.checked = savedMode === value;
      modeInputs.push(input);
      const text = document.createElement("span");
      text.className = "discord-presence-mode-copy";
      text.innerHTML = `<strong>${title}</strong><small>${description}</small>`;
      option.append(input, text);
      discordMode.appendChild(option);
    });
    discordOptions.appendChild(discordMode);
    discordSection.appendChild(discordOptions);
    pane.appendChild(discordSection);

    const applyDiscord = () => {
      const mode = modeInputs.find((input) => input.checked)?.value as "general" | "detailed";
      discordOptions.hidden = !discordInput.checked;
      void window.lumina.configureDiscord(discordInput.checked, mode);
      storage.setItem("discord-presence-enabled", String(discordInput.checked));
      storage.setItem("discord-presence-mode", mode);
    };
    discordInput.addEventListener("change", applyDiscord);
    modeInputs.forEach((input) => input.addEventListener("change", applyDiscord));

    // ── Auto-save ──
    const autoSection = document.createElement("div");
    autoSection.className = "settings-section";

    const autoRow = document.createElement("div");
    autoRow.className = "discord-presence-setting-row";

    const autoLabel = document.createElement("span");
    autoLabel.className = "text-[0.78rem] text-text-primary";
    autoLabel.dataset.i18n = "settings.autoSave";
    autoLabel.textContent = i18n.t("settings.autoSave");

    const toggle = document.createElement("label");
    toggle.className = "toggle";
    const toggleInput = document.createElement("input");
    toggleInput.type = "checkbox";
    toggleInput.id = "settings-autosave";
    const track = document.createElement("span");
    track.className = "track";
    toggle.appendChild(toggleInput);
    toggle.appendChild(track);

    autoRow.appendChild(autoLabel);
    autoRow.appendChild(toggle);
    autoSection.appendChild(autoRow);

    const intervalRow = document.createElement("div");
    intervalRow.className = "field-row items-center justify-between mb-3";

    const intervalLabel = document.createElement("span");
    intervalLabel.className = "text-[0.78rem] text-text-primary";
    intervalLabel.dataset.i18n = "settings.autoSaveInterval";
    intervalLabel.textContent = i18n.t("settings.autoSaveInterval");

    const intervalWrap = document.createElement("div");
    intervalWrap.className = "flex items-center gap-1.5";
    const intervalInput = document.createElement("input");
    intervalInput.type = "number";
    intervalInput.id = "settings-autosave-interval";
    intervalInput.min = "5";
    intervalInput.max = "3600";
    intervalInput.step = "5";
    intervalInput.className = "field-select";
    intervalInput.style.width = "76px";
    const sec = document.createElement("span");
    sec.className = "text-[0.68rem] text-text-muted";
    sec.dataset.i18n = "settings.seconds";
    sec.textContent = i18n.t("settings.seconds");
    intervalWrap.appendChild(intervalInput);
    intervalWrap.appendChild(sec);

    intervalRow.appendChild(intervalLabel);
    intervalRow.appendChild(intervalWrap);
    const autoOptions = document.createElement("div");
    autoOptions.className = "autosave-options";
    autoOptions.appendChild(intervalRow);

    const autoHint = document.createElement("p");
    autoHint.className = "text-[0.68rem] text-text-muted leading-relaxed";
    autoHint.dataset.i18n = "settings.autoSaveHint";
    autoHint.textContent = i18n.t("settings.autoSaveHint");
    autoOptions.appendChild(autoHint);
    autoOptions.hidden = !toggleInput.checked;
    autoSection.appendChild(autoOptions);

    pane.appendChild(autoSection);

    // ── OCR text normalization ──
    const ocrSection = document.createElement("div");
    ocrSection.className = "settings-section";
    ocrSection.dataset.settingsCategory = "editing";

    const ocrRow = document.createElement("div");
    ocrRow.className = "field-row items-center justify-between mb-3";

    const ocrLabel = document.createElement("span");
    ocrLabel.className = "text-[0.78rem] text-text-primary";
    ocrLabel.dataset.i18n = "settings.ocrNormalize";
    ocrLabel.textContent = i18n.t("settings.ocrNormalize");

    const ocrSel = document.createElement("select");
    ocrSel.id = "settings-ocr-normalize";
    ocrSel.className = "field-select";
    const modes: [string, string][] = [
      ["none", i18n.t("settings.ocrNormNone")],
      ["lowercase", i18n.t("settings.ocrNormLower")],
      ["uppercase", i18n.t("settings.ocrNormUpper")],
    ];
    modes.forEach(function ([val, txt]) {
      const opt = document.createElement("option");
      opt.value = val;
      opt.textContent = txt;
      ocrSel.appendChild(opt);
    });

    ocrRow.appendChild(ocrLabel);
    ocrRow.appendChild(ocrSel);
    ocrSel.setAttribute("aria-label", ocrLabel.textContent || "OCR normalization");
    createDropdown(ocrSel);
    ocrSection.appendChild(ocrRow);

    const ocrHint = document.createElement("p");
    ocrHint.className = "text-[0.68rem] text-text-muted leading-relaxed";
    ocrHint.dataset.i18n = "settings.ocrNormHint";
    ocrHint.textContent = i18n.t("settings.ocrNormHint");
    ocrSection.appendChild(ocrHint);

    pane.appendChild(ocrSection);

    ocrSel.value = getOcrNormalizeMode();
    ocrSel.addEventListener("change", function () {
      setOcrNormalizeMode(this.value as "none" | "lowercase" | "uppercase");
    });

    // ── Inpaint retry variants ──
    const retrySection = document.createElement("div");
    retrySection.className = "settings-section";
    retrySection.dataset.settingsCategory = "editing";

    const retryRow = document.createElement("div");
    retryRow.className = "field-row items-center justify-between mb-3";

    const retryLabel = document.createElement("span");
    retryLabel.className = "text-[0.78rem] text-text-primary";
    retryLabel.dataset.i18n = "settings.inpaintRetryVariants";
    retryLabel.textContent = i18n.t("settings.inpaintRetryVariants");

    const retrySelect = document.createElement("select");
    retrySelect.id = "settings-inpaint-retry-variants";
    retrySelect.className = "field-select";
    for (let count = 2; count <= 6; count++) {
      const option = document.createElement("option");
      option.value = String(count);
      option.textContent = String(count);
      retrySelect.appendChild(option);
    }
    retrySelect.value = String(getRetryVariantCount());
    retrySelect.addEventListener("change", () => {
      setRetryVariantCount(Number(retrySelect.value));
    });

    retryRow.append(retryLabel, retrySelect);
    retrySelect.setAttribute("aria-label", retryLabel.textContent || "Inpaint retry variants");
    createDropdown(retrySelect);
    retrySection.appendChild(retryRow);

    const retryHint = document.createElement("p");
    retryHint.className = "text-[0.68rem] text-text-muted leading-relaxed";
    retryHint.dataset.i18n = "settings.inpaintRetryVariantsHint";
    retryHint.textContent = i18n.t("settings.inpaintRetryVariantsHint");
    retrySection.appendChild(retryHint);
    pane.appendChild(retrySection);

    // ── Model RAM target ──
    const ramSection = document.createElement("div");
    ramSection.className = "settings-section";
    const ramRow = document.createElement("div");
    ramRow.className = "field-row items-center justify-between mb-3";
    const ramLabel = document.createElement("span");
    ramLabel.className = "text-[0.78rem] text-text-primary";
    ramLabel.dataset.i18n = "settings.ramBudget";
    ramLabel.textContent = i18n.t("settings.ramBudget");
    const ramWrap = document.createElement("div");
    ramWrap.className = "flex items-center gap-1.5";
    const ramInput = document.createElement("input");
    ramInput.type = "number";
    ramInput.id = "settings-ram-budget";
    ramInput.min = "4";
    ramInput.step = "1";
    ramInput.className = "field-select";
    ramInput.style.width = "76px";
    const ramUnit = document.createElement("span");
    ramUnit.className = "text-[0.68rem] text-text-muted";
    ramUnit.dataset.i18n = "settings.ramBudgetUnit";
    ramUnit.textContent = i18n.t("settings.ramBudgetUnit");
    ramWrap.append(ramInput, ramUnit);
    ramRow.append(ramLabel, ramWrap);
    ramSection.appendChild(ramRow);
    const ramHint = document.createElement("p");
    ramHint.className = "text-[0.68rem] text-text-muted leading-relaxed";
    ramHint.dataset.i18n = "settings.ramBudgetHint";
    ramHint.textContent = i18n.t("settings.ramBudgetHint");
    ramSection.appendChild(ramHint);
    ramSection.dataset.settingsCategory = "models";
    modelRamSection = ramSection;
    pane.appendChild(ramSection);

    const savedRamBudget = Number(storage.getItem("lumina-ram-budget-gb"));
    ramInput.value = String(
      Number.isFinite(savedRamBudget) && savedRamBudget >= 4
        ? savedRamBudget
        : 8,
    );
    const readRamBudget = (): number => {
      const ramGb = Number(ramInput.value);
      const budgetGb =
        Number.isFinite(ramGb) && ramGb >= 4 ? Math.floor(ramGb) : 4;
      ramInput.value = String(budgetGb);
      storage.setItem("lumina-ram-budget-gb", String(budgetGb));
      return budgetGb;
    };
    const applyRamBudget = async (showError: boolean): Promise<boolean> => {
      const budgetGb = readRamBudget();
      try {
        await window.lumina.apiPost("/system/memory-budget", {
          ramGb: budgetGb,
        });
        return true;
      } catch (error) {
        if (showError) {
          const message =
            error instanceof Error ? error.message : String(error);
          ui.toast(i18n.t("settings.ramBudgetError") + ": " + message, "error");
        }
        return false;
      }
    };
    const syncInitialRamBudget = async () => {
      for (let attempt = 0; attempt < 30; attempt++) {
        if (await applyRamBudget(false)) return;
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
    };
    void syncInitialRamBudget();
    ramInput.addEventListener("change", () => void applyRamBudget(true));

    // Hydrate from persisted config
    const cfg = autosave.load();
    toggleInput.checked = cfg.enabled;
    intervalInput.value = String(cfg.intervalSec);
    intervalInput.disabled = !cfg.enabled;
    autoOptions.hidden = !cfg.enabled;

    function commit(): void {
      const secs = parseInt(intervalInput.value, 10);
      const interval = Number.isFinite(secs) && secs > 0 ? secs : 60;
      intervalInput.value = String(interval);
      autosave.apply({ enabled: toggleInput.checked, intervalSec: interval });
    }
    toggleInput.addEventListener("change", function () {
      intervalInput.disabled = !this.checked;
      autoOptions.hidden = !this.checked;
      commit();
    });
    intervalInput.addEventListener("change", commit);

    sel.value = i18n.lang();
    sel.addEventListener("change", function () {
      i18n.setLang(this.value);
      sidebar.render();
      canvas.renderPageStrip();
      if (canvas && canvas._updateStatus) canvas._updateStatus();
      tools.refreshTitles();
      shortcutsTab.refreshTitles();
      shortcutsTab.refresh();
    });

    // ── Font Market & Recommendations ──
    const fontMarketSection = document.createElement("div");
    fontMarketSection.className = "settings-section";
    fontMarketSection.dataset.settingsCategory = "editing";

    const fontMarketRow = document.createElement("div");
    fontMarketRow.className = "field-row items-center justify-between mb-1.5";

    const fontMarketLabel = document.createElement("span");
    fontMarketLabel.className = "text-[0.78rem] text-text-primary";
    fontMarketLabel.dataset.i18n = "fontMarket.title";
    fontMarketLabel.textContent = i18n.t("fontMarket.title");

    const fontMarketBtn = document.createElement("button");
    fontMarketBtn.type = "button";
    fontMarketBtn.className = "btn flex items-center gap-1.5";
    fontMarketBtn.innerHTML =
      '<i data-lucide="store" class="w-3.5 h-3.5 text-lumina"></i> <span data-i18n="fontMarket.openMarket">' +
      (i18n.t("fontMarket.openMarket") || "Open Font Market") +
      "</span>";
    fontMarketBtn.addEventListener("click", () => {
      fontMarketModal.open();
    });

    fontMarketRow.appendChild(fontMarketLabel);
    fontMarketRow.appendChild(fontMarketBtn);
    fontMarketSection.appendChild(fontMarketRow);

    const fontMarketHint = document.createElement("p");
    fontMarketHint.className = "text-[0.68rem] text-text-muted leading-relaxed";
    fontMarketHint.dataset.i18n = "fontMarket.settingsHint";
    fontMarketHint.textContent = i18n.t("fontMarket.settingsHint");
    fontMarketSection.appendChild(fontMarketHint);

    pane.appendChild(fontMarketSection);
    createIcons({ root: fontMarketBtn });

    // ── Update Channel ──
    const updateSection = document.createElement("div");
    updateSection.className = "settings-section";

    const updateRow = document.createElement("div");
    updateRow.className = "field-row items-center justify-between mb-3";

    const updateLabelWrap = document.createElement("div");
    updateLabelWrap.className = "flex items-center gap-1.5";

    const updateLabel = document.createElement("span");
    updateLabel.className = "text-[0.78rem] text-text-primary";
    updateLabel.dataset.i18n = "settings.updateChannel";
    updateLabel.textContent = i18n.t("settings.updateChannel");

    const updateDevBadge = document.createElement("span");
    updateDevBadge.className =
      "text-[0.62rem] text-text-dim px-1.5 py-0.5 rounded bg-white/5 border border-white/10 hidden";
    updateDevBadge.textContent = "Dev";

    updateLabelWrap.appendChild(updateLabel);
    updateLabelWrap.appendChild(updateDevBadge);

    const updateSel = document.createElement("select");
    updateSel.id = "settings-update-channel";
    updateSel.className = "field-select";
    const optStable = document.createElement("option");
    optStable.value = "stable";
    optStable.dataset.i18n = "settings.updateChannelStable";
    optStable.textContent = i18n.t("settings.updateChannelStable");
    const optNightly = document.createElement("option");
    optNightly.value = "nightly";
    optNightly.dataset.i18n = "settings.updateChannelNightly";
    optNightly.textContent = i18n.t("settings.updateChannelNightly");
    updateSel.appendChild(optStable);
    updateSel.appendChild(optNightly);

    updateRow.appendChild(updateLabelWrap);
    updateRow.appendChild(updateSel);
    updateSel.setAttribute("aria-label", updateLabel.textContent || "Update channel");
    createDropdown(updateSel);
    updateSection.appendChild(updateRow);

    const updateHint = document.createElement("p");
    updateHint.className = "text-[0.68rem] text-text-muted leading-relaxed";
    updateHint.dataset.i18n = "settings.updateChannelHint";
    updateHint.textContent = i18n.t("settings.updateChannelHint");
    updateSection.appendChild(updateHint);
    pane.appendChild(updateSection);

    const savedChannel = storage.getItem("lumina-update-channel");
    updateSel.value = savedChannel === "nightly" ? "nightly" : "stable";

    void window.lumina.getAppInfo().then((info) => {
      if (!savedChannel && info.version.includes("-nightly.")) {
        updateSel.value = "nightly";
      }
      if (!info.isPackaged) {
        updateSel.disabled = true;
        updateSel.title = i18n.t("settings.updateChannelDevHint");
        updateDevBadge.classList.remove("hidden");
      }
    });

    updateSel.addEventListener("change", function () {
      storage.setItem("lumina-update-channel", this.value);
      checkUpdatesNow();
    });

    // ── What's New & Developer Notes ──
    const changelogSection = document.createElement("div");
    changelogSection.className = "settings-section";

    const changelogRow = document.createElement("div");
    changelogRow.className = "field-row items-center justify-between";

    const changelogLabel = document.createElement("span");
    changelogLabel.className = "text-[0.78rem] text-text-primary";
    changelogLabel.dataset.i18n = "settings.whatsNew";
    changelogLabel.textContent = i18n.t("settings.whatsNew");

    const changelogBtn = document.createElement("button");
    changelogBtn.type = "button";
    changelogBtn.className = "btn";
    changelogBtn.dataset.i18n = "settings.viewChangelog";
    changelogBtn.textContent = i18n.t("settings.viewChangelog");
    changelogBtn.addEventListener("click", () => {
      openChangelogModal();
    });

    changelogRow.appendChild(changelogLabel);
    changelogRow.appendChild(changelogBtn);
    changelogSection.appendChild(changelogRow);
    pane.appendChild(changelogSection);
  },

  refresh(): void {},
};
