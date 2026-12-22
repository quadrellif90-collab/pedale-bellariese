import { ImageResponse } from "next/og";

export const alt = "ASD Pedale Bellariese · Ciclismo a Bellaria-Igea Marina";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          padding: "72px 84px",
          background: "#001319",
          color: "#f7f7f7",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 18, color: "#1DBECF", fontSize: 30, fontWeight: 700, letterSpacing: 6 }}>
          ASD · BELLARIA-IGEA MARINA
        </div>
        <div style={{ display: "flex", flexDirection: "column", marginTop: 28, fontSize: 118, fontWeight: 800, lineHeight: 0.98, letterSpacing: -2 }}>
          <div>PEDALE</div>
          <div>BELLARIESE</div>
        </div>
        <div style={{ marginTop: 34, fontSize: 38, color: "rgba(247,247,247,0.78)" }}>
          Uscite in gruppo, eventi e tesseramento
        </div>
        <div style={{ marginTop: 48, width: 220, height: 10, background: "#1DBECF", borderRadius: 5 }} />
      </div>
    ),
    size,
  );
}
