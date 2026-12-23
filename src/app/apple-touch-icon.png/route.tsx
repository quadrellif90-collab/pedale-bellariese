import { ImageResponse } from "next/og";

export const runtime = "edge";

/** Icona Apple touch (180×180): stesso monogramma PB del favicon e dell'icona PWA. */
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
          fontSize: 78,
          fontWeight: 800,
          letterSpacing: -2,
          fontFamily: "sans-serif",
        }}
      >
        PB
      </div>
    ),
    { width: 180, height: 180 },
  );
}
