import * as i18n from "../../i18n";
import { state } from "../../state";
import {
  GRADIENT_PRESETS,
  gradientCss,
  reverseGradient,
} from "../../canvas/tools/text/gradient";
import type {
  GradientStyle,
  Page,
  PageLayer,
  Typography,
} from "../../../types";

type Apply = (
  patch: Partial<Typography>,
  opts?: { snapshot?: boolean },
) => void;
type EffectsOptions = {
  apply: Apply;
  getGlobalTypography: () => Typography;
  getSelectedTextLayer: (page: Page | null) => PageLayer | null;
  grid: (cols: string) => HTMLElement;
  field: (label: string, control: HTMLElement) => HTMLElement;
  closeFontPicker: () => void;
};

let openGradientPopover: HTMLElement | null = null;
let openGradientWrap: HTMLElement | null = null;
let openGlowPopover: HTMLElement | null = null;
let openGlowWrap: HTMLElement | null = null;

function closeGradient(): void {
  if (openGradientPopover) openGradientPopover.hidden = true;
  openGradientPopover = null;
  openGradientWrap = null;
}

function closeGlow(): void {
  if (openGlowPopover) openGlowPopover.hidden = true;
  openGlowPopover = null;
  openGlowWrap = null;
}

export function closeEffectsPopovers(): void {
  closeGradient();
  closeGlow();
}

{
  document.addEventListener("mousedown", (event) => {
    const target = event.target as Node;
    if (openGradientWrap && !openGradientWrap.contains(target)) closeGradient();
    if (openGlowWrap && !openGlowWrap.contains(target)) closeGlow();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeEffectsPopovers();
  });
}

