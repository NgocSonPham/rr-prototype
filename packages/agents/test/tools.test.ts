import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import { loadAgents } from "../src"
import { TOOL_NAMES } from "../src/schema"

// The Tools tab of the prototype renders TOOL_SERVERS from this file, so every
// tool a definition names has to appear here (or come from @rr/tools, below).
const prototypeSource = readFileSync(
  new URL("../../../apps/prototype/src/lib/agent-config.ts", import.meta.url),
  "utf8",
)
const prototypeTools = new Set([...prototypeSource.matchAll(/name:\s*"([a-z][a-z0-9_.]+)"/g)].map((m) => m[1]))

// Built-in tools added by @rr/tools (issue #35); they are not in the prototype yet.
const builtInTools = new Set(["web.fetch", "brand.analyze", "brand.create", "facebook.messenger", "brain.search", "brain.request_change", "brain.record_lesson", "group.inspect", "inbox.comment_kit", "web.audit", "audit.findings", "linkedin.profile.post", "google.drive.read", "video.render"])

describe("tool names", () => {
  it("finds the prototype tool list (guards the test itself)", () => {
    expect(prototypeTools.has("blackboard.write")).toBe(true)
    expect(prototypeTools.has("facebook.page.post")).toBe(true)
    expect(prototypeTools.has("media.generate")).toBe(true)
  })

  it("only names tools from the prototype Tools tab or the built-in tools task", () => {
    for (const definition of loadAgents()) {
      for (const tool of definition.tools) {
        expect(
          prototypeTools.has(tool) || builtInTools.has(tool),
          `${definition.id} names ${tool}, which is in neither the Tools tab nor @rr/tools`,
        ).toBe(true)
      }
    }
  })

  it("keeps the tool enum equal to the prototype tools plus the built-in ones", () => {
    expect([...TOOL_NAMES].sort()).toEqual([...prototypeTools, ...builtInTools].sort())
  })

  it("lists each agent's tools once", () => {
    for (const definition of loadAgents()) {
      expect(new Set(definition.tools).size, `${definition.id} repeats a tool`).toBe(definition.tools.length)
    }
  })

  it("gives the crew the prototype's tools, not made-up ones", () => {
    // Every agent also reads the company brain and records lessons.
    const brain = new Set(["brain.search", "brain.record_lesson", "brain.request_change"])
    const byId = Object.fromEntries(loadAgents().map((a) => [a.id, a.tools.filter((t) => !brain.has(t))]))
    for (const a of loadAgents()) expect(a.tools).toEqual(expect.arrayContaining(["brain.search", "brain.record_lesson"]))
    expect(byId.chief).toEqual(["blackboard.write", "tasks.create", "crew.mention", "google.drive.read"])
    expect(byId.inky).toEqual(["media.generate", "video.render", "web.audit", "audit.findings", "web.search", "web.read"])
    expect(byId.zip).toEqual(["facebook.page.post", "instagram.publish", "linkedin.profile.post"])
    expect(byId.scout).toEqual(["web.search", "web.read", "metrics.read", "group.inspect", "google.drive.read"])
  })
})
