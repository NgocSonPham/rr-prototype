import { deleteImage, writeImage, type BrandImage, type Gallery } from "./media"
import type { Project } from "./adapter"
type Entry = { kind: "logos" | "images"; url: string; data: string }
const MIMES = [
  { prefix: "data:image/png;base64,", type: "image/png", ext: "png" },
  { prefix: "data:image/jpeg;base64,", type: "image/jpeg", ext: "jpg" },
  { prefix: "data:image/webp;base64,", type: "image/webp", ext: "webp" },
]
function valid(v: unknown): v is Entry {
  if (typeof v !== "object" || v === null) return false
  const kind: unknown = Reflect.get(v, "kind"),
    url: unknown = Reflect.get(v, "url"),
    data: unknown = Reflect.get(v, "data")
  return (kind === "logos" || kind === "images") && typeof url === "string" && typeof data === "string"
}
function named(url: string, ext: string): string {
  try {
    const seg = new URL(url).pathname.split("/").filter(Boolean).pop() ?? "image"
    const base = decodeURIComponent(seg)
      .replace(/\.[a-z0-9]+$/i, "")
      .replace(/[^a-z0-9_-]+/gi, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 80)
    return `${base || "image"}.${ext}`
  } catch {
    return `image.${ext}`
  }
}
function decode(data: string, prefix: string): Uint8Array<ArrayBuffer> | undefined {
  try {
    const raw = atob(data.slice(prefix.length)),
      bytes = new Uint8Array(raw.length)
    for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i)
    return raw.length ? bytes : undefined
  } catch {
    return undefined
  }
}
export async function sourceGallery(
  p: Project,
  assets: unknown,
  signal?: AbortSignal,
): Promise<Gallery | undefined> {
  if (!Array.isArray(assets)) return undefined
  const gallery: Gallery = { logos: [], images: [] }
  const created: BrandImage[] = []
  let total = 0
  try {
    signal?.throwIfAborted()
    for (const raw of assets) {
      if (total >= 6) break
      if (
        !valid(raw) ||
        gallery[raw.kind].length >= 3 ||
        !raw.url.startsWith("https://") ||
        raw.data.length >= 2100000
      )
        continue
      const mime = MIMES.find((m) => raw.data.startsWith(m.prefix))
      const bytes = mime ? decode(raw.data, mime.prefix) : undefined
      if (!mime || !bytes) continue
      try {
        signal?.throwIfAborted()
        const saved = await writeImage(
          p,
          new File([bytes], named(raw.url, mime.ext), { type: mime.type }),
          signal,
        )
        const record = { ...saved, source: raw.url }
        gallery[raw.kind].push(record)
        created.push(record)
        total += 1
        signal?.throwIfAborted()
      } catch (error) {
        if (signal?.aborted) throw error
        continue
      }
    }
  } catch (error) {
    if (signal?.aborted) {
      await Promise.allSettled(created.map((file) => deleteImage(p, file)))
    }
    throw error
  }
  return total ? gallery : undefined
}
