import { describe, expect, it } from "vitest"
import {
  directionTheme,
  findUploadedLogo,
  formatAudienceList,
  generateBrandCopy,
  inferFromBrief,
  isConceptLogo,
  planInterview,
  questionOptions,
  restoreAudienceSelection,
  validateGuideFields,
} from "./studio-engine"
import {
  contextualSymbols,
  generateLogoTrial,
  logoConceptSignature,
  serializeSafeEmblemSvg,
} from "./logo-engine"

describe("BA 07 studio-engine", () => {
  it("plans at most 3 missing optional questions and skips already known fields", () => {
    expect(planInterview({ values: {} })).toEqual(["offer"])
    expect(planInterview({ values: { offer: "Artisan sourdough" }, asked: ["offer"] })).toEqual([
      "audience",
      "voice",
    ])
    expect(
      planInterview({
        values: { offer: "Artisan sourdough", audience: "Local families", voice: "Warm and approachable" },
        asked: ["offer"],
      }),
    ).toEqual([])
    expect(
      planInterview({
        values: { offer: "AI guides" },
        includeGoal: true,
      }),
    ).toEqual(["audience", "voice", "goal"])
  })

  it("stops asking follow-up questions if offer is skipped", () => {
    expect(planInterview({ values: {}, skipped: ["offer"] })).toEqual([])
  })

  it("infers audience and voice from combined English and Vietnamese briefs without fabricating claims", () => {
    expect(inferFromBrief("We teach drawing for young kids, with a warm and friendly tone")).toEqual({
      audience: "young kids",
      voice: "Warm and approachable",
    })
    expect(inferFromBrief("Mình dạy vẽ cho trẻ nhỏ, giọng gần gũi")).toEqual({
      audience: "trẻ nhỏ",
      voice: "Warm and approachable",
    })
    expect(inferFromBrief("Artisan bakery")).toEqual({
      audience: undefined,
      voice: undefined,
    })
  })

  it("supports multi-select audiences combined with custom text and preserves individual toggles", () => {
    const combined = formatAudienceList(["Local customers", "Gift buyers"], "Wholesale cafés", "Bakery")
    expect(combined.groups).toEqual(["Local customers", "Gift buyers", "Wholesale cafés"])
    expect(combined.label).toBe("local customers, gift buyers, and Wholesale cafés")

    const restored = restoreAudienceSelection(
      combined.label,
      ["Local customers", "Gift buyers"],
      "Wholesale cafés",
      "Bakery",
    )
    expect(restored).toEqual({
      selectedPresets: ["Local customers", "Gift buyers"],
      custom: "Wholesale cafés",
    })

    // Removing one group leaves the other preset and custom text intact
    const afterUncheck = formatAudienceList(["Gift buyers"], "Wholesale cafés", "Bakery")
    expect(afterUncheck.groups).toEqual(["Gift buyers", "Wholesale cafés"])
    expect(afterUncheck.label).toBe("gift buyers and Wholesale cafés")
  })

  it("adapts contextual audience options to the offer domain", () => {
    expect(questionOptions("audience", "Sourdough bakery")).toContain("Local customers")
    expect(questionOptions("audience", "Online drawing course")).toContain("Beginners")
    expect(questionOptions("audience", "AI workflow platform")).toContain("Product builders")
  })

  it("builds usable multi-channel copy from name alone with distinct FB, LI and IG framing", () => {
    const copy = generateBrandCopy({ name: "Lúa Mì An" })
    expect(copy.channels.fb).toContain("Lúa Mì An")
    expect(copy.channels.li).toContain("Lúa Mì An")
    expect(copy.channels.ig).toContain("Lúa Mì An")
    expect(copy.channels.ig).toContain("✨")
    expect(copy.channels.fb).not.toBe(copy.channels.ig)
    expect(copy.email).toContain("Hello from Lúa Mì An")
    expect(copy.hero).toContain("Lúa Mì An")
    // Never leaks sample brand names
    expect(JSON.stringify(copy)).not.toMatch(/Poppy & Pine|WorkOptional/i)
  })

  it("respects per-channel manual edits independently", () => {
    const copy = generateBrandCopy({
      name: "Studio Mây",
      customDrafts: { fb: "Custom Facebook intro for Studio Mây" },
    })
    expect(copy.channels.fb).toBe("Custom Facebook intro for Studio Mây")
    expect(copy.channels.li).not.toBe("Custom Facebook intro for Studio Mây")
    expect(copy.channels.ig).not.toBe("Custom Facebook intro for Studio Mây")
  })

  it("validates guide fields safely including special/long names and hex colors", () => {
    expect(validateGuideFields({ name: "", primary: "#245347" }).name).toBeTruthy()
    expect(validateGuideFields({ name: "a".repeat(66) }).name).toBeTruthy()
    expect(validateGuideFields({ name: "Tiệm Bánh Mùa Xuân", primary: "red" }).primary).toBeTruthy()
    expect(validateGuideFields({ name: "Tiệm Bánh Mùa Xuân", primary: "#1B2A4A", ink: "#131416", minPx: "120", minMm: "30", clearSpace: "half" })).toEqual({})
  })
})

