import { beforeEach, describe, expect, it, vi } from "vitest"
import type { Project } from "./adapter"
import { sourceGallery } from "./source-gallery"

type ImageRecord = { id: string; name: string }

const media = vi.hoisted(() => ({
  writeImage: vi.fn<(p: Project, file: unknown, signal?: AbortSignal) => Promise<ImageRecord>>(),
  deleteImage: vi.fn<(p: Project, image: ImageRecord) => Promise<void>>(),
}))

vi.mock("./media", () => ({
  writeImage: media.writeImage,
  deleteImage: media.deleteImage,
}))

const project = { id: "project-1", name: "Test Project" } as unknown as Project

const makeAsset = () => ({
  kind: "images",
  url: "https://example.com/a.png",
  data: "data:image/png;base64,YQ==",
})

describe("sourceGallery", () => {
  beforeEach(() => {
    media.writeImage.mockReset()
    media.deleteImage.mockReset()
    media.deleteImage.mockResolvedValue(undefined)
  })

  it("rejects with AbortError, rolls back both written images, and never writes a third when aborted during the second write", async () => {
    const controller = new AbortController()
    const first: ImageRecord = { id: "image-1", name: "a-1.png" }
    const second: ImageRecord = { id: "image-2", name: "a-2.png" }

    media.writeImage.mockResolvedValueOnce(first).mockImplementationOnce(async () => {
      controller.abort()
      return second
    })

    const assets = [makeAsset(), makeAsset(), makeAsset()]
    const result = Promise.resolve().then(() => sourceGallery(project, assets, controller.signal))

    await expect(result).rejects.toMatchObject({ name: "AbortError" })

    expect(media.writeImage).toHaveBeenCalledTimes(2)

    expect(media.deleteImage).toHaveBeenCalledTimes(2)
    expect(media.deleteImage).toHaveBeenCalledWith(project, expect.objectContaining(first))
    expect(media.deleteImage).toHaveBeenCalledWith(project, expect.objectContaining(second))
    expect(media.deleteImage.mock.calls.map(([, image]) => image.id).sort()).toEqual(["image-1", "image-2"])
  })

  it("rejects with AbortError before writing anything when the signal is already aborted", async () => {
    const controller = new AbortController()
    controller.abort()

    const result = Promise.resolve().then(() =>
      sourceGallery(project, [makeAsset(), makeAsset(), makeAsset()], controller.signal),
    )

    await expect(result).rejects.toMatchObject({ name: "AbortError" })

    expect(media.writeImage).not.toHaveBeenCalled()
    expect(media.deleteImage).not.toHaveBeenCalled()
  })
})
