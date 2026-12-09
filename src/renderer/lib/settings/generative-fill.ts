import * as i18n from "../i18n";
import * as storage from "../storage";
import { models } from "../models";
import { translationTab } from "./translation";

const MODE_KEY = "generative-fill-mode";
function section(title: string, description?: string): HTMLElement {
  const element = document.createElement("section");
  element.className = "settings-section";
  const heading = document.createElement("h3");
  heading.className = "settings-section-title";
  heading.textContent = title;
  element.appendChild(heading);
  if (description) {
    const note = document.createElement("p");
    note.className = "text-[0.7rem] text-text-muted mb-2 leading-relaxed";
    note.textContent = description;
    element.appendChild(note);
  }
  return element;
}

export const generativeFillTab = {
  build(pane: HTMLElement): void {
    pane.innerHTML = "";
    const modeSection = section(i18n.t("settings.genFillMode"), i18n.t("settings.genFillModeDesc"));
    const mode = document.createElement("input");
    mode.type = "hidden";
    mode.id = "gen-fill-mode";
    const grid = document.createElement("div");
    grid.className = "gen-fill-provider-grid";
    const choices = [
      { value: "local", title: i18n.t("settings.genFillLocal"), desc: i18n.t("settings.genFillLocalDesc"), icon: "hard-drive" },
      { value: "cloudflare", title: "Cloudflare Workers AI", desc: i18n.t("settings.genFillCloudDesc"), icon: "cloud" },
      { value: "coming-soon", title: i18n.t("settings.genFillComingSoon"), desc: i18n.t("settings.genFillComingSoonDesc"), icon: "plus" },
    ];
    for (const choice of choices) {
      const card = document.createElement("div");
      card.className = "gen-fill-provider-card";
      card.dataset.mode = choice.value;
      card.setAttribute("role", choice.value === "coming-soon" ? "presentation" : "button");
      if (choice.value !== "coming-soon") {
        card.tabIndex = 0;
        card.setAttribute("aria-pressed", "false");
      } else {
        card.classList.add("coming-soon");
      }
      const head = document.createElement("div");
      head.className = "gen-fill-provider-card-head";
      const icon = document.createElement("i");
      icon.dataset.lucide = choice.icon;
      icon.className = "gen-fill-provider-icon";
      head.appendChild(icon);
      if (choice.value !== "coming-soon") {
        const radio = document.createElement("span");
        radio.className = "gen-fill-provider-radio";
        const dot = document.createElement("span");
        dot.className = "gen-fill-provider-radio-dot";
        radio.appendChild(dot);
        head.appendChild(radio);
      }
      const title = document.createElement("div");
      title.className = "gen-fill-provider-title";
      title.textContent = choice.title;
      const desc = document.createElement("div");
      desc.className = "gen-fill-provider-desc";
      desc.textContent = choice.desc;
      card.append(head, title, desc);
      const select = () => {
        if (choice.value === "coming-soon") return;
        mode.value = choice.value;
        storage.setItem(MODE_KEY, choice.value);
        this._showMode(pane);
        document.dispatchEvent(new CustomEvent("generative-fill-mode-changed"));
      };
      card.addEventListener("click", select);
      card.addEventListener("keydown", (event: KeyboardEvent) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          select();
        }
      });
      grid.appendChild(card);
    }
    modeSection.append(mode, grid);

    const local = document.createElement("div");
    local.id = "gen-fill-local";
    const localHead = document.createElement("div");
    localHead.className = "gen-fill-model-head";
    const localName = document.createElement("h4");
    localName.className = "gen-fill-model-name";
    localName.textContent = "FLUX.2 Klein 4B";
    const localStatus = document.createElement("span");
    localStatus.id = "gen-fill-local-status";
    localStatus.className = "model-badge";
    localHead.append(localName, localStatus);
    const downloadLink = document.createElement("button");
    downloadLink.type = "button";
    downloadLink.className = "btn gen-fill-download";
    downloadLink.textContent = i18n.t("settings.genFillDownloadHint");
    downloadLink.addEventListener("click", () => {
      const modelsTab = document.querySelector<HTMLButtonElement>('.settings-tab[data-tab="models"]');
      modelsTab?.click();
    });
    local.append(localHead, downloadLink);
    const localSection = section(i18n.t("settings.genFillLocal"), i18n.t("settings.genFillLocalDetail"));
    localSection.id = "gen-fill-local-section";
    localSection.appendChild(local);
    pane.append(modeSection, localSection);

    const cloud = document.createElement("div");
    cloud.id = "gen-fill-cloud";
    const cloudSection = section(i18n.t("settings.genFillCloudSetup"), i18n.t("settings.genFillCloudSetupDesc"));
    cloudSection.id = "gen-fill-cloud-section";
    const cloudLayout = document.createElement("div");
    cloudLayout.className = "gen-fill-cloud-layout";
    const credentials = document.createElement("div");
    credentials.className = "gen-fill-cloud-credentials";
    credentials.append(
      translationTab._keyField("gen-fill-account-id", i18n.t("settings.genFillAccountId"), "023e105f4ecef8ad9ca31a8372d0c353"),
      translationTab._keyField("gen-fill-api-token", i18n.t("settings.genFillApiToken"), "Paste your Cloudflare API token"),
    );
    const model = document.createElement("aside");
    model.className = "gen-fill-model-summary";
    const modelMark = document.createElement("i");
    modelMark.dataset.lucide = "wand-sparkles";
    modelMark.className = "gen-fill-model-mark";
    modelMark.setAttribute("aria-hidden", "true");
    const modelDetails = document.createElement("div");
    modelDetails.className = "gen-fill-model-details";
    const provider = document.createElement("div");
    provider.className = "gen-fill-model-provider";
    provider.textContent = "Cloudflare Workers AI";
    const modelHeader = document.createElement("div");
    modelHeader.className = "gen-fill-model-header";
    const modelLabel = document.createElement("div");
    modelLabel.className = "field-label";
    modelLabel.textContent = i18n.t("settings.genFillModelLabel");
    const fixed = document.createElement("span");
    fixed.className = "model-badge model-selected";
    fixed.textContent = i18n.t("settings.genFillModelFixed");
    modelHeader.append(modelLabel, fixed);
    const modelName = document.createElement("div");
    modelName.className = "gen-fill-model-summary-name";
    modelName.textContent = "FLUX.2 Klein 4B";
    const modelDescription = document.createElement("p");
    modelDescription.className = "gen-fill-model-description";
    modelDescription.textContent = i18n.t("settings.genFillCloudDesc");
    modelDetails.append(provider, modelHeader, modelName, modelDescription);
    model.append(modelMark, modelDetails);
    cloudLayout.append(credentials, model);
    cloudSection.appendChild(cloudLayout);
    cloud.appendChild(cloudSection);
    pane.appendChild(cloud);
  },

  async refresh(): Promise<void> {
    const pane = document.getElementById("tab-generative-fill");
    if (!pane) return;
    const mode = pane.querySelector<HTMLInputElement>("#gen-fill-mode")!;
    mode.value = storage.getItem(MODE_KEY) === "cloudflare" ? "cloudflare" : "local";
    this._showMode(pane);
    const model = models.list().find((item) => item.id === "flux_2_klein_4b");
    const status = pane.querySelector<HTMLElement>("#gen-fill-local-status");
    if (status) {
      status.textContent = i18n.t(model?.ready ? "models.ready" : "models.missing");
      status.classList.toggle("ready", !!model?.ready);
      status.classList.toggle("missing", !model?.ready);
    }
    const downloadLink = pane.querySelector<HTMLButtonElement>(".gen-fill-download");
    if (downloadLink) downloadLink.hidden = !!model?.ready;
    const accountInput = pane.querySelector<HTMLInputElement>("#gen-fill-account-id")!;
    const tokenInput = pane.querySelector<HTMLInputElement>("#gen-fill-api-token")!;
    try {
      const credentials = await window.lumina.getGenerativeFillCredentials();
      if (document.activeElement !== accountInput) accountInput.value = credentials.accountId;
      if (document.activeElement !== tokenInput) tokenInput.value = credentials.apiToken;
    } catch {
      // Keep the current field values if the secret vault is temporarily unavailable.
    }
  },

  _showMode(pane: HTMLElement): void {
    const cloudMode = pane.querySelector<HTMLInputElement>("#gen-fill-mode")?.value === "cloudflare";
    pane.querySelector<HTMLElement>("#gen-fill-local-section")!.hidden = cloudMode;
    pane.querySelector<HTMLElement>("#gen-fill-cloud")!.hidden = !cloudMode;
    pane.querySelectorAll<HTMLElement>(".gen-fill-provider-card").forEach((card) => {
      const active = card.dataset.mode === (cloudMode ? "cloudflare" : "local");
      card.classList.toggle("active", active);
      if (card.dataset.mode !== "coming-soon") card.setAttribute("aria-pressed", String(active));
    });
  },

  async commit(): Promise<void> {
    const pane = document.getElementById("tab-generative-fill");
    if (!pane) return;
    const accountId = pane.querySelector<HTMLInputElement>("#gen-fill-account-id")?.value.trim() ?? "";
    const apiToken = pane.querySelector<HTMLInputElement>("#gen-fill-api-token")?.value.trim() ?? "";
    try {
      await window.lumina.setGenerativeFillCredentials({ accountId, apiToken });
    } catch {
      // Keep settings usable if the credential vault is temporarily unavailable.
    }
  },
};
