import type { MetadataRoute } from "next"
import { brand, description, theme, title } from "../lib/product-seo"

export const dynamic = "force-static"

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: title,
    short_name: brand,
    description,
    start_url: "/app",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: theme,
    icons: [180, 512].map((size) => ({
      src: `/app-${size}.png`,
      sizes: `${size}x${size}`,
      type: "image/png",
    })),
  }
}
