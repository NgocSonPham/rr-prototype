import { describe, expect, it } from "vitest"
import type { WidgetDb } from "../../../lib/widget-security/http"
import { widgetLook } from "./config"

/** Just the query chain widgetLook uses, answering one row per table. */
function fakeDb(rows: Record<string, unknown>): WidgetDb {
  const query = (table: string) => {
    const chain = { select: () => chain, eq: () => chain, maybeSingle: async () => ({ data: rows[table] ?? null, error: null }) }
    return chain
  }
  return { from: query } as unknown as WidgetDb
}

const widget = { id: "w", workspace_id: "ws", agent_id: "a", name: "sunrise.example", greeting: "Hi! I'm Coco. Ask me anything about us.", accent: "#2563EB", reactions_enabled: false }

describe("widgetLook", () => {
  it("greets with the assistant's name and names it in the header", async () => {
    const { look } = await widgetLook(fakeDb({
      workspaces: { name: "Sunrise Bakery" },
      website_agents: { name: "Mia", setup_locale: "en" },
      chat_widgets: { avatar_url: null, launcher_icon: null, launcher_label: "Chat", suggested_questions: [] },
    }), widget)
    expect(look.greeting).toBe("Hi! I'm Mia. How can I help?")
    expect(look.agentName).toBe("Mia")
    expect(look.brand).toBe("Sunrise Bakery")
  })

  it("keeps a greeting the owner wrote", async () => {
    const { look } = await widgetLook(fakeDb({ website_agents: { name: "Mia", setup_locale: "vi" } }), { ...widget, greeting: "Welcome in!" })
    expect(look.greeting).toBe("Welcome in!")
  })

  it("sends how long the greeting bubble stays, 0 meaning until the visitor closes it", async () => {
    const lookWith = async (greeting_seconds: number) => (await widgetLook(fakeDb({
      website_agents: { name: "Mia", setup_locale: "en" },
      chat_widgets: { avatar_url: null, launcher_icon: null, launcher_label: "", suggested_questions: [], greeting_seconds },
    }), widget)).look
    expect((await lookWith(300)).proactiveDurationMs).toBe(300_000)
    expect((await lookWith(0)).proactiveDurationMs).toBe(2147483647)
  })
})

it("exposes only validated page settings and avatar strokes, with legacy defaults", async () => {
  const config = async (fields: Record<string, unknown>) => (await widgetLook(fakeDb({ chat_widgets: fields }), widget)).look
  expect(await config({})).not.toHaveProperty("greetingRules")
  const panelStyle = { avatarStrokeWidth: 2, avatarStrokeColor: "#ffffff" }
  const rules = { pages: [{ path: "/help/", text: "Hello" }], rememberMinutes: 15, privacyUrl: "https://example.org/privacy", notice: "AI" }
  expect(await config({ greeting_rules: rules, panel_style: panelStyle })).toMatchObject({
    greetingRules: { ...rules, pages: [{ path: "/help", text: "Hello" }] }, panelStyle,
  })
  const invalid = await config({ greeting_rules: { privacyUrl: "//invalid" }, panel_style: { avatarStrokeWidth: 8, avatarStrokeColor: "red" } })
  expect(invalid.greetingRules?.privacyUrl).toBe("")
  expect(invalid).not.toHaveProperty("panelStyle")
})
