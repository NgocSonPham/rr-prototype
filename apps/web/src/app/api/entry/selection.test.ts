import { describe, expect, it } from "vitest"
import { selectAssets } from "./selection"
import type { SourceAsset } from "./website"

const asset = (kind: SourceAsset["kind"], url: string, data: string): SourceAsset => ({ kind, url, data })

describe("selectAssets", () => {
  it("preserves order by kind and across sources while dropping URL and data duplicates", () => {
    const logoA = asset("logos", "logo-a", "logo-a-data")
    const logoB = asset("logos", "logo-b", "logo-b-data")
    const imageA = asset("images", "image-a", "image-a-data")
    const imageB = asset("images", "image-b", "image-b-data")
    const result = selectAssets([
      {
        assets: [logoA, imageA, { ...logoA, data: "other-logo-data" }, { ...imageA, url: "other-image-url" }],
      },
      { assets: [logoB, imageB, { ...logoB, url: "logo-a" }, { ...imageB, data: "image-a-data" }] },
    ])
    expect(result.assets.filter((a) => a.kind === "logos")).toEqual([logoA, logoB])
    expect(result.assets.filter((a) => a.kind === "images")).toEqual([imageA, imageB])
    expect(result.assets).toHaveLength(4)
    expect(selectAssets([{}])).toEqual({ assets: [], assetFailures: 0 })
    expect(selectAssets([])).toEqual({ assets: [], assetFailures: 0 })
  })

  it("keeps at most three images", () => {
    const images = Array.from({ length: 5 }, (_, i) => asset("images", `image-${i}`, `image-data-${i}`))
    const result = selectAssets([{ assets: images.slice(0, 2) }, { assets: images.slice(2) }])
    expect(result.assets).toEqual(images.slice(0, 3))
  })

  it("prioritizes the first logo and cover before secondary logos under the data budget", () => {
    const firstLogo = asset("logos", "primary-logo", "a".repeat(1_400_000))
    const secondaryLogo = asset("logos", "secondary-logo", "b".repeat(1_400_000))
    const cover = asset("images", "cover", "c".repeat(1_400_000))
    const result = selectAssets([{ assets: [firstLogo, secondaryLogo, cover], assetFailures: 2 }])
    expect(result.assets).toEqual([firstLogo, cover])
    expect(result.assetFailures).toBe(3)
  })
})
