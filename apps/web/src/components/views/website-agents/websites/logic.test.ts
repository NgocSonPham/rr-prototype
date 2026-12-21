import { describe, expect, it } from "vitest"
import { dailyLimitSummary, defaultChatLinks, greetingStayOptions, linkHash, lookDirty, lookFromSite, lookPatch, parseCostCap, parseLimit, usageSentence } from "./logic"

const site = { name: "iki", accent: "#0F3D3E", avatar_url: null, launcher_label: "Ask iki", greeting: "Hi", suggested_questions: ["A?"], greeting_seconds: 300, chat_links: null, panel_style: null }

describe("chat panel look", () => {
  it("saves only the fields the owner set, and null for the standard look", () => {
    const draft = lookFromSite(site)
    expect(draft.panel).toEqual({ background: "", border: "", font: "", shadow: true })
    const brand = { background: "#F9F8F5", border: "#D9D4C7", font: "Lora", shadow: false }
    expect(lookPatch(site, { ...draft, panel: brand })).toEqual({ patch: { panel_style: { background: "#F9F8F5", border: "#D9D4C7", font: "Lora", shadow: false } } })
    const saved = { ...site, panel_style: { background: "#F9F8F5", border: "#D9D4C7", font: "Lora", shadow: false } }
    expect(lookFromSite(saved).panel).toEqual(brand)
    expect(lookDirty(saved, lookFromSite(saved))).toBe(false)
    expect(lookPatch(saved, { ...lookFromSite(saved), panel: { background: "", border: "", font: "", shadow: true } })).toEqual({ patch: { panel_style: null } })
  })
  it.each(["Lora", "Inter", "Roboto", "Open Sans", "Noto Sans"])("round trips %s and resets to Default", (font) => {
    const draft = lookFromSite(site)
    const saved = { ...site, panel_style: { font } }
    expect(lookPatch(site, { ...draft, panel: { ...draft.panel, font } })).toEqual({ patch: { panel_style: { font } } })
    expect(lookFromSite(saved).panel.font).toBe(font)
    expect(lookPatch(saved, draft)).toEqual({ patch: { panel_style: null } })
  })
  it("preserves a legacy font on unrelated edits but refuses new unlisted names", () => {
    const saved = { ...site, panel_style: { font: "Old Family", shadow: false } }
    const draft = lookFromSite(saved)
    expect(lookPatch(saved, { ...draft, name: "New" })).toEqual({ patch: { name: "New" } })
    expect(lookPatch(saved, { ...draft, panel: { ...draft.panel, shadow: true } })).toEqual({ patch: { panel_style: { font: "Old Family" } } })
    expect(lookPatch(site, draft)).toHaveProperty("error")
  })
  it("refuses a color or font it cannot use", () => {
    const draft = lookFromSite(site)
    expect(lookPatch(site, { ...draft, panel: { ...draft.panel, background: "cream" } })).toHaveProperty("error")
    expect(lookPatch(site, { ...draft, panel: { ...draft.panel, border: "#D9D4C" } })).toHaveProperty("error")
    expect(lookPatch(site, { ...draft, panel: { ...draft.panel, font: "Lora; color:red" } })).toHaveProperty("error")
  })
})

describe("lookDirty", () => {
  it("is clean for the saved look and dirty after any edit, valid or not", () => {
    expect(lookDirty(site, lookFromSite(site))).toBe(false)
    expect(lookDirty(site, { ...lookFromSite(site), greeting: "Hello there" })).toBe(true)
    expect(lookDirty(site, { ...lookFromSite(site), name: " " })).toBe(true)
  })
})

describe("lookPatch", () => {
  it("sends nothing when nothing changed", () => {
    expect(lookPatch(site, lookFromSite(site))).toEqual({ patch: {} })
  })
  it("sends only the changed fields, trimmed", () => {
    const draft = { ...lookFromSite(site), name: " Iki Bot ", questions: ["A?", " ", "B?"] }
    expect(lookPatch(site, draft)).toEqual({ patch: { name: "Iki Bot", suggested_questions: ["A?", "B?"] } })
  })
  it("refuses an empty name, a bad color and a fourth question", () => {
    expect(lookPatch(site, { ...lookFromSite(site), name: " " })).toHaveProperty("error")
    expect(lookPatch(site, { ...lookFromSite(site), color: "red" })).toHaveProperty("error")
    expect(lookPatch(site, { ...lookFromSite(site), questions: ["1", "2", "3", "4"] })).toHaveProperty("error")
  })
  it("keeps an older site's longer question list savable", () => {
    const old = { ...site, suggested_questions: ["1", "2", "3", "4"] }
    expect(lookPatch(old, { ...lookFromSite(old), name: "x" })).toEqual({ patch: { name: "x" } })
  })
})

