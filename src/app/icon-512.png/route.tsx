import { ImageResponse } from "next/og";

export const runtime = "edge";

/** Icona PWA 512 generata (installabilita): monogramma club su fondo scuro. */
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
          fontSize: 220,
          fontWeight: 800,
          fontFamily: "sans-serif",
        }}
      >
        PB
      </div>
    ),
    { width: 512, height: 512 },
  );
}
