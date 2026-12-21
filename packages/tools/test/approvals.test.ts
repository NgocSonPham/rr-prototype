import assert from "node:assert/strict"
import test from "node:test"

import { ToolError, approvalsCreate } from "../src/index.ts"
import type { ApprovalRequestInput } from "../src/index.ts"

async function expectToolError(promise: Promise<unknown>, code: string): Promise<void> {
  await assert.rejects(promise, (error: unknown) => {
    assert.ok(error instanceof ToolError, `expected a ToolError, got ${String(error)}`)
    assert.equal(error.code, code)
    return true
  })
}

function queue(): { requests: ApprovalRequestInput[] } & {
  approvals: { create(request: ApprovalRequestInput): Promise<{ id: string }> }
} {
  const requests: ApprovalRequestInput[] = []
  return {
    requests,
    approvals: {
      async create(request) {
        requests.push(request)
        return { id: `approval-${requests.length}` }
      },
    },
  }
}

test("approvals.create queues a Facebook post for the human, it never publishes", async () => {
  const inbox = queue()
  const result = await approvalsCreate.run(
    { channel: "facebook", text: "Rule 1: never invest money you need in 3 years.", title: "Rule 1 card" },
    { approvals: inbox.approvals },
  )

  assert.deepEqual(result, {
    status: "waiting_for_approval",
    approval_id: "approval-1",
    channel: "facebook",
    tool: "facebook.page.post",
  })
  assert.equal(inbox.requests.length, 1)
  assert.equal(inbox.requests[0].tool, "facebook.page.post")
  assert.equal(inbox.requests[0].title, "Approve facebook.page.post")
  assert.match(inbox.requests[0].detail, /Publish "Rule 1/)
  assert.match(inbox.requests[0].detail, /Facebook/)
  assert.deepEqual(inbox.requests[0].input, {
    text: "Rule 1: never invest money you need in 3 years.",
    channel: "facebook",
  })
})

test("approvals.create keeps the content item it is about", async () => {
  const inbox = queue()
  await approvalsCreate.run(
    { channel: "instagram", text: "The 3-year rule.", content_item_id: "content-7", image_url: "https://example.com/a.png" },
    { approvals: inbox.approvals },
  )

  assert.equal(inbox.requests[0].tool, "instagram.publish")
  assert.equal(inbox.requests[0].contentItemId, "content-7")
  assert.deepEqual(inbox.requests[0].input, {
    text: "The 3-year rule.",
    channel: "instagram",
    imageUrl: "https://example.com/a.png",
    content_item_id: "content-7",
  })
})

test("approvals.create refuses an Instagram post without an image", async () => {
  await expectToolError(
    approvalsCreate.run({ channel: "instagram", text: "No image" }, { approvals: queue().approvals }),
    "invalid_input",
  )
})

test("approvals.create rejects an unknown channel and empty copy", async () => {
  await expectToolError(
    approvalsCreate.run({ channel: "tiktok", text: "Hi" }, { approvals: queue().approvals }),
    "invalid_input",
  )
  await expectToolError(
    approvalsCreate.run({ channel: "facebook", text: "   " }, { approvals: queue().approvals }),
    "invalid_input",
  )
})

test("approvals.create says the queue is not connected instead of pretending", async () => {
  await expectToolError(
    approvalsCreate.run({ channel: "facebook", text: "Rule 1" }, {}),
    "not_connected",
  )
})

test("approvals.create queues a LinkedIn post for linkedin.profile.post with its image", async () => {
  const inbox = queue()
  const result = await approvalsCreate.run(
    { channel: "linkedin", text: "What I learned writing the book.", image_url: "https://example.com/cover.png" },
    { approvals: inbox.approvals },
  )
  assert.equal((result as { tool: string }).tool, "linkedin.profile.post")
  assert.match(inbox.requests[0].detail, /LinkedIn/)
  assert.deepEqual(inbox.requests[0].input, {
    text: "What I learned writing the book.",
    channel: "linkedin",
    image_url: "https://example.com/cover.png",
  })
})
