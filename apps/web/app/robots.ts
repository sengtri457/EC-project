import type { MetadataRoute } from "next";
import { getSiteOrigin } from "@/lib/seo";

export default function robots(): MetadataRoute.Robots {
  const origin = getSiteOrigin();
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/catalog", "/products/"],
        disallow: [
          "/admin",
          "/api",
          "/cart",
          "/checkout",
          "/invoice",
          "/account",
          "/login",
          "/orders",
        ],
      },
    ],
    sitemap: `${origin}/sitemap.xml`,
    host: origin,
  };
}
