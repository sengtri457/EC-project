import type { MetadataRoute } from "next";
import { serverGetProducts } from "@/lib/api";
import { getSiteOrigin } from "@/lib/seo";

export const dynamic = "force-dynamic";

const CATEGORY_PATHS = [
  "/catalog?audience=men",
  "/catalog?audience=women",
  "/catalog?audience=unisex",
  "/catalog?dept=clothes",
  "/catalog?dept=shoes",
  "/catalog?dept=accessories",
];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const origin = getSiteOrigin();
  const now = new Date();

  const staticEntries: MetadataRoute.Sitemap = [
    {
      url: origin,
      lastModified: now,
      changeFrequency: "daily",
      priority: 1,
    },
    {
      url: `${origin}/catalog`,
      lastModified: now,
      changeFrequency: "daily",
      priority: 0.9,
    },
    ...CATEGORY_PATHS.map((path) => ({
      url: `${origin}${path}`,
      lastModified: now,
      changeFrequency: "weekly" as const,
      priority: 0.7,
    })),
  ];

  try {
    const products = await serverGetProducts();
    const productEntries: MetadataRoute.Sitemap = products.map((product) => ({
      url: `${origin}/products/${product.id}`,
      lastModified: product.updatedAt ? new Date(product.updatedAt) : now,
      changeFrequency: "weekly",
      priority: 0.8,
    }));
    return [...staticEntries, ...productEntries];
  } catch {
    return staticEntries;
  }
}
