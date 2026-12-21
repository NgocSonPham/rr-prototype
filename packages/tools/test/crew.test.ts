import assert from "node:assert/strict"
import test from "node:test"

import { ToolError, crewMention } from "../src/index.ts"

async function expectToolError(promise: Promise<unknown>, code: string): Promise<void> {
  await assert.rejects(promise, (error: unknown) => {
    assert.ok(error instanceof ToolError, `expected a ToolError, got ${String(error)}`)
    assert.equal(error.code, code)
    return true
  })
}

test("crew.mention returns the hand-off object the orchestrator routes", async () => {
  const result = await crewMention.run({ agentId: "ollie", text: "Review the launch plan and score it." }, {})
  assert.deepEqual(result, {
    type: "handoff",
    to: "ollie",
    text: "Review the launch plan and score it.",
  })
})

test("crew.mention trims surrounding whitespace", async () => {
  const result = await crewMention.run({ agentId: "inky", text: "  Draft the week-1 posts.  " }, {})
  assert.deepEqual(result, { type: "handoff", to: "inky", text: "Draft the week-1 posts." })
})

test("crew.mention rejects an empty message", async () => {
  await expectToolError(crewMention.run({ agentId: "bea", text: "   " }, {}), "invalid_input")
})

test("crew.mention rejects a bad agent id", async () => {
  await expectToolError(crewMention.run({ agentId: "not an id", text: "hi" }, {}), "invalid_input")
})
