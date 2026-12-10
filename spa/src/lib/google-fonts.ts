import { FONT_LABELS, type DesignDocument } from "@pryntkit/design-schema";

const loadedFamilies = new Set<string>();

/** Load only the Google Fonts used by the current design, never the whole font library on every visit. */
export function loadDesignFonts(doc: DesignDocument): void {
  const codes = new Set<string>();
  for (const page of doc.pages) {
    for (const element of page.elements) {
      if ((element.type === "text" || element.type === "calendar") && element.fontFamily) codes.add(element.fontFamily);
    }
  }

  const names = [...codes]
    .filter((code) => code !== "sans" && code !== "serif" && code !== "display" && code !== "arial")
    .map((code) => FONT_LABELS[code as keyof typeof FONT_LABELS])
    .filter((name) => name && !loadedFamilies.has(name));
  if (!names.length) return;
  names.forEach((name) => loadedFamilies.add(name));

  const fontsOrigin = "https://fonts.googleapis.com";
  if (!document.querySelector(`link[data-font-preconnect="${fontsOrigin}"]`)) {
    const preconnect = document.createElement("link");
    preconnect.rel = "preconnect";
    preconnect.href = fontsOrigin;
    preconnect.dataset.fontPreconnect = fontsOrigin;
    document.head.append(preconnect);
  }
  if (!document.querySelector('link[data-font-preconnect="https://fonts.gstatic.com"]')) {
    const preconnect = document.createElement("link");
    preconnect.rel = "preconnect";
    preconnect.href = "https://fonts.gstatic.com";
    preconnect.crossOrigin = "anonymous";
    preconnect.dataset.fontPreconnect = "https://fonts.gstatic.com";
    document.head.append(preconnect);
  }

  const params = new URLSearchParams();
  names.forEach((name) => params.append("family", name));
  params.set("display", "swap");
  const stylesheet = document.createElement("link");
  stylesheet.rel = "stylesheet";
  stylesheet.href = `${fontsOrigin}/css2?${params.toString()}`;
  stylesheet.dataset.designFonts = names.join(",");
  document.head.append(stylesheet);
}
