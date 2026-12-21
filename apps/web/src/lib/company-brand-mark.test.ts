import { beforeEach, describe, expect, it, vi } from "vitest"

const mockAssetRequest = vi.hoisted(() => vi.fn())
vi.mock("./data/assets", () => ({
  assetRequest: mockAssetRequest,
}))
vi.mock("./data/client", () => ({
  IS_MOCK: false,
}))
vi.mock("./release", () => ({
  IS_RELEASE: false,
}))
vi.mock("./auth", () => ({
  useSession: () => ({ user: null }),
}))

import {
  getCachedCompanyBrandMark,
  invalidateCompanyBrandMark,
  loadCompanyBrandMark,
  resetCompanyBrandMarkCacheForTest,
} from "./company-brand-mark"

const USER_ID = "11111111-1111-4111-8111-111111111111"
const ORG_ID = "22222222-2222-4222-8222-222222222222"

describe("company-brand-mark", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    resetCompanyBrandMarkCacheForTest()
  })

  it("loads, caches, and deduplicates concurrent brandMark requests", async () => {
    mockAssetRequest.mockResolvedValueOnce({
      logoUrl: " https://storage.example/wo-icon.png?token=1 ",
      color: " #1B2A4A ",
      coverUrl: " https://storage.example/hero-landscape.webp?token=2 ",
    })

    const [a, b] = await Promise.all([
      loadCompanyBrandMark(USER_ID, ORG_ID),
      loadCompanyBrandMark(USER_ID, ORG_ID),
    ])

    expect(mockAssetRequest).toHaveBeenCalledTimes(1)
    expect(mockAssetRequest).toHaveBeenCalledWith(
      { user: USER_ID, company: ORG_ID, project: null, library: "company" },
      "brandMark",
    )
    expect(a).toEqual({
      logoUrl: "https://storage.example/wo-icon.png?token=1",
      color: "#1B2A4A",
      coverUrl: "https://storage.example/hero-landscape.webp?token=2",
    })
    expect(b).toEqual(a)
    expect(getCachedCompanyBrandMark(USER_ID, ORG_ID)).toEqual(a)

    const cached = await loadCompanyBrandMark(USER_ID, ORG_ID)
    expect(cached).toEqual(a)
    expect(mockAssetRequest).toHaveBeenCalledTimes(1)
  })

  it("re-fetches updated logo and color after invalidateCompanyBrandMark", async () => {
    mockAssetRequest
      .mockResolvedValueOnce({ logoUrl: "https://storage.example/old.png", color: "#245347" })
      .mockResolvedValueOnce({ logoUrl: "https://storage.example/new.png", color: "#1B2A4A" })

    const first = await loadCompanyBrandMark(USER_ID, ORG_ID)
    expect(first.logoUrl).toBe("https://storage.example/old.png")

    invalidateCompanyBrandMark(ORG_ID)
    expect(getCachedCompanyBrandMark(USER_ID, ORG_ID)).toBeNull()

    const second = await loadCompanyBrandMark(USER_ID, ORG_ID)
    expect(second).toEqual({ logoUrl: "https://storage.example/new.png", color: "#1B2A4A", coverUrl: null })
    expect(mockAssetRequest).toHaveBeenCalledTimes(2)
  })

  it("skips network requests for non-UUID user or org ids", async () => {
    const res = await loadCompanyBrandMark("demo", "org-1")
    expect(res).toEqual({ logoUrl: null, color: null, coverUrl: null })
    expect(mockAssetRequest).not.toHaveBeenCalled()
  })

  it("falls back cleanly to null values when storage request fails", async () => {
    mockAssetRequest.mockRejectedValueOnce(new Error("Storage unavailable"))
    const res = await loadCompanyBrandMark(USER_ID, ORG_ID)
    expect(res).toEqual({ logoUrl: null, color: null, coverUrl: null })
  })
})
