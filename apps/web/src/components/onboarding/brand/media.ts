import type { Project } from "./adapter"

export type MediaKind = "logos" | "images"
export type BrandImage = { unavailable?: boolean; assetId?: string; id: string; name: string; source?: string }
export type Gallery = Record<MediaKind, BrandImage[]>

export function gallery(p: Project): Gallery {
  return p.gallery ?? { logos: [], images: [] }
}

export function changeImages(items: BrandImage[], index: number, item?: BrandImage) {
  if (index < 0 || index > items.length || index >= 3)
    throw new Error("Keep up to three files in each group.")
  const next = [...items]
  if (item) next[index] = item
  else next.splice(index, 1)
  return next
}

export async function checkImage(file: File) {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type))
    throw new Error("Choose a PNG, JPEG or WebP image.")
  if (file.size > 5 * 1024 * 1024) throw new Error("Choose an image up to 5 MB.")
  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer())
  const matches = (start: number, ...values: number[]) =>
    values.every((v, i) => header[start + i] === v)
  const valid =
    file.type === "image/jpeg"
      ? matches(0, 255, 216, 255)
      : file.type === "image/png"
        ? matches(0, 137, 80, 78, 71, 13, 10, 26, 10)
        : matches(0, 82, 73, 70, 70) && matches(8, 87, 69, 66, 80)
  if (!valid) throw new Error("This file does not match its image type.")
  const bitmap = await createImageBitmap(file).catch(() => null)
  if (!bitmap) throw new Error("This image could not be opened.")
  const pixels = bitmap.width * bitmap.height
  bitmap.close()
  if (pixels > 24000000) throw new Error("Choose an image under 24 megapixels.")
}

// IndexedDB keeps the binary out of localStorage.
type ImageScope = Pick<Project, "organizationId" | "id">

function imageStore(
  p: ImageScope,
  id: string,
  action: "read" | "write" | "delete",
  blob?: { type: string; bytes: ArrayBuffer },
) {
  return new Promise<Blob | undefined>((resolve, reject) => {
    const request = indexedDB.open("rr-intake-images", 1)
    request.onupgradeneeded = () => request.result.createObjectStore("images")
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const db = request.result
      const tx = db.transaction("images", action === "read" ? "readonly" : "readwrite")
      const store = tx.objectStore("images")
      const key = [p.organizationId, p.id, id]
      const read = action === "read" ? store.get(key) : undefined
      if (action === "write" && blob) store.put(blob, key)
      if (action === "delete") store.delete(key)
      tx.oncomplete = () => {
        const result = read?.result
        resolve(result?.bytes ? new Blob([result.bytes], { type: result.type }) : result)
      }
      tx.onabort = () => reject(tx.error)
      db.close()
    }
  })
}

export const readImage = (scope: ImageScope, file: BrandImage) =>
  imageStore(scope, file.id, "read")

export async function writeImage(p: Project, file: File, signal?: AbortSignal) {
  await checkImage(file)
  signal?.throwIfAborted()
  const image = { id: crypto.randomUUID(), name: file.name }
  // Private WebKit contexts can store bytes even when Blob serialization is unavailable.
  const bytes = await file.arrayBuffer()
  signal?.throwIfAborted()
  await imageStore(p, image.id, "write", { type: file.type, bytes })
  return image
}

export async function deleteImage(p: Project, file: BrandImage | undefined) {
  if (file) await imageStore(p, file.id, "delete")
}
