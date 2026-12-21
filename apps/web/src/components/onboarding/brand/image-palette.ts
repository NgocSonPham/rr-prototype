import type { Project } from "./adapter"
import { readImage, type BrandImage } from "./media"

// Downsample locally. Rank recurring colors without counting transparent margins.
export async function samplePalette(project: Project, file: BrandImage) {
  const blob = await readImage(project, file)
  if (!blob) return []
  const bitmap = await createImageBitmap(blob)
  try {
    const canvas = document.createElement("canvas")
    canvas.width = canvas.height = 48
    const ctx = canvas.getContext("2d")
    if (!ctx) return []
    ctx.drawImage(bitmap, 0, 0, 48, 48)
    const pixels = ctx.getImageData(0, 0, 48, 48).data
    const buckets = new Map<number, { color: string; count: number }>()
    for (let i = 0; i < pixels.length; i += 4) {
      const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2]
      if (pixels[i + 3] < 192 || Math.min(r, g, b) > 235) continue
      const key = (r >> 5) * 64 + (g >> 5) * 8 + (b >> 5)
      const bucket = buckets.get(key)
      if (bucket) bucket.count++
      else buckets.set(key, { color: "#" + [r,g,b].map(c => c.toString(16).padStart(2,"0")).join(""), count: 1 })
    }
    return [...buckets.values()].sort((a,b) => b.count - a.count).slice(0, 5).map(item => item.color)
  } finally {
    bitmap.close()
  }
}
