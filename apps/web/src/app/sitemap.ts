import type { MetadataRoute } from "next"
import { productionOrigin, publicPages } from "../lib/product-seo"

export const dynamic = "force-static"

export default function sitemap(): MetadataRoute.Sitemap {
  const origin = productionOrigin()
  if (!origin) return []
  return publicPages.map((page) => ({
    url: origin + page.path,
    changeFrequency: page.changeFrequency,
    priority: page.priority,
  }))
}
