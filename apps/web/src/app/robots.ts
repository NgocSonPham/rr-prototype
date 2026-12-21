import type { MetadataRoute } from "next"
import { path, productionOrigin } from "../lib/product-seo"

export const dynamic = "force-static"

export default function robots(): MetadataRoute.Robots {
  const origin = productionOrigin()
  const rules = { userAgent: "*", disallow: "/" }
  if (!origin) return { rules }
  return {
    rules: { ...rules, allow: ["/$", "/brand-kit", path + "$", "/_next/static/", "/og.png", "/favicon", "/app-", "/revenuesrocket.svg", "/manifest.webmanifest", "/sitemap.xml", "/llms.txt"] },
    sitemap: origin + "/sitemap.xml",
  }
}
