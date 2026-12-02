// Builds src/components/builder/icon-library.ts from lucide-react icon data.
// Usage (repo root): node apps/web/scripts/gen-icons.mjs <lucide-react>/dist/esm/icons apps/web/src/components/builder/icon-library.ts
import fs from "node:fs";
const dir = process.argv[2], out = process.argv[3];
const groups = {
  Contact: ["phone", "smartphone", "phone-call", "mail", "map-pin", "map", "navigation", "globe", "link", "at-sign", "message-circle", "message-square", "send", "contact", "qr-code", "wifi"],
  Events: ["calendar", "calendar-days", "calendar-heart", "clock", "alarm-clock", "ticket", "party-popper", "cake", "gift", "music", "mic", "camera", "sparkles", "crown", "trophy", "medal", "award", "balloon", "drama", "film"],
  Faith: ["church", "cross", "book-open", "hand-heart", "heart-handshake", "handshake", "users", "baby", "flower", "flower-2", "sun", "moon", "candlestick", "dove"],
  Business: ["briefcase", "building", "building-2", "store", "shopping-bag", "shopping-cart", "tag", "percent", "badge-percent", "credit-card", "banknote", "wallet", "truck", "package", "printer", "scissors", "wrench", "hammer", "car", "bus", "plane", "house", "key", "shield-check", "chart-line", "lightbulb", "rocket"],
  Food: ["utensils", "utensils-crossed", "coffee", "pizza", "beef", "drumstick", "wine", "beer", "cup-soda", "ice-cream-cone", "salad", "chef-hat", "sandwich", "soup", "croissant", "apple"],
  Education: ["graduation-cap", "school", "book", "pencil", "pen-tool", "backpack", "notebook-pen", "library", "microscope", "globe-2", "brain"],
  Health: ["stethoscope", "pill", "heart-pulse", "activity", "dumbbell", "bike", "hospital", "syringe", "leaf", "droplet"],
  Symbols: ["heart", "star", "check", "circle-check", "x", "plus", "minus", "info", "circle-alert", "thumbs-up", "smile", "arrow-right", "arrow-left", "arrow-up", "arrow-down", "chevron-right", "chevrons-right", "move-right", "zap", "flame", "music-2", "quote", "hash"],
};
const n = (v) => Number(v);
function toD([tag, a]) {
  switch (tag) {
    // A path's leading "m" is absolute on its own but would be relative once paths are joined.
    // A leading "m" is measured from 0,0 in its own path; once paths are joined it would be measured
    // from the previous path's end, so start from 0,0 explicitly (later pairs stay relative lines).
    case "path": return /^\s*m/.test(a.d) ? `M0 0${a.d.trim()}` : a.d;
    case "line": return `M${a.x1} ${a.y1}L${a.x2} ${a.y2}`;
    case "polyline": case "polygon": {
      const p = a.points.trim().split(/[\s,]+/);
      let d = `M${p[0]} ${p[1]}`;
      for (let i = 2; i < p.length; i += 2) d += `L${p[i]} ${p[i + 1]}`;
      return tag === "polygon" ? d + "Z" : d;
    }
    case "circle": case "ellipse": {
      const rx = n(a.r ?? a.rx), ry = n(a.r ?? a.ry), cx = n(a.cx), cy = n(a.cy);
      return `M${cx - rx} ${cy}a${rx} ${ry} 0 1 0 ${2 * rx} 0a${rx} ${ry} 0 1 0 ${-2 * rx} 0`;
    }
    case "rect": {
      const x = n(a.x ?? 0), y = n(a.y ?? 0), w = n(a.width), h = n(a.height), r = Math.min(n(a.rx ?? a.ry ?? 0), w / 2, h / 2);
      if (!r) return `M${x} ${y}h${w}v${h}h${-w}Z`;
      return `M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${-(w - 2 * r)}a${r} ${r} 0 0 1 ${-r} ${-r}v${-(h - 2 * r)}a${r} ${r} 0 0 1 ${r} ${-r}Z`;
    }
    default: throw new Error("unknown tag " + tag);
  }
}
const icons = [], missing = [];
for (const [group, names] of Object.entries(groups)) {
  for (const name of names) {
    const file = `${dir}/${name}.mjs`;
    if (!fs.existsSync(file)) { missing.push(name); continue; }
    let src = fs.readFileSync(file, "utf8");
    for (let hop = 0; hop < 3 && !src.includes("__iconData = {"); hop++) {
      const to = /from ['"]\.\/(.+?)\.mjs['"]/.exec(src);
      if (!to) break;
      src = fs.readFileSync(`${dir}/${to[1]}.mjs`, "utf8");
    }
    const m = /const __iconData = (\{[\s\S]*?\n\});/.exec(src);
    if (!m) { missing.push(name + "(alias)"); continue; }
    const data = Function(`return ${m[1]}`)();
    if (data.node.some(([, a]) => a.fill && a.fill !== "none")) { missing.push(name + "(filled)"); continue; }
    const d = data.node.map(toD).join("");
    if (!/^[MmLlHhVvCcSsQqTtAaZz0-9 .,\-eE]{1,20000}$/.test(d)) { missing.push(name + "(chars)"); continue; }
    const label = name.replace(/-\d$/, "").replace(/-/g, " ").replace(/^./, (c) => c.toUpperCase());
    icons.push({ key: name, label, group, d });
  }
}
const body = `/**
 * Line icons for templates, generated from Lucide (ISC licence, https://lucide.dev) — each icon's
 * shapes merged into one path in a 24 × 24 box, drawn with a 2-unit round stroke.
 * Regenerate with apps/web/scripts/gen-icons.mjs rather than editing by hand.
 */
export interface LibraryIcon {
  key: string;
  label: string;
  group: string;
  d: string;
}

export const ICON_GROUPS = ${JSON.stringify(Object.keys(groups))} as const;

export const ICONS: LibraryIcon[] = [
${icons.map((i) => `  ${JSON.stringify(i)},`).join("\n")}
];
`;
fs.writeFileSync(out, body);
console.log(icons.length, "icons; missing:", missing.join(", "));
