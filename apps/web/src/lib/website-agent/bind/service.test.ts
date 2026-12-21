import { describe, expect, it } from "vitest"
import { bindErrorMessage, parseBind } from "./service"

const agentId = "22222222-2222-4222-8222-222222222222"
const widgetId = "33333333-3333-4333-8333-333333333333"
const requestId = "44444444-4444-4444-8444-444444444444"

describe("parseBind", () => {
  it("normalises the exact origins and keeps a new widget", () => {
    expect(parseBind({
      request_id: requestId,
      agent_id: agentId,
      widget_id: null,
      new_name: "  workoptional.ai ",
      origins: ["https://workoptional.ai", "www.workoptional.ai"],
    })).toEqual({
      requestId,
      agentId,
      widgetId: null,
      name: "workoptional.ai",
      origins: ["https://workoptional.ai", "https://www.workoptional.ai"],
    })
  })

  it("accepts an existing widget id", () => {
    expect(parseBind({ request_id: requestId, agent_id: agentId, widget_id: widgetId, origins: ["site.example"] }).widgetId).toBe(widgetId)
  })

  it("requires a request id so a lost acknowledgement can converge", () => {
    expect(() => parseBind({ agent_id: agentId, widget_id: null, origins: ["site.example"] }))
      .toThrowError("invalid_request_id")
  })

  it("rejects a bad agent, a bad widget and an empty origin list", () => {
    expect(() => parseBind({ request_id: requestId, agent_id: "nope", origins: ["site.example"] })).toThrowError("invalid_agent")
    expect(() => parseBind({ request_id: requestId, agent_id: agentId, widget_id: "nope", origins: ["site.example"] })).toThrowError("invalid_widget")
    expect(() => parseBind({ request_id: requestId, agent_id: agentId, widget_id: null, origins: [] })).toThrowError("invalid_origins")
  })

  it("refuses a wildcard origin", () => {
    expect(() => parseBind({ request_id: requestId, agent_id: agentId, widget_id: null, origins: ["https://*.example.com"] }))
      .toThrowError("invalid_origins")
  })
})

describe("bindErrorMessage", () => {
  it("says why a widget already in use cannot be bound", () => {
    expect(bindErrorMessage("widget_in_use")).toMatch(/another assistant/i)
  })

  it("keeps a message for older servers that still ask for a publish first", () => {
    expect(bindErrorMessage("publish_required")).toMatch(/publish a version/i)
  })

  it("points a competing initial binding at the site that already exists", () => {
    expect(bindErrorMessage("initial_binding_exists")).toMatch(/already has a website/i)
  })
})