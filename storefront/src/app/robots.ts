import type { MetadataRoute } from "next";
import { getEnv } from "@/lib/env";

/** Public pages are open to search engines; a visitor's own pages and the API are not. */
export default function robots(): MetadataRoute.Robots {
  const { siteUrl } = getEnv();
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/api/", "/account", "/auth/", "/cart", "/orders"],
    },
    sitemap: `${siteUrl}/sitemap.xml`,
  };
}
