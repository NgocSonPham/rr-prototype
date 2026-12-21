import { describe, expect, it } from "vitest"
import { changeImages, checkImage, gallery } from "./media"
import { createProject } from "./adapter"

describe("gallery", () => {
  it("defaults to empty logos and images when the project has no gallery", () => {
    const p = createProject("p", "o")
    expect(gallery(p)).toEqual({ logos: [], images: [] })
    const stored = {
      logos: [{ id: "l1", name: "logo.png" }],
      images: [{ id: "i1", name: "cover.webp" }],
    }
    expect(gallery({ ...p, gallery: stored })).toBe(stored)
  })

  it("supports replace, delete and the three-file cap", () => {
    const items = [
      { id: "a", name: "a.png" },
      { id: "b", name: "b.png" },
    ]
    expect(changeImages(items, 0, { id: "c", name: "c.png" })).toEqual([
      { id: "c", name: "c.png" },
      { id: "b", name: "b.png" },
    ])
    expect(changeImages(items, 0)).toEqual([{ id: "b", name: "b.png" }])
    const full = changeImages(items, 2, { id: "d", name: "d.png" })
    expect(full).toHaveLength(3)
    expect(() => changeImages(full, 3, { id: "e", name: "e.png" })).toThrow()
    expect(() => changeImages(full, 0, { id: "e", name: "e.png" })).not.toThrow()
    expect(() => changeImages(items, 3, { id: "e", name: "e.png" })).toThrow()
  })
})

describe("checkImage", () => {
  it("rejects unsupported types and oversized files before reading bytes", async () => {
    const file = (type: string, size: number) => ({ type, size }) as unknown as File
    await expect(checkImage(file("text/plain", 1))).rejects.toThrow("PNG, JPEG or WebP")
    await expect(checkImage(file("image/png", 5 * 1024 * 1024 + 1))).rejects.toThrow("5 MB")
  })
})
