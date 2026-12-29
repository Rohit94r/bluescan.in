import { ImageResponse } from "next/og";

export const alt = "Dark Scan: website security, SEO and blog scanner";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "center", padding: 90, background: "#090b10", color: "#e1e2ed" }}>
        <div style={{ fontSize: 96, letterSpacing: -3 }}>DARK SCAN</div>
        <div style={{ fontSize: 42, marginTop: 24, color: "#b4c5ff" }}>Check any website for security, SEO and blog health</div>
        <div style={{ width: 220, height: 10, marginTop: 48, background: "#2563eb", borderRadius: 5 }} />
      </div>
    ),
    size
  );
}
