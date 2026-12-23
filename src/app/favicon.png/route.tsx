import { ImageResponse } from "next/og";

export const runtime = "edge";

/** Favicon del sito: monogramma PB, lo stesso dell'icona PWA (fondo scuro, cyano). */
export function GET() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#001319",
          color: "#1DBECF",
          fontSize: 84,
          fontWeight: 800,
          letterSpacing: -2,
          fontFamily: "sans-serif",
        }}
      >
        PB
      </div>
    ),
    { width: 192, height: 192 },
  );
}
