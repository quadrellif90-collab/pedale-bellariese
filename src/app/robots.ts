import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/seo";

export const dynamic = "force-dynamic";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/area", "/gestione", "/api/", "/login", "/registrati", "/recupera-password", "/reimposta-password", "/verifica-email", "/mfa", "/disiscrizione"],
      },
    ],
    sitemap: `${siteUrl()}/sitemap.xml`,
  };
}
