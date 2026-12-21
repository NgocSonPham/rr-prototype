import { beforeEach, describe, expect, it, vi } from "vitest"
import { getClient } from "./client"
import { answerInboxItem, approveInboxItem, approveReplyWithText, approveShareKit, markShareKitPosted, rejectReply, rejectShareKit, requestInboxChanges, retryInboxItem } from "./inbox-actions"

const item = { id: "item-1", kind: "question", agent: "inky", title: "Can I quote it?", detail: "", due: "Today", urgency: "now", task: "T1" } as const

vi.mock("./client")
beforeEach(() => vi.mocked(getClient).mockReset().mockReturnValue(null))

describe("approveInboxItem", () => {
  it("requires an explicit answer for questions", async () => {
    const result = await approveInboxItem(item)
    expect(result.ok).toBe(false)
    expect(result.error).toBe("Choose or write an answer.")
  })
})

describe("answerInboxItem", () => {
  it("sends the whole chosen option, including its comma", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: { status: "queued" }, error: null })
    vi.mocked(getClient).mockReturnValue({ rpc } as unknown as ReturnType<typeof getClient>)
    const option = "Yes, in organic posts only"
    const question = {
      ...item,
      detail: "Can I quote the headline in ads, or only in organic posts?",
      options: ["No", option],
    }

    expect(await answerInboxItem(question, option)).toMatchObject({ ok: true })
    expect(rpc).toHaveBeenCalledWith("inbox_decide", {
      p_id: item.id,
      p_decision: "answer",
      p_note: option,
    })
  })

  it("refuses an empty answer without touching the database", async () => {
    const result = await answerInboxItem(item, "   ")
    expect(result.ok).toBe(false)
    expect(result.error).toMatch(/write an answer/i)
  })

  it("accepts typed text (mock mode: the card just drops)", async () => {
    const result = await answerInboxItem(item, "  Organic posts only  ")
    expect(result).toEqual({ ok: true, persisted: false })
  })
})

describe("requestInboxChanges", () => {
  it("refuses an empty note without touching the database", async () => {
    const result = await requestInboxChanges(
      { id: "item-1", kind: "approval", agent: "ollie", title: "Review T5", detail: "", due: "Today", urgency: "now" },
      "   ",
    )
    expect(result.ok).toBe(false)
    expect(result.error).toMatch(/what should change/i)
  })

  it("accepts a note (mock mode: the card just drops)", async () => {
    const result = await requestInboxChanges(
      { id: "item-1", kind: "approval", agent: "ollie", title: "Review T5", detail: "", due: "Today", urgency: "now" },
      "  Shorten the hooks  ",
    )
    expect(result).toEqual({ ok: true, persisted: false })
  })
})

describe("try again on a failed step (#151)", () => {
  const failed = {
    ...item,
    kind: "failed",
    agent: "ollie",
    title: "A task stopped after tool failures",
    detail: "3 tool calls failed this turn",
  } as const

  it("queues a retry through the same inbox_decide RPC", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: { status: "queued" }, error: null })
    vi.mocked(getClient).mockReturnValue({ rpc } as unknown as ReturnType<typeof getClient>)

    expect(await retryInboxItem(failed)).toMatchObject({ ok: true, persisted: true })
    expect(rpc).toHaveBeenCalledWith("inbox_decide", {
      p_id: item.id,
      p_decision: "retry",
      p_note: null,
    })
  })

  it("only retries a failed card", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: { status: "queued" }, error: null })
    vi.mocked(getClient).mockReturnValue({ rpc } as unknown as ReturnType<typeof getClient>)

    expect(await retryInboxItem(item)).toMatchObject({ ok: false })
    expect(rpc).not.toHaveBeenCalled()
  })
})

