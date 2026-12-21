import { describe, expect, it } from "vitest"
import type { Row } from "@rr/db"
import { DUPLICATE_SEND_MS, agentsToAsk, attachmentsOf, chatAttachmentPath, chatTitleFrom, isDuplicateSend, mapChatMessage, mentionsIn, reactionsOf } from "./chats"

const WS = "11111111-1111-4111-8111-111111111111"
const CHAT = "55555555-5555-4555-8555-555555555501"

const messageRow: Row<"messages"> = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
  workspace_id: WS,
  chat_id: CHAT,
  attachments: [],
  reasoning: null,
  reasoning_ms: null,
  task_id: null,
  context: null,
  sender: "chief",
  kind: "message",
  body: "Brief and plan are ready.",
  reply_to: null,
  reactions: {},
  deleted_at: null,
  created_at: "2026-12-08T09:05:00Z",
}

describe("reactionsOf", () => {
  it("reads the map we write", () => {
    expect(reactionsOf({ "👍": 1, "🎉": 1 })).toEqual(["👍", "🎉"])
  })

  it("reads a plain array and an empty value", () => {
    expect(reactionsOf(["❤️"])).toEqual(["❤️"])
    expect(reactionsOf({})).toEqual([])
    expect(reactionsOf(null)).toEqual([])
  })

  it("drops malformed entries", () => {
    expect(reactionsOf({ "👍": 0, "👀": "x", "✅": true })).toEqual(["✅"])
    expect(reactionsOf([1, "🙏"])).toEqual(["🙏"])
  })
})

describe("mentionsIn", () => {
  it("finds the agent behind an @name, in crew order", () => {
    expect(mentionsIn("@Inky can you draft a post?")).toEqual(["inky"])
    expect(mentionsIn("@Scout and @Ollie, look at this")).toEqual(["ollie", "scout"])
  })

  it("matches an id, a prefix and the full spaced name", () => {
    expect(mentionsIn("@inky draft it")).toEqual(["inky"])
    expect(mentionsIn("@Chief can we start?")).toEqual(["chief"])
    expect(mentionsIn("@ChiefofStaff can we start?")).toEqual(["chief"])
  })

  it("counts one agent once and ignores unknown names", () => {
    expect(mentionsIn("@Inky @Inky twice")).toEqual(["inky"])
    expect(mentionsIn("@Nobody hello")).toEqual([])
    expect(mentionsIn("no mention here")).toEqual([])
  })
})

describe("chatTitleFrom", () => {
  it("uses the first line, flattened, as the chat title", () => {
    expect(chatTitleFrom("Plan the launch of our new book\nand get 2,000 sign-ups")).toBe(
      "Plan the launch of our new book and get 2,000 sign-ups",
    )
  })

  it("shortens a long goal and names an empty one", () => {
    expect(chatTitleFrom("x".repeat(80))).toHaveLength(60)
    expect(chatTitleFrom("x".repeat(80)).endsWith("…")).toBe(true)
    expect(chatTitleFrom("   ")).toBe("New chat")
  })
})

describe("mapChatMessage", () => {
  it("maps a row to the message shape", () => {
    const m = mapChatMessage(messageRow)
    expect(m).toEqual({
      id: messageRow.id,
      sender: "chief",
      kind: "message",
      body: "Brief and plan are ready.",
      replyTo: null,
      reactions: [],
      deleted: false,
      attachments: [],
      reasoning: null,
      reasoningMs: null,
      createdAt: "2026-12-08T09:05:00Z",
    })
  })

  it("keeps a reply, reactions and a soft delete", () => {
    const m = mapChatMessage({
      ...messageRow,
      sender: "you",
      body: null,
      reply_to: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2",
      reactions: { "👍": 1 },
      deleted_at: "2026-12-08T10:00:00Z",
    })
    expect(m.sender).toBe("you")
    expect(m.body).toBe("")
    expect(m.replyTo).toBe("bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2")
    expect(m.reactions).toEqual(["👍"])
    expect(m.deleted).toBe(true)
  })
})

describe("agentsToAsk (#135: the Brief card's Answer and Skip reach Chief)", () => {
  it("asks Chief for a Brief answer that mentions nobody", () => {
    expect(agentsToAsk("Key lines from the books: ...", ["chief"])).toEqual(["chief"])
  })
  it("adds the @mentions once each, after the agents asked", () => {
    expect(agentsToAsk("@Inky and @chief, see this", ["chief"])).toEqual(["chief", "inky"])
  })
  it("a plain message with no mention asks nobody", () => {
    expect(agentsToAsk("thanks")).toEqual([])
  })
})

describe("isDuplicateSend (a laggy double press)", () => {
  it("drops the same text in the same chat within 10 s, not other chats, texts or later sends", () => {
    const t = 1_000_000
    expect(isDuplicateSend("dup-chat", "1. What does ready mean?", t)).toBe(false)
    expect(isDuplicateSend("dup-chat", " 1. What does ready mean? ", t + 2_000)).toBe(true)
    expect(isDuplicateSend("dup-other", "1. What does ready mean?", t + 2_000)).toBe(false)
    expect(isDuplicateSend("dup-chat", "Something else", t + 2_000)).toBe(false)
    expect(isDuplicateSend("dup-chat", "1. What does ready mean?", t + DUPLICATE_SEND_MS + 1)).toBe(false)
  })
})

describe("chat attachments", () => {
  it("stores files under the workspace's chat folder with a safe name", () => {
    expect(chatAttachmentPath("ws", "chat", "Ảnh bìa (1).png", 5)).toBe("ws/chat/chat/5-Anh-bia-1-.png")
    expect(chatAttachmentPath("ws", "chat", "???", 5)).toBe("ws/chat/chat/5-file")
  })
  it("reads the stored list and skips junk", () => {
    expect(attachmentsOf([{ name: "a.png", path: "ws/chat/c/1-a.png", mime: "image/png", size: 10 }, { name: 1 }, "x"])).toEqual([{ name: "a.png", path: "ws/chat/c/1-a.png", mime: "image/png", size: 10 }])
    expect(attachmentsOf(null)).toEqual([])
  })
})

describe("reasoning in chat replies", () => {
  it("splits an old reply's <think> block out of the body on read", () => {
    const m = mapChatMessage({ ...messageRow, sender: "chief", body: "<think>Sonny wants Facebook only.</think>Dạ, em làm ngay." })
    expect(m.body).toBe("Dạ, em làm ngay.")
    expect(m.reasoning).toBe("Sonny wants Facebook only.")
  })
  it("prefers the stored reasoning and leaves the owner's text alone", () => {
    expect(mapChatMessage({ ...messageRow, sender: "chief", body: "Ok", reasoning: "r", reasoning_ms: 12000 })).toMatchObject({ body: "Ok", reasoning: "r", reasoningMs: 12000 })
    expect(mapChatMessage({ ...messageRow, sender: "you", body: "<think>x</think>" }).body).toBe("<think>x</think>")
  })
})

describe("crew offline banner (owner 10 Dec)", () => {
  it("is online only with a check-in in the last 30 s", async () => {
    const { crewOnline } = await import("./chats")
    const now = Date.parse("2026-12-10T16:00:00Z")
    expect(crewOnline(["2026-12-10T15:59:50Z"], now)).toBe(true)
    expect(crewOnline(["2026-12-10T15:59:00Z"], now)).toBe(false)
    expect(crewOnline([], now)).toBe(false)
  })
})
