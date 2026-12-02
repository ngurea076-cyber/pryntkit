import { ImageResponse } from "next/og";
import { DEFAULT_TITLE, SITE_NAME } from "@/lib/seo";

/** Default link preview for pages without their own image (flat, no gradients). */
export const alt = `${SITE_NAME}: ${DEFAULT_TITLE}`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "center", padding: 96, background: "#171a20", color: "#ffffff" }}>
        <div style={{ fontSize: 28, letterSpacing: 8, textTransform: "uppercase", opacity: 0.7 }}>{SITE_NAME}</div>
        <div style={{ fontSize: 84, fontWeight: 600, marginTop: 24 }}>Design. Download. Print.</div>
        <div style={{ fontSize: 34, marginTop: 28, opacity: 0.85, maxWidth: 960 }}>
          Posters, flyers, business cards, invitations and certificates. Customize online, printed in Nairobi.
        </div>
      </div>
    ),
    size,
  );
}