describe("comment reply approvals (#125)", () => {
  const reply = {
    ...item,
    kind: "reply",
    agent: "coco",
    reply: { channel: "facebook", author: "Minh", comment: "Is it free?", draft: "Yes, chapter one is free.", reason: "approve each" },
  } as const

  function client() {
    const rpc = vi.fn().mockResolvedValue({ data: { status: "queued" }, error: null })
    vi.mocked(getClient).mockReturnValue({ rpc } as unknown as ReturnType<typeof getClient>)
    return rpc
  }

  it("approve queues the send through inbox_reply_decide", async () => {
    const rpc = client()
    expect(await approveInboxItem(reply)).toMatchObject({ ok: true, persisted: true })
    expect(rpc).toHaveBeenCalledWith("inbox_reply_decide", { p_id: "item-1", p_decision: "approve", p_text: null })
  })

  it("edit sends the edited text with the approval", async () => {
    const rpc = client()
    await approveReplyWithText(reply, "  Yes, and chapter two too.  ")
    expect(rpc).toHaveBeenCalledWith("inbox_reply_decide", { p_id: "item-1", p_decision: "approve", p_text: "Yes, and chapter two too." })
  })

  it("an empty edit is refused", async () => {
    const rpc = client()
    expect(await approveReplyWithText(reply, "   ")).toMatchObject({ ok: false })
    expect(rpc).not.toHaveBeenCalled()
  })

  it("reject closes the card without sending", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: { status: "rejected" }, error: null })
    vi.mocked(getClient).mockReturnValue({ rpc } as unknown as ReturnType<typeof getClient>)
    expect(await rejectReply(reply)).toMatchObject({ ok: true })
    expect(rpc).toHaveBeenCalledWith("inbox_reply_decide", { p_id: "item-1", p_decision: "reject", p_text: null })
  })
})

describe("share kits", () => {
  const kit = { id: "kit-1", kind: "question", agent: "inky", title: "Share kit: 3 groups", detail: "", due: "", urgency: "today", task: "T2" } as const

  function fakeClient(payload: Record<string, unknown> = { keep: true }) {
    const update = vi.fn().mockReturnValue({ eq: vi.fn().mockResolvedValue({ error: null }) })
    const select = vi.fn().mockReturnValue({ eq: vi.fn().mockReturnValue({ maybeSingle: vi.fn().mockResolvedValue({ data: { payload }, error: null }) }) })
    const rpc = vi.fn().mockResolvedValue({ data: { status: "queued" }, error: null })
    const from = vi.fn().mockReturnValue({ select, update })
    vi.mocked(getClient).mockReturnValue({ from, rpc } as unknown as ReturnType<typeof getClient>)
    return { update, rpc }
  }

  it("approving stores the picked start and spacing on the payload, nothing is queued", async () => {
    const { update, rpc } = fakeClient()
    expect(await approveShareKit(kit, "2026-12-10T13:00:00.000Z", 30)).toMatchObject({ ok: true, persisted: true })
    const written = update.mock.calls[0]![0] as { payload: Record<string, unknown> }
    expect(written.payload).toMatchObject({ keep: true, share_schedule: { start: "2026-12-10T13:00:00.000Z", spacing_min: 30 } })
    expect(rpc).not.toHaveBeenCalled()
  })

  it("refuses a bad time or spacing without touching the database", async () => {
    const { update } = fakeClient()
    expect((await approveShareKit(kit, "later", 30)).ok).toBe(false)
    expect((await approveShareKit(kit, "2026-12-10T13:00:00.000Z", -1)).ok).toBe(false)
    expect(update).not.toHaveBeenCalled()
  })

  it("rejecting drops the schedule and tells the waiting step", async () => {
    const { update, rpc } = fakeClient({ share_schedule: { start: "2026-12-10T13:00:00.000Z", spacing_min: 30 } })
    expect(await rejectShareKit(kit)).toMatchObject({ ok: true })
    const written = update.mock.calls[0]![0] as { payload: Record<string, unknown> }
    expect(written.payload.share_schedule).toBeUndefined()
    expect(typeof written.payload.share_rejected_at).toBe("string")
    expect(rpc).toHaveBeenCalledWith("inbox_decide", expect.objectContaining({ p_id: "kit-1", p_decision: "answer" }))
  })

  it("marking posted answers the waiting step", async () => {
    const { rpc } = fakeClient()
    expect(await markShareKitPosted(kit)).toMatchObject({ ok: true })
    expect(rpc).toHaveBeenCalledWith("inbox_decide", { p_id: "kit-1", p_decision: "answer", p_note: "Posted in the groups by hand." })
  })
})

describe("answering an item no task waits for", () => {
  it("closes the card after the answer is recorded", async () => {
    const calls: string[] = []
    const update: { eq: () => unknown; then: (r: (v: { error: null }) => void) => void } = { eq: () => update, then: (r) => r({ error: null }) }
    const client = {
      rpc: async (name: string) => (calls.push(name), { data: { status: "queued" }, error: null }),
      from: (table: string) => (calls.push(`update:${table}`), { update: () => update }),
    }
    vi.mocked(getClient).mockReturnValue(client as never)
    const { task: _task, ...taskless } = item
    const result = await answerInboxItem(taskless as never, "Looks good")
    expect(result.ok).toBe(true)
    expect(calls).toEqual(["inbox_decide", "update:inbox_items"])
  })
})
