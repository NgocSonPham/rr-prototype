import assert from "node:assert/strict"
import test from "node:test"

import { BUILTIN_TOOLS } from "../src/index.ts"

// The Tools tab in the prototype (apps/prototype/src/lib/agent-config.ts) lists
// blackboard.read, blackboard.write and crew.mention with the same risk. The
// web reader is named web.fetch (issue #35 / #31); the prototype calls it web.read.
const EXPECTED = [
  { name: "web.fetch", effect: "read" },
  { name: "web.search", effect: "read" },
  { name: "group.inspect", effect: "read" },
  { name: "inbox.share_kit", effect: "write" },
  { name: "inbox.comment_kit", effect: "write" },
  { name: "blackboard.read", effect: "read" },
  { name: "blackboard.write", effect: "write" },
  { name: "crew.mention", effect: "write" },
  { name: "media.generate", effect: "write" },
  { name: "approvals.create", effect: "write" },
  { name: "brand.analyze", effect: "write" },
  { name: "brand.create", effect: "write" },
  { name: "brand.check", effect: "read" },
  { name: "brain.search", effect: "read" },
  { name: "brain.request_change", effect: "write" },
  { name: "brain.record_lesson", effect: "write" },
]

test("every built-in tool has a schema, a description and an effect", () => {
  assert.deepEqual(
    BUILTIN_TOOLS.map((tool) => ({ name: tool.name, effect: tool.effect })),
    EXPECTED,
  )
  for (const tool of BUILTIN_TOOLS) {
    assert.equal(tool.input_schema.type, "object", `${tool.name} schema must describe an object`)
    assert.ok(tool.input_schema.properties, `${tool.name} schema needs properties`)
    // brand.analyze takes a url or text (either one), so neither is required alone.
    assert.ok(
      (tool.input_schema.required ?? []).length > 0 || tool.name === "brand.analyze",
      `${tool.name} schema needs required fields`,
    )
    assert.ok(tool.description.length > 10, `${tool.name} needs a description`)
    for (const field of tool.input_schema.required ?? []) {
      assert.ok(tool.input_schema.properties?.[field], `${tool.name} schema is missing "${field}"`)
    }
    assert.ok(["read", "write", "publish"].includes(tool.effect))
  }
})
