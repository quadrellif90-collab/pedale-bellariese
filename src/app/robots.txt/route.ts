import { siteUrl } from "@/lib/seo";

export const dynamic = "force-dynamic";

const DISALLOW = [
  "/area",
  "/gestione",
  "/api/",
  "/login",
  "/registrati",
  "/recupera-password",
  "/reimposta-password",
  "/verifica-email",
  "/mfa",
  "/disiscrizione",
];

/** robots.txt con cache lunga (cambia raramente): rotta esplicita per l'header Cache-Control. */
export function GET() {
  const body = [
    "User-Agent: *",
    "Allow: /",
    ...DISALLOW.map((path) => `Disallow: ${path}`),
    "",
    `Sitemap: ${siteUrl()}/sitemap.xml`,
    "",
  ].join("\n");
  return new Response(body, {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=86400, s-maxage=86400",
    },
  });
}
