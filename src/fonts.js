import { createRequire } from "node:module";
import path from "node:path";
import { GlobalFonts } from "@napi-rs/canvas";

// Railway containers have no system fonts, so Arabic text would render as empty boxes.
// We register Noto Sans Arabic (bundled through npm) and use it for all transcript images.
const require = createRequire(import.meta.url);
const filesDirectory = path.join(
  path.dirname(require.resolve("@fontsource/noto-sans-arabic/package.json")),
  "files",
);

let registered = false;

export function registerFonts() {
  if (registered) return;
  registered = true;
  for (const [family, weight, subset] of [
    ["Kizer Arabic", 400, "arabic"],
    ["Kizer Arabic", 700, "arabic"],
    ["Kizer Latin", 400, "latin"],
    ["Kizer Latin", 700, "latin"],
  ]) {
    try {
      GlobalFonts.registerFromPath(
        path.join(filesDirectory, `noto-sans-arabic-${subset}-${weight}-normal.woff2`),
        `${family} ${weight}`,
      );
    } catch (error) {
      console.error(`Could not register font ${family} ${weight}:`, error.message);
    }
  }
}

registerFonts();

// Arabic first, then Latin/digits, then anything the system has.
export const fontStack = '"Kizer Arabic", "Kizer Latin", Arial, sans-serif';