export function createEffectsControls(options: EffectsOptions) {
  const {
    apply,
    getGlobalTypography,
    getSelectedTextLayer,
    grid,
    field,
    closeFontPicker,
  } = options;
  const currentTypography = (): Typography => {
    const layer = getSelectedTextLayer(state.getActivePage());
    return layer ? layer.typography : getGlobalTypography();
  };
  return {
    glowToggle(): HTMLElement {
      const button = document.createElement("button");
      button.id = "type-glow-on";
      button.type = "button";
      button.className = "type-align-btn type-square-toggle self-end";
      button.innerHTML = '<i data-lucide="sparkles"></i>';
      button.title = i18n.t("type.outerGlow");
      button.addEventListener("click", function () {
        const page = state.getActivePage();
        const layer = getSelectedTextLayer(page);
        const current = layer ? layer.typography : getGlobalTypography();
        apply({ outerGlowEnabled: !current.outerGlowEnabled });
      });
      return button;
    },

    glowControl(): HTMLElement {
      const wrap = document.createElement("div");
      wrap.className = "gradient-picker";
      const trigger = document.createElement("button");
      trigger.type = "button";
      trigger.id = "type-glow-trigger";
      trigger.className = "field-select gradient-trigger";
      trigger.title = i18n.t("type.outerGlow");
      const preview = document.createElement("span");
      preview.id = "type-glow-preview";
      preview.className = "gradient-trigger-bar";
      const label = document.createElement("span");
      label.id = "type-glow-label";
      label.className = "gradient-trigger-label";
      const chevron = document.createElement("i");
      chevron.dataset.lucide = "chevron-down";
      chevron.className = "gradient-trigger-chevron";
      trigger.append(preview, label, chevron);
      const panel = document.createElement("div");
      panel.className = "gradient-popover";
      panel.hidden = true;
      const head = document.createElement("div");
      head.className = "font-picker-panel-head";
      const title = document.createElement("span");
      title.className = "font-picker-panel-title";
      title.textContent = i18n.t("type.outerGlow");
      const closeBtn = document.createElement("button");
      closeBtn.type = "button";
      closeBtn.className = "font-picker-close";
      closeBtn.textContent = "✕";
      closeBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        panel.hidden = true;
        openGlowPopover = null;
        openGlowWrap = null;
      });
      head.append(title, closeBtn);
      panel.appendChild(head);
      const body = document.createElement("div");
      body.className = "gradient-popover-body";
      const presetLabel = document.createElement("span");
      presetLabel.className = "type-field-label";
      presetLabel.textContent = i18n.t("type.outerGlowPresets");
      body.appendChild(presetLabel);
      const presets = [
        {
          name: i18n.t("type.glowWarm"),
          color: "#ffd36a",
          opacity: 0.8,
          spread: 1,
          size: 10,
        },
        {
          name: i18n.t("type.glowCyan"),
          color: "#39d9ff",
          opacity: 0.9,
          spread: 3,
          size: 18,
        },
        {
          name: i18n.t("type.glowPink"),
          color: "#ff4fa3",
          opacity: 0.85,
          spread: 2,
          size: 16,
        },
        {
          name: i18n.t("type.glowDark"),
          color: "#111111",
          opacity: 0.8,
          spread: 2,
          size: 8,
        },
      ];
      const presetGrid = document.createElement("div");
      presetGrid.className = "gradient-preset-grid glow-preset-grid";
      for (const preset of presets) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "gradient-preset-swatch";
        btn.title = preset.name;
        const sample = document.createElement("span");
        sample.className = "glow-preset-sample";
        sample.textContent = "Aa";
        sample.style.textShadow = `0 0 ${Math.max(3, preset.size / 2)}px ${preset.color}, 0 0 ${preset.size}px ${preset.color}`;
        btn.appendChild(sample);
        btn.addEventListener("click", () =>
          apply({
            outerGlowEnabled: true,
            outerGlowColor: preset.color,
            outerGlowOpacity: preset.opacity,
            outerGlowSpread: preset.spread,
            outerGlowSize: preset.size,
          }),
        );
        presetGrid.appendChild(btn);
      }
      body.appendChild(presetGrid);
      const controls = document.createElement("div");
      controls.className = "glow-controls";
      const addControl = (
        id: string,
        key: string,
        type: string,
        min: number,
        max: number,
        value: string,
      ) => {
        const labelEl = document.createElement("label");
        labelEl.className = "glow-control";
        const caption = document.createElement("span");
        caption.className = "type-field-label";
        caption.textContent = i18n.t(key);
        const input = document.createElement("input");
        input.id = id;
        input.type = type;
        if (type === "range") {
          input.className = "mask-opacity";
          input.min = String(min);
          input.max = String(max);
          input.step = "1";
        }
        input.value = value;
        const readout = document.createElement("output");
        if (type === "range") {
          readout.htmlFor = id;
          readout.textContent = `${value}${id === "type-glow-opacity" ? "%" : "px"}`;
        } else {
          input.className = "type-color-well glow-color-input";
        }
        input.addEventListener("input", () => {
          if (type === "range") {
            readout.textContent = `${input.value}${id === "type-glow-opacity" ? "%" : "px"}`;
          }
          const valueNum = Number(input.value);
          const patch: Partial<Typography> =
            id === "type-glow-color"
              ? { outerGlowEnabled: true, outerGlowColor: input.value }
              : id === "type-glow-opacity"
                ? { outerGlowEnabled: true, outerGlowOpacity: valueNum / 100 }
                : id === "type-glow-spread"
                  ? { outerGlowEnabled: true, outerGlowSpread: valueNum }
                  : { outerGlowEnabled: true, outerGlowSize: valueNum };
          apply(patch, { snapshot: false });
        });
        labelEl.append(caption, input);
        if (type === "range") labelEl.appendChild(readout);
        controls.appendChild(labelEl);
      };
      addControl("type-glow-color", "type.glowColor", "color", 0, 0, "#ffd36a");
      addControl(
        "type-glow-opacity",
        "type.glowOpacity",
        "range",
        0,
        100,
        "75",
      );
      addControl("type-glow-spread", "type.glowSpread", "range", 0, 20, "2");
      addControl("type-glow-size", "type.glowSize", "range", 0, 40, "12");
      body.appendChild(controls);
      panel.appendChild(body);
      trigger.addEventListener("click", (e) => {
        e.stopPropagation();
        if (!panel.hidden) {
          panel.hidden = true;
          openGlowPopover = null;
          openGlowWrap = null;
          return;
        }
        closeFontPicker();
        if (openGradientPopover) {
          openGradientPopover.hidden = true;
          openGradientPopover = null;
          openGradientWrap = null;
        }
        panel.hidden = false;
        const tr = trigger.getBoundingClientRect();
        const pr = panel.getBoundingClientRect();
        let left = tr.left - pr.width - 10;
        if (left < 8) left = Math.max(8, tr.left);
        let top = tr.top - 40;
        if (top + pr.height > window.innerHeight - 8) {
          top = Math.max(8, window.innerHeight - pr.height - 8);
        }
        panel.style.left = left + "px";
        panel.style.top = Math.max(8, top) + "px";
        openGlowPopover = panel;
        openGlowWrap = wrap;
      });
      wrap.append(trigger, panel);
      return field(i18n.t("type.outerGlow"), wrap);
    },

    gradientToggle(): HTMLElement {
      const button = document.createElement("button");
      button.id = "type-gradient-on";
      button.type = "button";
      button.className = "type-align-btn type-square-toggle self-end";
      button.innerHTML = '<i data-lucide="blend"></i>';
      button.title = i18n.t("type.gradient");
      button.addEventListener("click", function () {
        const page: Page | null = state.getActivePage();
        const layer = getSelectedTextLayer(page);
        const current = layer ? layer.typography : getGlobalTypography();
        apply({ gradientEnabled: !current.gradientEnabled });
      });
      return button;
    },

    gradientControl(): HTMLElement {
      const wrap = document.createElement("div");
      wrap.className = "gradient-picker";

      const trigger = document.createElement("button");
      trigger.type = "button";
      trigger.id = "type-gradient-trigger";
      trigger.className = "field-select gradient-trigger";
      trigger.title = i18n.t("type.gradient");
      const preview = document.createElement("span");
      preview.id = "type-gradient-preview";
      preview.className = "gradient-trigger-bar";
      const label = document.createElement("span");
      label.id = "type-gradient-label";
      label.className = "gradient-trigger-label";
      const chevron = document.createElement("i");
      chevron.dataset.lucide = "chevron-down";
      chevron.className = "gradient-trigger-chevron";
      trigger.appendChild(preview);
      trigger.appendChild(label);
      trigger.appendChild(chevron);

      const panel = document.createElement("div");
      panel.className = "gradient-popover";
      panel.hidden = true;

      const close = function (): void {
        panel.hidden = true;
        openGradientPopover = null;
        openGradientWrap = null;
      };

      const head = document.createElement("div");
      head.className = "font-picker-panel-head";
      const title = document.createElement("span");
      title.className = "font-picker-panel-title";
      title.textContent = i18n.t("type.gradient");
      const closeBtn = document.createElement("button");
      closeBtn.type = "button";
      closeBtn.className = "font-picker-close";
      closeBtn.textContent = "✕";
      closeBtn.addEventListener("click", function (e) {
        e.stopPropagation();
        close();
      });
      head.appendChild(title);
      head.appendChild(closeBtn);
      panel.appendChild(head);

      const body = document.createElement("div");
      body.className = "gradient-popover-body";

      // Presets grid
      const presetLabel = document.createElement("span");
      presetLabel.className = "type-field-label";
      presetLabel.textContent = i18n.t("type.gradientPresets");
      body.appendChild(presetLabel);

      const presetGrid = document.createElement("div");
      presetGrid.className = "gradient-preset-grid";
      for (const preset of GRADIENT_PRESETS) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "gradient-preset-swatch";
        btn.dataset.gradPreset = preset.id;
        btn.title = preset.label;
        btn.style.background = gradientCss({
          gradientStart: preset.stops[0].color,
          gradientEnd: preset.stops[preset.stops.length - 1].color,
          gradientStyle: preset.style,
          gradientAngle: preset.angle,
          gradientStops: preset.stops,
        });
        btn.addEventListener("click", function () {
          apply({
            gradientEnabled: true,
            gradientStart: preset.stops[0].color,
            gradientEnd: preset.stops[preset.stops.length - 1].color,
            gradientStyle: preset.style,
            gradientAngle: preset.angle,
            gradientStops: preset.stops.map((s) => ({ ...s })),
          });
        });
        presetGrid.appendChild(btn);
      }
      body.appendChild(presetGrid);

      // Style segmented control
      const styleLabel = document.createElement("span");
      styleLabel.className = "type-field-label";
      styleLabel.textContent = i18n.t("type.gradientStyle");
      body.appendChild(styleLabel);

      const styleSeg = document.createElement("div");
      styleSeg.className = "type-align-seg";
      const styles: Array<{ id: GradientStyle; key: string }> = [
        { id: "linear", key: "type.gradientLinear" },
        { id: "radial", key: "type.gradientRadial" },
        { id: "reflected", key: "type.gradientReflected" },
      ];
      for (const st of styles) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "type-align-btn gradient-style-btn";
        btn.dataset.gradStyle = st.id;
        btn.textContent = i18n.t(st.key);
        btn.addEventListener("click", function () {
          apply({ gradientEnabled: true, gradientStyle: st.id });
        });
        styleSeg.appendChild(btn);
      }
      body.appendChild(styleSeg);

      // Angle chips + numeric input
      const angleWrap = document.createElement("div");
      angleWrap.id = "type-gradient-angle-row";
      angleWrap.className = "flex flex-col gap-1";
      const angleLabel = document.createElement("span");
      angleLabel.className = "type-field-label";
      angleLabel.textContent = i18n.t("type.gradientAngle");
      angleWrap.appendChild(angleLabel);

      const angleRow = document.createElement("div");
      angleRow.className = "flex items-center gap-1";
      for (const deg of [0, 45, 90, 135, 180]) {
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = "type-step-btn gradient-angle-chip";
        chip.dataset.gradAngle = String(deg);
        chip.textContent = `${deg}°`;
        chip.addEventListener("click", function () {
          apply({ gradientEnabled: true, gradientAngle: deg });
        });
        angleRow.appendChild(chip);
      }
      const angleInput = document.createElement("input");
      angleInput.type = "number";
      angleInput.id = "type-gradient-angle";
      angleInput.className = "field-select type-width-num";
      angleInput.min = "-360";
      angleInput.max = "360";
      angleInput.step = "15";
      angleInput.addEventListener("change", function () {
        const v = parseFloat(this.value || "90");
        apply({
          gradientEnabled: true,
          gradientAngle: Number.isFinite(v) ? ((v % 360) + 360) % 360 : 90,
        });
      });
      angleRow.appendChild(angleInput);
      angleWrap.appendChild(angleRow);
      body.appendChild(angleWrap);

      // Start & End color wells (clears multi-stop preset back to 2-stop)
      const colorsGrid = grid("minmax(0,1fr) minmax(0,1fr)");
      colorsGrid.appendChild(this.gradientStartInput());
      colorsGrid.appendChild(this.gradientEndInput());
      body.appendChild(colorsGrid);

      panel.appendChild(body);
      wrap.appendChild(trigger);
      wrap.appendChild(panel);

      trigger.addEventListener("click", function (e) {
        e.stopPropagation();
        if (!panel.hidden) {
          close();
          return;
        }
        closeFontPicker();
        if (openGlowPopover) {
          openGlowPopover.hidden = true;
          openGlowPopover = null;
          openGlowWrap = null;
        }
        panel.hidden = false;
        const tr = trigger.getBoundingClientRect();
        const pr = panel.getBoundingClientRect();
        let left = tr.left - pr.width - 10;
        if (left < 8) left = Math.max(8, tr.left);
        let top = tr.top - 40;
        if (top + pr.height > window.innerHeight - 8) {
          top = Math.max(8, window.innerHeight - pr.height - 8);
        }
        panel.style.left = left + "px";
        panel.style.top = Math.max(8, top) + "px";
        openGradientPopover = panel;
        openGradientWrap = wrap;
      });

      return field(i18n.t("type.gradient"), wrap);
    },

    gradientReverseBtn(): HTMLElement {
      const button = document.createElement("button");
      button.id = "type-gradient-reverse";
      button.type = "button";
      button.className = "type-align-btn type-square-toggle self-end";
      button.innerHTML = '<i data-lucide="arrow-left-right"></i>';
      button.title = i18n.t("type.gradientReverse");
      button.addEventListener("click", function () {
        const page: Page | null = state.getActivePage();
        const layer = getSelectedTextLayer(page);
        const current = layer ? layer.typography : getGlobalTypography();
        apply({
          gradientEnabled: true,
          ...reverseGradient(current),
        });
      });
      return button;
    },

    gradientStartInput(): HTMLElement {
      const input = document.createElement("input");
      input.type = "color";
      input.id = "type-gradient-start";
      input.className = "type-color-well";
      input.title = i18n.t("type.gradientStart");
      input.addEventListener("input", function () {
        apply(
          {
            gradientEnabled: true,
            gradientStart: this.value,
            gradientStops: null,
          },
          { snapshot: false },
        );
      });
      input.addEventListener("change", function () {
        apply(
          {
            gradientEnabled: true,
            gradientStart: this.value,
            gradientStops: null,
          },
          { snapshot: true },
        );
      });
      return field(i18n.t("type.gradientStart"), input);
    },

    gradientEndInput(): HTMLElement {
      const input = document.createElement("input");
      input.type = "color";
      input.id = "type-gradient-end";
      input.className = "type-color-well";
      input.title = i18n.t("type.gradientEnd");
      input.addEventListener("input", function () {
        apply(
          {
            gradientEnabled: true,
            gradientEnd: this.value,
            gradientStops: null,
          },
          { snapshot: false },
        );
      });
      input.addEventListener("change", function () {
        apply(
          {
            gradientEnabled: true,
            gradientEnd: this.value,
            gradientStops: null,
          },
          { snapshot: true },
        );
      });
      return field(i18n.t("type.gradientEnd"), input);
    },
  };
}