describe("parseCostCap", () => {
  it("accepts dollars and cents", () => {
    expect(parseCostCap("12.50")).toEqual({ value: 12.5 })
    expect(parseCostCap("0")).toEqual({ value: 0 })
  })
  it("refuses everything else", () => {
    for (const bad of ["", "-1", "1.234", "abc", "100000000"]) expect(parseCostCap(bad)).toHaveProperty("error")
  })
})

describe("parseLimit", () => {
  it("sends null for Unlimited, whatever the amount field holds", () => {
    expect(parseLimit(true, "")).toEqual({ value: null })
    expect(parseLimit(true, "abc")).toEqual({ value: null })
  })
  it("parses the amount for the capped choice", () => {
    expect(parseLimit(false, "7.25")).toEqual({ value: 7.25 })
    expect(parseLimit(false, "1.234")).toHaveProperty("error")
  })
})

describe("usageSentence", () => {
  it("says plainly where the day stands", () => {
    expect(usageSentence(1.5, 5)).toContain("$1.50 of $5.00 today")
    expect(usageSentence(6, 5)).toContain("paused until tomorrow")
  })

  it("never says $0.00 used when replies were sent but no cost was recorded", () => {
    expect(usageSentence(0, 5, 12)).toBe("Cost not tracked yet · 12 replies today. Token prices are not set, so spending is not counted against the $5.00 limit.")
    expect(usageSentence(0, 5, 0)).toContain("$0.00 of $5.00 today")
  })
})

describe("Unlimited (null) limit", () => {
  it("shows today's spend with Unlimited and no bar", () => {
    expect(dailyLimitSummary(1.2, null, 30)).toEqual({ line: "$1.20 used today · Unlimited", share: null })
    expect(usageSentence(1.2, null, 30)).toBe("You have used $1.20 today. The limit is Unlimited, so automatic replies don't pause.")
  })
  it("keeps the cost-not-tracked wording", () => {
    expect(dailyLimitSummary(0, null, 12)).toEqual({ line: "Cost not tracked yet · 12 replies today · Unlimited", share: null })
    expect(usageSentence(0, null, 1)).toBe("Cost not tracked yet · 1 reply today. The limit is Unlimited.")
  })
})

describe("dailyLimitSummary", () => {
  it("shows today's spend against the limit with a bar", () => {
    expect(dailyLimitSummary(1.25, 5, 40)).toEqual({ line: "$1.25 of $5.00 used today", hint: undefined, share: 0.25 })
    expect(dailyLimitSummary(0, 5, 0)).toMatchObject({ line: "$0.00 of $5.00 used today", share: 0 })
    expect(dailyLimitSummary(6, 5, 90)).toMatchObject({ hint: "Automatic replies are paused until tomorrow.", share: 1 })
  })

  it("says cost is not tracked (no bar) when replies went out at $0", () => {
    const summary = dailyLimitSummary(0, 5, 1)
    expect(summary).toMatchObject({ line: "Cost not tracked yet · 1 reply today", share: null })
    expect(summary.hint).toMatch(/Token prices are not set/)
    expect(summary.line).not.toContain("$0.00")
  })
})

describe("greeting bubble duration", () => {
  it("saves only when changed, 0 meaning until the visitor closes it", () => {
    expect(lookPatch(site, { ...lookFromSite(site), greetingSeconds: 300 })).toEqual({ patch: {} })
    expect(lookPatch(site, { ...lookFromSite(site), greetingSeconds: 0 })).toEqual({ patch: { greeting_seconds: 0 } })
  })

  it("offers the usual choices and keeps a saved value that is not one of them", () => {
    expect(greetingStayOptions(300).map((option) => option.label)).toEqual(["30 seconds", "1 minute", "5 minutes", "30 minutes", "Until the visitor closes it"])
    expect(greetingStayOptions(120).at(-1)).toEqual({ value: "120", label: "2 minutes" })
    expect(greetingStayOptions(45).at(-1)).toEqual({ value: "45", label: "45 seconds" })
  })
})