describe("BA 07 logo-engine", () => {
  it("prioritizes contextual motifs from offer text", () => {
    expect(contextualSymbols("Artisan sourdough bakery")[0]).toBe("grain")
    expect(contextualSymbols("Khóa học thiết kế")[0]).toBe("book")
    expect(contextualSymbols("Wellness botanical spa")[0]).toBe("leaf")
  })

  it("enforces at most 2 trials per draft and creates distinct frames from brief hints", () => {
    const first = generateLogoTrial({
      brief: "A delicate leaf mark, refined style",
      currentSymbol: "spark",
      currentTreatment: 0,
      existingTrials: [],
    })
    expect(first).not.toBeNull()
    expect(first!.symbol).toBe("leaf")
    expect(first!.treatment).toBe(1)
    expect(first!.frame).toBe(1)

    const second = generateLogoTrial({
      brief: "Bold sunrise emblem",
      currentSymbol: "leaf",
      currentTreatment: 1,
      existingTrials: [first!],
    })
    expect(second).not.toBeNull()
    expect(second!.symbol).toBe("sun")
    expect(second!.treatment).toBe(2)
    expect(second!.frame).toBe(2)

    const third = generateLogoTrial({
      brief: "Another try",
      currentSymbol: "sun",
      currentTreatment: 2,
      existingTrials: [first!, second!],
    })
    expect(third).toBeNull()
  })

  it("serializes safe standalone SVG without injecting raw user markup", () => {
    const svg = serializeSafeEmblemSvg({
      symbol: "letter",
      treatment: 1,
      color: "#1B2A4A",
      name: "<script>alert(1)</script>",
      frame: 1,
    })
    expect(svg).toContain("<svg")
    expect(svg).not.toContain("<script>")
    expect(svg).toContain("&lt;")
    expect(svg).toContain("#1B2A4A")
  })

  it("distinguishes generated concept logos from original uploaded logos and tracks concept signatures", () => {
    const conceptId = "11111111-1111-4111-8111-111111111111"
    const uploadedId = "22222222-2222-4222-8222-222222222222"
    const studio = { logoMode: "concept" as const, conceptAssetId: conceptId }

    expect(isConceptLogo({ assetId: conceptId }, studio)).toBe(true)
    expect(isConceptLogo({ source: "Logo concept" }, { conceptAssetId: undefined })).toBe(true)
    expect(isConceptLogo({ assetId: uploadedId }, studio)).toBe(false)

    // When only concept PNG is in gallery, findUploadedLogo returns undefined
    expect(findUploadedLogo([{ assetId: conceptId }], studio)).toBeUndefined()
    // When original uploaded logo is present, findUploadedLogo preserves and returns it
    expect(findUploadedLogo([{ assetId: conceptId }, { assetId: uploadedId }], studio)?.assetId).toBe(uploadedId)
    // When deferred, findUploadedLogo returns undefined
    expect(findUploadedLogo([{ assetId: uploadedId }], { logoMode: "deferred" })).toBeUndefined()

    const sigA = logoConceptSignature({ symbol: "leaf", treatment: 1, color: "#245347", name: "An", frame: 0 })
    const sigSame = logoConceptSignature({ symbol: "leaf", treatment: 1, color: "#245347", name: "An", frame: 0 })
    const sigChangedSymbol = logoConceptSignature({ symbol: "sun", treatment: 1, color: "#245347", name: "An", frame: 0 })
    const sigChangedColor = logoConceptSignature({ symbol: "leaf", treatment: 1, color: "#8c3926", name: "An", frame: 0 })
    expect(sigA).toBe(sigSame)
    expect(sigA).not.toBe(sigChangedSymbol)
    expect(sigA).not.toBe(sigChangedColor)
  })
})

it("translates an editable visual direction into local color and font tokens",()=>{
  expect(directionTheme("Executive navy and crimson editorial")).toMatchObject({primary:"#162D50",accent:"#C8102E",font:"Lora"})
  expect(directionTheme("clean green")).toMatchObject({primary:"#245347",font:"Inter Tight"})
  expect(directionTheme("warm gold")).toMatchObject({primary:"#985A19"})
})
