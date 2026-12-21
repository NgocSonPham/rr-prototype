import { describe, expect, it } from "vitest"
import { publicationBlock, hasMultiplePrices, brandProfileSchema, parseBrandProfile, PROFILE_FIELDS, PROJECT_FIELDS } from "./profile"

const sources = [
  {
    label: "https://acme.example",
    text: "Acme Coffee\nFresh coffee roasted daily.\nBrand color: #abcdef\nHours: Mon-Fri 9-5\nContact: hello@acme.example",
  },
  {
    label: "menu.pdf",
    text: "Acme Coffee\nHours: Saturday 10-2\nFresh coffee roasted daily.",
  },
]

describe("brandProfileSchema", () => {
  it("declares an hoursConflicts array of value and source index entries", () => {
    const schema = brandProfileSchema()
    expect(schema.required).toContain("hoursConflicts")
    const properties = schema.properties as Record<string, unknown>
    expect(properties.hoursConflicts).toMatchObject({
      type: "array",
      items: {
        required: ["value", "source"],
        properties: { value: { type: "string" }, source: { type: "integer" } },
      },
    })
  })
})

describe("parseBrandProfile", () => {
  it("maps valid quoted fields to their source labels", () => {
    const result = parseBrandProfile(
      {
        name: { value: "Acme Coffee", source: 1 },
        description: { value: "fresh coffee roasted daily.", source: 2 },
        color: { value: "#ABCDEF", source: 1 },
        hours: { value: "Mon-Fri 9-5", source: 1 },
        contact: { value: "hello@acme.example", source: 1 },
      },
      sources,
    )
    expect(result).toEqual({
      profile: {
        name: { value: "Acme Coffee", version: 1, source: "https://acme.example" },
        description: { value: "fresh coffee roasted daily.", version: 1, source: "menu.pdf" },
        color: { value: "#ABCDEF", version: 1, source: "https://acme.example" },
        hours: { value: "Mon-Fri 9-5", version: 1, source: "https://acme.example" },
        contact: { value: "hello@acme.example", version: 1, source: "https://acme.example" },
      },
      conflicts: [],
    })
  })

  it("rejects bogus source indices and values not quoted in the cited source, keeping good fields", () => {
    const result = parseBrandProfile(
      {
        name: { value: "Acme Coffee", source: 1 },
        description: { value: "Fresh coffee roasted daily.", source: 0 },
        audience: { value: "Local coffee drinkers", source: 1 },
        contact: { value: "hello@acme.example", source: 3 },
        hours: { value: "Mon-Fri 9-5", source: 1.5 },
        voice: { value: "Warm", source: "1" },
        avoid: { value: "Free coffee", source: 1 },
      },
      sources,
    )
    expect(result.profile).toEqual({
      name: { value: "Acme Coffee", version: 1, source: "https://acme.example" },
    })
    expect(result.conflicts).toEqual([])
  })

  it("rejects invalid colors and malformed entries without losing good fields", () => {
    const result = parseBrandProfile(
      {
        name: { value: "Acme Coffee", source: 1 },
        color: { value: "#123456", source: 1 },
        description: { value: "Fresh coffee roasted daily.", source: 1 },
        audience: null,
        voice: { value: 42, source: 1 },
      },
      sources,
    )
    expect(result.profile).toEqual({
      name: { value: "Acme Coffee", version: 1, source: "https://acme.example" },
      description: { value: "Fresh coffee roasted daily.", version: 1, source: "https://acme.example" },
    })
  })

  it("exposes distinct validated hour alternatives, omits hours and keeps other fields", () => {
    const result = parseBrandProfile(
      {
        name: { value: "Acme Coffee", source: 1 },
        hours: { value: "Mon-Fri 9-5", source: 1 },
        hoursConflicts: [
          { value: "Mon-Fri 9-5", source: 1 },
          { value: "Saturday 10-2", source: 2 },
          { value: "Saturday 10-2", source: 2 },
          { value: "Every day 24h", source: 2 },
          { value: "Saturday 10-2", source: 9 },
        ],
      },
      sources,
    )
    expect(result.profile).toEqual({
      name: { value: "Acme Coffee", version: 1, source: "https://acme.example" },
    })
    expect(result.conflicts).toEqual([
      { value: "Mon-Fri 9-5", source: "https://acme.example" },
      { value: "Saturday 10-2", source: "menu.pdf" },
    ])
  })

  it("does not report a conflict when validated alternatives are not distinct", () => {
    const result = parseBrandProfile(
      {
        hours: { value: "Mon-Fri 9-5", source: 1 },
        hoursConflicts: [
          { value: "Mon-Fri 9-5", source: 1 },
          { value: "mon-fri  9-5", source: 1 },
        ],
      },
      sources,
    )
    expect(result.profile.hours).toEqual({ value: "Mon-Fri 9-5", version: 1, source: "https://acme.example" })
    expect(result.conflicts).toEqual([])
  })

  it("throws for a non-object model response", () => {
    expect(() => parseBrandProfile([], sources)).toThrow()
  })
})

describe("project sources", () => {
  it("keeps product facts separate from company identity and rejects unsupported claims", () => {
    const sources = [
      { label: "brand", text: "North · Go further" },
      { label: "brief.pdf", text: "The Long Trail by Ana. Ebook only. 23 February 2027. javascript:alert(1)" },
    ]
    const facts = {
      name: { value: "North", source: 1 },
      tagline: { value: "Go further", source: 1 },
      title: { value: "The Long Trail", source: 2 },
      offer: { value: "Ebook only", source: 2 },
      launchDate: { value: "23 February 2027", source: 2 },
      price: { value: "$4", source: 2 },
      authors: { value: "Ana", source: 1 },
      ctaLink: { value: "javascript:alert(1)", source: 2 },
    }
    expect(Object.keys(parseBrandProfile(facts, sources).profile)).toEqual(["tagline", "name"])
    const { profile } = parseBrandProfile(facts, sources, [...PROFILE_FIELDS, ...PROJECT_FIELDS])
    expect(profile.title?.source).toBe("brief.pdf")
    expect(profile.launchDate?.value).toBe("23 February 2027")
    expect(profile.offer?.value).toBe("Ebook only")
    expect(profile.price).toBeUndefined()
    expect(profile.authors).toBeUndefined()
    expect(profile.ctaLink).toBeUndefined()
  })
})

it("keeps publication facts together and flags competing prices", () => {
  const src = { label: "plan.pdf", text: "## Long Trail\nBy Joe & Ann — On the road\nPUBLICATION DAY: 23 February 2027 — EBOOK ONLY\n$3.99 then $12.99" }
  expect(publicationBlock([src])).toMatchObject({
    title: { value: "Long Trail" }, authors: { value: "Joe & Ann" },
    offer: { value: "EBOOK ONLY" }, launchDate: { value: "23 February 2027" },
  })
  expect(publicationBlock([src, src])).toBeUndefined()
  expect(hasMultiplePrices([src])).toBe(true)
  expect(hasMultiplePrices([{ ...src, text: "$3.99 and $3.99" }])).toBe(false)
})

it("does not turn a sentence in a marketing description into a voice override", () => {
  const voice = { value: "People make the final call.", source: 1 }
  expect(parseBrandProfile({ voice }, [{ label: "home", text: voice.value }]).profile.voice).toBeUndefined()
  const tone = { value: "Warm and clear", source: 1 }
  expect(parseBrandProfile({ voice: tone }, [{ label: "guide", text: "Tone of voice: Warm and clear" }]).profile.voice?.value).toBe(tone.value)
})