describe("trigger IDs", () => {
  it("defaults to the assistant's name and chat, and saves nothing until edited", () => {
    expect(defaultChatLinks("iki")).toEqual([{ hash: "iki", ask: "" }, { hash: "chat", ask: "" }])
    expect(linkHash("WorkOptional Consultant")).toBe("workoptional-consultant")
    expect(lookPatch(site, lookFromSite(site))).toEqual({ patch: {} })
  })

  it("saves clean links with their first question, and an empty list turns links off", () => {
    const draft = { ...lookFromSite(site), chatLinks: [{ hash: "#Agent-Map", ask: " What is the agent map? " }, { hash: "iki", ask: "" }] }
    expect(lookPatch(site, draft)).toEqual({ patch: { chat_links: [{ hash: "agent-map", ask: "What is the agent map?" }, { hash: "iki", ask: "" }] } })
    expect(lookPatch(site, { ...lookFromSite(site), chatLinks: [] })).toEqual({ patch: { chat_links: [] } })
    // Saved links read back as they were.
    const saved = { ...site, chat_links: [{ hash: "iki", ask: "" }] }
    expect(lookDirty(saved, lookFromSite(saved))).toBe(false)
  })

  it("refuses names a link can't use, empty names and repeats", () => {
    const withLinks = (hashes: string[]) => lookPatch(site, { ...lookFromSite(site), chatLinks: hashes.map((hash) => ({ hash, ask: "" })) })
    expect(withLinks(["agent map"])).toEqual({ error: "Trigger ID “#agent map” can only use letters a–z, digits and hyphens." })
    expect(withLinks([""])).toEqual({ error: "Enter a trigger ID, such as #chat." })
    expect(withLinks(["iki", "IKI"])).toEqual({ error: "Each trigger ID must be unique." })
  })
})

describe("per-site greetings and launcher", () => {
  const draft = lookFromSite(site)
  const rules = { pages: [{ path: "/help/index.html", text: " Hello " }, { path: "/help/topics/", text: "Topics" }], notice: "AI", privacyUrl: "/privacy", rememberMinutes: 0 }
  it("normalizes multiple paths and saves only the edited rules", () => {
    expect(draft.greetingRules.rememberMinutes).toBe(30)
    const normalized = { ...rules, pages: [{ path: "/help", text: "Hello" }, { path: "/help/topics", text: "Topics" }] }
    expect(lookPatch(site, { ...draft, greetingRules: rules })).toEqual({ patch: { greeting_rules: normalized } })
    const saved = { ...site, greeting_rules: normalized }
    expect(lookDirty(saved, lookFromSite(saved))).toBe(false)
    expect(lookPatch(saved, draft)).toEqual({ patch: { greeting_rules: draft.greetingRules } })
  })
  it.each([
    { pages: [...rules.pages, { path: "/help/", text: "Duplicate" }] },
    { pages: [{ path: "/x?key", text: "Invalid" }] },
    { pages: [{ path: "/help", text: " " }] },
    { rememberMinutes: 6 }, { privacyUrl: "//attacker.example" }, { privacyUrl: "javascript:alert(1)" },
    { privacyUrl: "/\\bad" }, { privacyUrl: "https://user@example.com/" },
  ])("rejects invalid settings %o", bad => {
    expect(lookPatch(site, { ...draft, greetingRules: { ...rules, ...bad } })).toHaveProperty("error")
  })
  it("keeps the entered label across toggles and validates stroke settings", () => {
    const off = { ...draft, showLauncherLabel: false }
    expect(lookPatch(site, off)).toEqual({ patch: { launcher_label: "" } })
    expect(lookPatch(site, { ...off, showLauncherLabel: true })).toEqual({ patch: {} })
    expect(lookFromSite({ ...site, launcher_label: "" }).showLauncherLabel).toBe(false)
    const stroke = { avatarStrokeWidth: 2, avatarStrokeColor: "#ffffff" }
    expect(lookPatch(site, { ...draft, panel: { ...draft.panel, ...stroke } })).toEqual({ patch: { panel_style: stroke } })
    for (const bad of [{ avatarStrokeWidth: 5 }, { avatarStrokeWidth: 1.2 }, { avatarStrokeColor: "red" }]) {
      expect(lookPatch(site, { ...draft, panel: { ...draft.panel, ...bad } })).toHaveProperty("error")
    }
  })
})
