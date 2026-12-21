import { describe, expect, it } from "vitest"
import { copyPrompt, MCP_PLATFORMS, normalizePlatform } from "./prompt"

const input = { url: "https://app.rr/api/mcp", agentName: "Consultant [Client]" }

describe("normalizePlatform", () => {
  it("accepts the UI labels", () => {
    expect(normalizePlatform("Grok Bot")).toBe("grok")
    expect(normalizePlatform("ChatGPT")).toBe("chatgpt")
    expect(normalizePlatform("claude")).toBe("claude")
    expect(normalizePlatform("Cursor")).toBe("other")
    expect(normalizePlatform("nope")).toBeNull()
  })
})

describe("copyPrompt", () => {
  it("includes the URL and agent name for every platform", () => {
    for (const platform of MCP_PLATFORMS) {
      const text = copyPrompt(platform, input)
      expect(text).toContain(input.url)
      expect(text).toContain(input.agentName)
      expect(text).toContain("never publishes")
    }
  })

  it("gives each platform its own connect steps", () => {
    expect(copyPrompt("grok", input)).toContain("Connect Apps and scroll down to Add a custom connector")
    expect(copyPrompt("claude", input)).toContain("Settings › Connectors")
    expect(copyPrompt("chatgpt", input)).toContain("developer mode")
    expect(copyPrompt("other", input)).toContain('"mcpServers"')
  })

  it("never includes a real token", () => {
    const text = copyPrompt("other", input)
    expect(text).toContain("rr_mcp_…")
    expect(text).not.toMatch(/rr_mcp_[A-Za-z0-9]{16}/)
  })

  it("covers the whole project without an agent name", () => {
    const text = copyPrompt("grok", { url: input.url, agentName: "  " })
    expect(text).toContain("my website agents")
    expect(text).toContain("on any assistant of the project")
  })

  it("describes the real OAuth sign-in, not a pasted token, for Grok", () => {
    const text = copyPrompt("grok", input)
    expect(text).toContain("sign in, choose the project and click Allow")
    expect(text).not.toContain("rr_mcp_")
  })
})