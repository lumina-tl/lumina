/** Resolve user font family name → PostScript name for PSD text layers. */
import { state } from "../../state";
import { internalFontName } from "../../utils/font-loader";

const _cache = new Map<
  string,
  { name: string; fauxBold: boolean; fauxItalic: boolean }
>();

/**
 * PSD needs the exact PostScript name embedded in the font file.
 * We read it at scan time (nameID 6) and store it in FontInfo.postScriptName.
 */
export function resolvePsFont(
  family: string | null,
  fontWeight = 400,
  italic = false,
): string {
  return resolvePsFontStyle(family, fontWeight, italic).name;
}

export function resolvePsFontStyle(
  family: string | null,
  fontWeight = 400,
  italic = false,
): { name: string; fauxBold: boolean; fauxItalic: boolean } {
  if (!family) {
    return {
      name: "ArialMT",
      fauxBold: fontWeight >= 700,
      fauxItalic: italic,
    };
  }
  const cacheKey = `${family}|${fontWeight}|${italic}`;
  const cached = _cache.get(cacheKey);
  const bold = fontWeight >= 700;
  if (cached) return cached;

  const fontList = state.fontList || [];

  // Find the font entry matching family + weight + italic
  const entry = fontList.find(
    (f) =>
      (internalFontName(f.family) === family ||
        f.family.toLowerCase() === family.toLowerCase()) &&
      f.weight === (bold ? 700 : 400) &&
      f.italic === italic,
  );

  // Use the real PostScript name if we have it
  if (entry?.postScriptName) {
    const resolved = {
      name: entry.postScriptName,
      fauxBold: false,
      fauxItalic: false,
    };
    _cache.set(cacheKey, resolved);
    return resolved;
  }

  // Fallback: match family only, use its PostScript name
  const familyEntry = fontList.find(
    (f) =>
      internalFontName(f.family) === family ||
      f.family.toLowerCase() === family.toLowerCase(),
  );
  if (familyEntry?.postScriptName) {
    const resolved = {
      name: familyEntry.postScriptName,
      fauxBold: bold && familyEntry.weight !== 700,
      fauxItalic: italic && !familyEntry.italic,
    };
    _cache.set(cacheKey, resolved);
    return resolved;
  }

  // Last resort: derive from family name
  let name = family;
  if (family.startsWith("lumina-")) {
    name = family
      .replace(/^lumina-/, "")
      .split("-")
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(" ");
  }
  const psName = name.replace(/\s+/g, "");
  const resolved = { name: psName, fauxBold: bold, fauxItalic: italic };
  _cache.set(cacheKey, resolved);
  return resolved;
}
