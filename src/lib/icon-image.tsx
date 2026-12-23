import "server-only";
import { readFileSync } from "node:fs";
import path from "node:path";
import { ImageResponse } from "next/og";

/** Logo PB pixelato della testata del sito, lo stesso di `BrandMark`.
 *  Nell'icona va incorporato come data URI: Satori non accetta percorsi relativi. */
const LOGO_PATH = path.join(process.cwd(), "public", "images", "loghi", "pb-pixel.svg");
const LOGO_RATIO = 34.597414 / 53.930665;

/** Icona quadrata con il logo PB della pagina (cyano su fondo scuro), non una scritta.
 *  La larghezza lascia il logo dentro l'area sicura delle icone maskable (80%):
 *  la usa l'icona PWA /icon-512.png; favicon e icona Apple touch sono le PNG del
 *  progetto (public/favicon.png e public/apple-touch-icon.png). */
export function brandIconResponse(size: number): ImageResponse {
  const logoSrc = `data:image/svg+xml;base64,${readFileSync(LOGO_PATH).toString("base64")}`;
  const width = Math.round(size * 0.62);
  const height = Math.round(width * LOGO_RATIO);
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
        }}
      >
        <img src={logoSrc} width={width} height={height} alt="" />
      </div>
    ),
    { width: size, height: size },
  );
}
