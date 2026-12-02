import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** Directory with the bundled OFL fonts (Inter, Lora), shipped with this package. */
export const FONT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../fonts");

export function fontFiles(): string[] {
  if (!existsSync(FONT_DIR)) throw new Error(`Bundled fonts not found in ${FONT_DIR}`);
  return readdirSync(FONT_DIR)
    .filter((f) => f.endsWith(".ttf"))
    .map((f) => path.join(FONT_DIR, f));
}

const INTER: Record<number, string> = {
  400: "Inter_400Regular",
  500: "Inter_500Medium",
  600: "Inter_600SemiBold",
  700: "Inter_700Bold",
  800: "Inter_800ExtraBold",
};

/** Exact font face for a family/weight/style, choosing the nearest available file. */
export function fontFace(family: "sans" | "serif" | "display", weight: number, italic: boolean): string {
  if (family === "serif") {
    const bold = weight >= 600;
    return `Lora_${bold ? "700Bold" : "400Regular"}${italic ? "_Italic" : ""}`;
  }
  if (italic) return "Inter_400Regular_Italic";
  const available = [400, 500, 600, 700, 800];
  const nearest = available.reduce((a, b) => (Math.abs(b - weight) < Math.abs(a - weight) ? b : a));
  return INTER[nearest]!;
}
