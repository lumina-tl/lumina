import type {
  GradientStop,
  GradientStyle,
  Typography,
} from "../../../../types";

export interface GradientPreset {
  id: string;
  label: string;
  style: GradientStyle;
  angle: number;
  stops: GradientStop[];
}

export const GRADIENT_PRESETS: GradientPreset[] = [
  {
    id: "ink-fade",
    label: "Ink Fade",
    style: "linear",
    angle: 180,
    stops: [
      { offset: 0, color: "#f4f4f5" },
      { offset: 0.55, color: "#71717a" },
      { offset: 1, color: "#18181b" },
    ],
  },
  {
    id: "soft-crimson",
    label: "Crimson",
    style: "linear",
    angle: 180,
    stops: [
      { offset: 0, color: "#fda4af" },
      { offset: 0.5, color: "#be123c" },
      { offset: 1, color: "#4c0519" },
    ],
  },
  {
    id: "warm-ember",
    label: "Ember",
    style: "linear",
    angle: 180,
    stops: [
      { offset: 0, color: "#fde68a" },
      { offset: 0.5, color: "#ea580c" },
      { offset: 1, color: "#7c2d12" },
    ],
  },
  {
    id: "champagne",
    label: "Gold",
    style: "linear",
    angle: 180,
    stops: [
      { offset: 0, color: "#fef3c7" },
      { offset: 0.42, color: "#d97706" },
      { offset: 0.72, color: "#78350f" },
      { offset: 1, color: "#f59e0b" },
    ],
  },
  {
    id: "steel",
    label: "Steel",
    style: "reflected",
    angle: 180,
    stops: [
      { offset: 0, color: "#e2e8f0" },
      { offset: 0.55, color: "#64748b" },
      { offset: 1, color: "#1e293b" },
    ],
  },
  {
    id: "ice-mist",
    label: "Ice Mist",
    style: "linear",
    angle: 180,
    stops: [
      { offset: 0, color: "#f0f9ff" },
      { offset: 0.5, color: "#7dd3fc" },
      { offset: 1, color: "#0369a1" },
    ],
  },
  {
    id: "dusk",
    label: "Dusk",
    style: "linear",
    angle: 135,
    stops: [
      { offset: 0, color: "#e9d5ff" },
      { offset: 0.5, color: "#9333ea" },
      { offset: 1, color: "#3b0764" },
    ],
  },
  {
    id: "rosewood",
    label: "Rose",
    style: "linear",
    angle: 135,
    stops: [
      { offset: 0, color: "#fbcfe8" },
      { offset: 0.5, color: "#db2777" },
      { offset: 1, color: "#500724" },
    ],
  },
  {
    id: "sage",
    label: "Sage",
    style: "linear",
    angle: 180,
    stops: [
      { offset: 0, color: "#dcfce7" },
      { offset: 0.5, color: "#10b981" },
      { offset: 1, color: "#064e3b" },
    ],
  },
  {
    id: "soft-glow",
    label: "Glow",
    style: "radial",
    angle: 90,
    stops: [
      { offset: 0, color: "#fafafa" },
      { offset: 0.55, color: "#c084fc" },
      { offset: 1, color: "#4c1d95" },
    ],
  },
];

export function getGradientStyle(
  typo: Pick<Typography, "gradientStyle">,
): GradientStyle {
  return typo.gradientStyle || "linear";
}

export function getGradientAngle(
  typo: Pick<Typography, "gradientAngle">,
): number {
  return typeof typo.gradientAngle === "number" &&
    Number.isFinite(typo.gradientAngle)
    ? typo.gradientAngle
    : 90;
}

export function baseGradientStops(
  typo: Pick<Typography, "gradientStart" | "gradientEnd" | "gradientStops">,
): GradientStop[] {
  if (typo.gradientStops && typo.gradientStops.length >= 2) {
    return typo.gradientStops
      .map((s) => ({
        offset: Math.max(0, Math.min(1, s.offset)),
        color: s.color,
      }))
      .sort((a, b) => a.offset - b.offset);
  }
  return [
    { offset: 0, color: typo.gradientStart || "#111111" },
    { offset: 1, color: typo.gradientEnd || "#e94560" },
  ];
}

/** Resolve stops for rendering; reflected mirrors stops symmetrically around 0.5. */
export function resolveGradientStops(
  typo: Pick<
    Typography,
    "gradientStart" | "gradientEnd" | "gradientStyle" | "gradientStops"
  >,
): GradientStop[] {
  const base = baseGradientStops(typo);
  if (getGradientStyle(typo) !== "reflected") return base;

  const left: GradientStop[] = [];
  const right: GradientStop[] = [];
  for (let i = base.length - 1; i >= 0; i--) {
    left.push({ offset: 0.5 - base[i].offset * 0.5, color: base[i].color });
  }
  for (let i = 0; i < base.length; i++) {
    // Skip duplicate center stop at offset 0
    if (i === 0 && base[0].offset === 0) continue;
    right.push({ offset: 0.5 + base[i].offset * 0.5, color: base[i].color });
  }
  return left.concat(right);
}

export function linearGradientPoints(
  w: number,
  h: number,
  angleDeg: number,
): { start: { x: number; y: number }; end: { x: number; y: number } } {
  const rad = (angleDeg * Math.PI) / 180;
  const dx = Math.sin(rad);
  const dy = -Math.cos(rad);
  const halfLen = (Math.abs(w * dx) + Math.abs(h * dy)) / 2;
  const cx = w / 2;
  const cy = h / 2;
  return {
    start: { x: cx - dx * halfLen, y: cy - dy * halfLen },
    end: { x: cx + dx * halfLen, y: cy + dy * halfLen },
  };
}

export function konvaGradientColorStops(
  stops: GradientStop[],
): Array<number | string> {
  const out: Array<number | string> = [];
  for (const s of stops) {
    out.push(s.offset, s.color);
  }
  return out;
}

export function gradientCss(
  typo: Pick<
    Typography,
    | "gradientStart"
    | "gradientEnd"
    | "gradientStyle"
    | "gradientAngle"
    | "gradientStops"
  >,
): string {
  const stops = resolveGradientStops(typo);
  const stopStr = stops
    .map((s) => `${s.color} ${Math.round(s.offset * 1000) / 10}%`)
    .join(", ");
  if (getGradientStyle(typo) === "radial") {
    return `radial-gradient(circle, ${stopStr})`;
  }
  return `linear-gradient(${getGradientAngle(typo)}deg, ${stopStr})`;
}

export function reverseGradient(
  typo: Pick<Typography, "gradientStart" | "gradientEnd" | "gradientStops">,
): Pick<Typography, "gradientStart" | "gradientEnd" | "gradientStops"> {
  const base = baseGradientStops(typo);
  const reversed = base
    .slice()
    .reverse()
    .map((s) => ({ offset: 1 - s.offset, color: s.color }));
  return {
    gradientStart: reversed[0].color,
    gradientEnd: reversed[reversed.length - 1].color,
    gradientStops: typo.gradientStops && typo.gradientStops.length >= 2 ? reversed : null,
  };
}
