import { createRequire } from "node:module";
import path from "node:path";
import { GlobalFonts } from "@napi-rs/canvas";

// Railway containers have no system fonts, so we bundle our own through npm:
// Noto Sans (Latin letters, digits, punctuation) and Noto Sans Arabic (Arabic script).
const require = createRequire(import.meta.url);
const filesOf = (packageName) =>
  path.join(path.dirname(require.resolve(`${packageName}/package.json`)), "files");
const latinFiles = filesOf("@fontsource/noto-sans");
const arabicFiles = filesOf("@fontsource/noto-sans-arabic");

let registered = false;

export function registerFonts() {
  if (registered) return;
  registered = true;
  const fonts = [
    ["Kizer Latin", path.join(latinFiles, "noto-sans-latin-700-normal.woff2")],
    ["Kizer Latin", path.join(latinFiles, "noto-sans-latin-400-normal.woff2")],
    ["Kizer Arabic", path.join(arabicFiles, "noto-sans-arabic-arabic-700-normal.woff2")],
    ["Kizer Arabic", path.join(arabicFiles, "noto-sans-arabic-arabic-400-normal.woff2")],
  ];
  for (const [family, file] of fonts) {
    try {
      if (!GlobalFonts.registerFromPath(file, family)) console.error(`Font was not loaded: ${file}`);
    } catch (error) {
      console.error(`Could not register font ${file}:`, error.message);
    }
  }
}

registerFonts();

// Latin first, then Arabic; the renderer falls back glyph by glyph.
export const fontStack = '"Kizer Latin", "Kizer Arabic", sans-serif';
