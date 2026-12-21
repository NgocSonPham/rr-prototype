import { beforeEach, expect, it, vi } from "vitest"
import { createProject } from "./brand/adapter"
import { openBrand, saveCompanyBrand } from "./company-brand"

const rpc = vi.hoisted(() => vi.fn())
vi.mock("@/lib/data/client", () => ({ IS_MOCK: false, getClient: () => ({ rpc }) }))
const upload = vi.hoisted(() => vi.fn())
vi.mock("@/lib/data/assets", () => ({ assetRequest: upload }))
beforeEach(() => vi.clearAllMocks())

it("does not open the wizard for members or completed companies", async () => {
  rpc
    .mockResolvedValueOnce({ data: null })
    .mockResolvedValueOnce({ data: { start: false, revision: 1, kit: null } })
  expect(await openBrand("u", "org", false)).toBeNull()
  expect(await openBrand("u", "org", false)).toBeNull()
})
it("starts fresh without creating a client project and skips without a placeholder kit", async () => {
  rpc.mockResolvedValueOnce({ data: { start: true, revision: 0, kit: null } }).mockResolvedValueOnce({})
  expect(await openBrand("u", "org", false)).toEqual({ revision: 0 })
  await saveCompanyBrand("u", "org", 0)
  expect(rpc).toHaveBeenLastCalledWith("save_company_brand", { company: "org", draft: null, expected: 0 })
  expect(upload).not.toHaveBeenCalled()
})
it("keeps company media references and messaging but excludes raw working notes", async () => {
  const p = createProject("local", "org")
  p.direction = { promise: "One clear message" }
  p.notes = "working notes"
  p.gallery = {
    logos: [{ name: "logo.png", id: "local", assetId: "984bfbf5-9204-4921-93cc-48ecf205ace2" }],
    images: [],
  }
  rpc.mockResolvedValueOnce({})
  await saveCompanyBrand("u", "org", 2, p)
  const args = rpc.mock.calls[0]![1]
  expect(args.expected).toBe(2)
  expect(args.draft.direction).toEqual(p.direction)
  expect(args.draft.gallery.logos[0]).not.toHaveProperty("id")
  expect(args.draft).not.toHaveProperty("notes")
  expect(upload).not.toHaveBeenCalled()
})
it("warns about a teammate's newer edits", async () => {
  rpc.mockResolvedValueOnce({ error: { code: "40001" } })
  await expect(saveCompanyBrand("u", "org", 1, createProject("local", "org"))).rejects.toThrow("teammate")
})
it("round-trips BA 07 studio state (multi-audience, logo trials, clear-space, social drafts) and increments revision", async () => {
  const p = createProject("local", "org")
  p.profile.name = { value: "WorkOptional.ai", source: "Company name", version: 1 }
  p.studio = {
    themeIndex: 2,
    asked: ["offer", "audience"],
    skipped: ["voice"],
    audienceGroups: ["Product builders", "Business leaders"],
    audienceCustom: "Angel investors",
    logoMode: "concept",
    logoSymbol: "leaf",
    logoTreatment: 1,
    logoBrief: "Delicate leaf",
    logoTrials: [{ id: "t1", brief: "Delicate leaf", symbol: "leaf", treatment: 1, frame: 1 }],
    activeTrialIndex: 0,
    clearSpace: "half",
    tagline: "Automate Work, Amplify Life.",
    voiceExample: "Bạn là người quyết định.",
    typeface: { kind: "upload", assetId: "12345678-1234-4123-8123-123456789abc" },
    socialDrafts: { fb: "Custom FB post" },
  }
  rpc.mockResolvedValueOnce({})
  const saved = await saveCompanyBrand("u", "org", 0, p)
  expect(saved.revision).toBe(1)
  const sent = rpc.mock.calls[0]![1].draft
  expect(sent.studio.audienceGroups).toEqual(["Product builders", "Business leaders"])
  expect(sent.studio.audienceCustom).toBe("Angel investors")
  expect(sent.studio.logoTrials).toHaveLength(1)
  expect(sent.studio.socialDrafts.fb).toBe("Custom FB post")

  rpc.mockResolvedValueOnce({
    data: { start: true, revision: 1, kit: sent },
  })
  const reopened = await openBrand("u", "org", true)
  expect(reopened?.revision).toBe(1)
  expect(reopened?.saved?.studio?.audienceGroups).toEqual(["Product builders", "Business leaders"])
  expect(reopened?.saved?.studio?.logoTrials).toHaveLength(1)
  expect(reopened?.saved?.studio?.tagline).toBe("Automate Work, Amplify Life.")
  expect(reopened?.saved?.studio?.voiceExample).toBe("Bạn là người quyết định.")
  expect(reopened?.saved?.studio?.typeface).toEqual(p.studio.typeface)
})
it("tracks conceptAssetId and conceptSignature without re-uploading unchanged assets", async () => {
  const existingId = "984bfbf5-9204-4921-93cc-48ecf205ace2"
  const p = createProject("local", "org")
  p.studio = {
    themeIndex: 0,
    asked: [],
    skipped: [],
    logoMode: "concept",
    logoSymbol: "leaf",
    logoTreatment: 1,
    conceptAssetId: existingId,
    conceptSignature: "leaf|1|#245347|0|Studio An",
  }
  p.gallery = {
    logos: [{ id: "local-1", name: "studio-an-logo-concept.png", assetId: existingId, source: "Logo concept" }],
    images: [],
  }
  rpc.mockResolvedValueOnce({})
  const saved = await saveCompanyBrand("u", "org", 3, p)
  expect(saved.revision).toBe(4)
  expect(saved.studio?.conceptAssetId).toBe(existingId)
  expect(saved.studio?.conceptSignature).toBe("leaf|1|#245347|0|Studio An")
  expect(upload).not.toHaveBeenCalled()
})

it("opens the rest of a kit when an image is down and protects the saved reference", async () => {
  const logo = { name: "WO.png", assetId: "984bfbf5-9204-4921-93cc-48ecf205ace2" }
  rpc.mockResolvedValueOnce({
    data: { start: true, revision: 3, kit: { profile: {}, gallery: { logos: [logo], images: [] } } },
  })
  upload.mockRejectedValueOnce(Error("Offline"))
  const kit = await openBrand("u", "org", true)
  expect(kit?.saved?.gallery?.logos[0]).toMatchObject({ ...logo, unavailable: true })
  await expect(saveCompanyBrand("u", "org", 3, kit!.saved)).rejects.toThrow("unavailable images")
  expect(rpc).toHaveBeenCalledTimes(1)
})

it("explains how to recover if a selected library image disappeared before save", async () => {
  rpc.mockResolvedValueOnce({ error: { code: "23503" } })
  await expect(saveCompanyBrand("u", "org", 2, createProject("draft", "org"))).rejects.toThrow("Replace it")
})
