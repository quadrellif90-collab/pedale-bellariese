import type { NextConfig } from "next";

// La Content-Security-Policy è in `src/proxy.ts` (nonce per request): non aggiungerla qui,
// due header CSP si intersecano e rendono illeggibili i report.
const nextConfig: NextConfig = {
  // Build autonoma per Docker: `.next/standalone/server.js` parte con `node server.js`,
  // senza `next start` e senza il resto dei sorgenti nell'immagine.
  output: "standalone",
  serverExternalPackages: ["node-appwrite", "xlsx"],
  images: { unoptimized: true },
  experimental: {
    serverActions: {
      bodySizeLimit: "45mb",
    },
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
          { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
        ],
      },
    ];
  },
};

export default nextConfig;
