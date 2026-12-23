import { createDropdown } from "../../ui/dropdown";
import * as i18n from "../../i18n";
import type { Typography } from "../../../types";

type ControlsOptions = {
  apply: (patch: Partial<Typography>, opts?: { snapshot?: boolean }) => void;
  getCurrentTypography: () => Typography;
};

export function createControls(options: ControlsOptions) {
  const { apply, getCurrentTypography } = options;
  const FONT_SIZE_PRESETS = [
    8, 9, 10, 12, 14, 16, 18, 20, 24, 28, 32, 36, 48, 64, 72, 96,
  ];
  const WEIGHTS = [400, 500, 600, 700, 800, 900];
  const strokeActive = (): boolean => {
    const t = getCurrentTypography();
    return !!t.strokeColor && t.strokeWidth > 0;
  };
  const currentStrokeWidth = (): number => {
    const input = document.getElementById(
      "type-stroke-width",
    ) as HTMLInputElement | null;
    return input ? parseFloat(input.value || "0") : 4;
  };
  const currentStrokeColor = (): string | null => {
    const input = document.getElementById(
      "type-stroke-color",
    ) as HTMLInputElement | null;
    return input ? input.value : "#ffffff";
  };
  return {
    grid(cols: string): HTMLElement {
      const div = document.createElement("div");
      div.style.display = "grid";
      div.style.gridTemplateColumns = cols;
      div.style.gap = "6px";
      return div;
    },

    field(labelText: string, control: HTMLElement): HTMLElement {
      const wrap = document.createElement("div");
      wrap.className = "flex flex-col gap-0.5 min-w-0";
      const label = document.createElement("span");
      label.className = "type-field-label";
      label.textContent = labelText;
      wrap.appendChild(label);
      wrap.appendChild(control);
      if (control instanceof HTMLSelectElement) {
        control.setAttribute("aria-label", labelText);
        createDropdown(control);
      }
      return wrap;
    },

    colorInput(): HTMLElement {
      const input = document.createElement("input");
      input.type = "color";
      input.id = "type-color";
      input.className = "type-color-well";
      input.value = "#111111";
      input.addEventListener("input", function () {
        apply({ color: this.value }, { snapshot: false });
      });
      input.addEventListener("change", function () {
        apply({ color: this.value }, { snapshot: true });
      });
      return input;
    },

    sizeField(): HTMLElement {
      const wrap = document.createElement("div");
      wrap.className = "flex";
      const input = document.createElement("input");
      input.type = "number";
      input.id = "type-size";
      input.className = "field-select w-full min-w-0";
      input.placeholder = i18n.t("type.auto");
      input.min = "4";
      input.max = "300";
      input.addEventListener("change", function () {
        const v = parseFloat(this.value);
        apply({
          fontSize: Number.isFinite(v) && v > 0 ? v : null,
        });
      });
      wrap.appendChild(input);

      const btn = document.createElement("button");
      btn.className = "type-size-btn";
      btn.innerHTML = "▾";
      btn.title = i18n.t("type.presets");
      btn.addEventListener("click", function () {
        const existing = document.getElementById("type-size-presets");
        if (existing) {
          existing.remove();
          return;
        }
        const menu = document.createElement("div");
        menu.id = "type-size-presets";
        menu.className = "type-size-menu";
        // Auto-fit option (reset to null = fit to box)
        const autoItem = document.createElement("button");
        autoItem.className = "type-size-item";
        autoItem.textContent = i18n.t("type.auto");
        autoItem.style.fontStyle = "italic";
        autoItem.addEventListener("click", function () {
          input.value = "";
          apply({ fontSize: null });
          menu.remove();
        });
        menu.appendChild(autoItem);
        FONT_SIZE_PRESETS.forEach(function (s) {
          const item = document.createElement("button");
          item.className = "type-size-item";
          item.textContent = String(s);
          item.addEventListener("click", function () {
            input.value = String(s);
            apply({ fontSize: s });
            menu.remove();
          });
          menu.appendChild(item);
        });
        wrap.appendChild(menu);
      });
      wrap.appendChild(btn);
      return wrap;
    },

    weightSelect(): HTMLElement {
      const sel = document.createElement("select");
      sel.id = "type-weight";
      sel.className = "field-select";
      WEIGHTS.forEach(function (w) {
        const opt = document.createElement("option");
        opt.value = String(w);
        opt.textContent = String(w);
        sel.appendChild(opt);
      });
      sel.addEventListener("change", function () {
        apply({ fontWeight: parseInt(this.value, 10) });
      });
      return sel;
    },

    styleSelect(): HTMLElement {
      const sel = document.createElement("select");
      sel.id = "type-style";
      sel.className = "field-select";
      for (const [value, key] of [
        ["normal", "type.styles.normal"],
        ["italic", "type.styles.italic"],
      ] as const) {
        const opt = document.createElement("option");
        opt.value = value;
        opt.textContent = i18n.t(key);
        sel.appendChild(opt);
      }
      sel.addEventListener("change", function () {
        apply({
          fontStyle: this.value as Typography["fontStyle"],
        });
      });
      return sel;
    },

    alignSegmented(): HTMLElement {
      const wrap = document.createElement("div");
      wrap.className = "type-align-seg";
      for (const [value, icon] of [
        ["left", "align-left"],
        ["center", "align-center"],
        ["right", "align-right"],
      ] as const) {
        const btn = document.createElement("button");
        btn.dataset.align = value;
        btn.className = "type-align-btn";
        btn.title = i18n.t(
          "type.align" + value.charAt(0).toUpperCase() + value.slice(1),
        );
        btn.innerHTML = '<i data-lucide="' + icon + '"></i>';
        btn.addEventListener("click", function () {
          apply({ align: value });
        });
        wrap.appendChild(btn);
      }
      return wrap;
    },

    vAlignSegmented(): HTMLElement {
      const wrap = document.createElement("div");
      wrap.className = "type-align-seg";
      const items = [
        ["top", "align-vertical-justify-start", "type.vAlignTop"],
        ["middle", "align-vertical-justify-center", "type.vAlignMiddle"],
        ["bottom", "align-vertical-justify-end", "type.vAlignBottom"],
      ] as const;
      for (const [value, icon, key] of items) {
        const btn = document.createElement("button");
        btn.dataset.valign = value;
        btn.className = "type-align-btn";
        btn.title = i18n.t(key);
        btn.innerHTML = '<i data-lucide="' + icon + '"></i>';
        btn.addEventListener("click", function () {
          apply({ verticalAlign: value });
        });
        wrap.appendChild(btn);
      }
      return wrap;
    },

    /** Border on/off toggle — works on the selected layer, or the global
     * default when nothing is selected. */
    strokeToggle(): HTMLElement {
      const toggle = document.createElement("button");
      toggle.id = "type-stroke-on";
      toggle.className = "type-align-btn type-square-toggle";
      toggle.innerHTML = '<i data-lucide="square"></i>';
      toggle.title = i18n.t("type.strokeColor");
      toggle.addEventListener("click", function () {
        if (strokeActive()) {
          apply({ strokeColor: null, strokeWidth: 0 });
        } else {
          apply({
            strokeColor: currentStrokeColor(),
            strokeWidth: Math.max(1, currentStrokeWidth()),
          });
        }
      });
      return toggle;
    },

    strokeColorInput(): HTMLElement {
      const input = document.createElement("input");
      input.type = "color";
      input.id = "type-stroke-color";
      input.className = "type-color-well type-color-well-flex";
      input.value = "#ffffff";
      input.addEventListener("input", function () {
        apply(
          {
            strokeColor: this.value,
            strokeWidth: Math.max(1, currentStrokeWidth()),
          },
          { snapshot: false },
        );
      });
      input.addEventListener("change", function () {
        apply(
          {
            strokeColor: this.value,
            strokeWidth: Math.max(1, currentStrokeWidth()),
          },
          { snapshot: true },
        );
      });
      return input;
    },

    strokeActive,

    strokeWidth(): HTMLElement {
      const minus = document.createElement("button");
      minus.className = "type-step-btn";
      minus.textContent = "−";
      const num = document.createElement("input");
      num.type = "number";
      num.id = "type-stroke-width";
      num.className = "field-select type-width-num";
      num.min = "0";
      num.max = "20";
      num.step = "1";
      const plus = document.createElement("button");
      plus.className = "type-step-btn";
      plus.textContent = "+";
      minus.addEventListener("click", function () {
        num.value = String(Math.max(0, parseFloat(num.value || "0") - 1));
        num.dispatchEvent(new Event("change"));
      });
      plus.addEventListener("click", function () {
        num.value = String(parseFloat(num.value || "0") + 1);
        num.dispatchEvent(new Event("change"));
      });
      num.addEventListener("change", function () {
        const v = Math.max(0, parseFloat(this.value || "0"));
        apply({
          strokeWidth: v,
          strokeColor: v > 0 ? currentStrokeColor() : null,
        });
      });
      const wrap = document.createElement("div");
      wrap.className = "flex items-center gap-1 type-stepper type-stepper-w";
      wrap.appendChild(minus);
      wrap.appendChild(num);
      wrap.appendChild(plus);
      return wrap;
    },

    currentStrokeWidth,
    currentStrokeColor,

    rotationField(): HTMLElement {
      const wrap = document.createElement("div");
      wrap.className = "flex items-center gap-1 type-stepper type-stepper-r";
      const minus = document.createElement("button");
      minus.className = "type-step-btn";
      minus.textContent = "−";
      const num = document.createElement("input");
      num.type = "number";
      num.id = "type-rotation";
      num.className = "field-select type-width-num";
      num.min = "-45";
      num.max = "45";
      num.step = "1";
      num.value = "0";
      const plus = document.createElement("button");
      plus.className = "type-step-btn";
      plus.textContent = "+";
      const reset = document.createElement("button");
      reset.id = "type-rotation-reset";
      reset.className = "type-step-btn";
      reset.textContent = "↺";
      reset.title = i18n.t("type.rotationReset");
      const commit = function (): void {
        const v = Math.max(-45, Math.min(45, parseFloat(num.value || "0")));
        apply({ rotation: Number.isFinite(v) ? v : 0 });
      };
      minus.addEventListener("click", function () {
        num.value = String(Math.max(-45, parseFloat(num.value || "0") - 1));
        commit();
      });
      plus.addEventListener("click", function () {
        num.value = String(Math.min(45, parseFloat(num.value || "0") + 1));
        commit();
      });
      reset.addEventListener("click", function () {
        num.value = "0";
        commit();
      });
      num.addEventListener("change", commit);
      wrap.appendChild(minus);
      wrap.appendChild(num);
      wrap.appendChild(plus);
      wrap.appendChild(reset);
      return wrap;
    },
  };
}
