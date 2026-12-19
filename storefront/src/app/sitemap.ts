import type { MetadataRoute } from "next";
import { getCachedCatalog } from "@/lib/catalog";
import { getEnv } from "@/lib/env";

/** The public pages: home, each offering, how it's built, and the pages that earn points. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const { siteUrl } = getEnv();
  const { offerings } = await getCachedCatalog();
  return [
    { url: siteUrl, changeFrequency: "weekly", priority: 1 },
    ...offerings.map((o) => ({
      url: `${siteUrl}/services/${o.slug}`,
      changeFrequency: "monthly" as const,
      priority: 0.8,
    })),
    { url: `${siteUrl}/how-its-built`, changeFrequency: "monthly", priority: 0.6 },
    { url: `${siteUrl}/feedback`, changeFrequency: "yearly", priority: 0.3 },
    { url: `${siteUrl}/contact`, changeFrequency: "yearly", priority: 0.3 },
  ];
}
