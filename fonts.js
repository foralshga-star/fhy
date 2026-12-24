// الخطوط تنزل تلقائياً مع npm install، ما تحتاج ترفع مجلد
import { createRequire } from "node:module";
import path from "node:path";
import { GlobalFonts } from "@napi-rs/canvas";

const require = createRequire(import.meta.url);

for (const [pkg, subset, family] of [
  ["noto-sans", "latin", "Kizer Latin"],
  ["noto-sans-arabic", "arabic", "Kizer Arabic"],
]) {
  const folder = path.dirname(require.resolve(`@fontsource/${pkg}/package.json`));
  for (const weight of [400, 700]) {
    const file = path.join(folder, "files", `${pkg}-${subset}-${weight}-normal.woff2`);
    if (!GlobalFonts.registerFromPath(file, family)) console.warn(`Could not load font: ${file}`);
  }
}

export const fontFamily = '"Kizer Latin", "Kizer Arabic", sans-serif';
