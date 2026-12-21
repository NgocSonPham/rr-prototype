import { afterEach, describe, expect, it, vi } from "vitest"
import { backoff, parseFrame, streamReply } from "./stream.js"

const frame = (event: string, data: unknown) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`

/** A fetch Response whose body streams the given chunks. */
function response(chunks: string[], status = 200) {
  const encoder = new TextEncoder()
  return new Response(
    new ReadableStream({
      start(controller) {
        for (const chunk of chunks) controller.enqueue(encoder.encode(chunk))
        controller.close()
      },
    }),
    { status },
  )
}

describe("parseFrame", () => {
  it("reads an event name and JSON data", () => {
    expect(parseFrame('event: delta\ndata: {"text":"Dạ"}')).toEqual({ event: "delta", data: { text: "Dạ" } })
  })

  it("defaults to a message event and joins multi-line data", () => {
    expect(parseFrame('data: {"a":\ndata: 1}')).toEqual({ event: "message", data: { a: 1 } })
  })

  it("returns null for comments, empty frames and broken JSON", () => {
    expect(parseFrame(": keep-alive")).toBeNull()
    expect(parseFrame("")).toBeNull()
    expect(parseFrame("event: delta\ndata: {oops")).toBeNull()
  })
})

describe("backoff", () => {
  it("grows 0.5 s, 1 s, 2 s and stops at 8 s", () => {
    vi.spyOn(Math, "random").mockReturnValue(0)
    expect([1, 2, 3, 5, 9, 20].map(backoff)).toEqual([500, 1000, 2000, 8000, 8000, 8000])
  })
})

describe("streamReply", () => {
  afterEach(() => vi.unstubAllGlobals())

  it("delivers deltas in order and finishes on done", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        response([
          frame("delta", { text: "Dạ có ạ. " }),
          frame("delta", { text: "Ebook gửi qua email." }),
          frame("done", { contactSent: true, message: { id: "m1", from: "coco", text: "Dạ có ạ. Ebook gửi qua email." } }),
        ]),
      ),
    )
    const seen: string[] = []
    const result = await streamReply({
      url: "/api/widget/stream",
      body: { key: "b" },
      onDelta: (text: string) => seen.push(text),
    })
    expect(seen).toEqual(["Dạ có ạ. ", "Ebook gửi qua email."])
    expect(result.text).toBe("Dạ có ạ. Ebook gửi qua email.")
    expect(result.message?.id).toBe("m1")
    expect(result.contactSent).toBe(true)
  })

  it("handles frames split across chunks", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => response(['event: delta\nda', 'ta: {"text":"xin ', 'chào"}\n\nevent: done\ndata: {}\n\n'])),
    )
    let text = ""
    const result = await streamReply({ url: "/api/widget/stream", body: {}, onDelta: (delta: string) => (text += delta) })
    expect(text).toBe("xin chào")
    expect(result.text).toBe("xin chào")
  })

  it("reconnects with backoff when the connection dies before any delta", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(response([]))
      .mockResolvedValueOnce(response([frame("delta", { text: "ổn" }), frame("done", { message: null })]))
    vi.stubGlobal("fetch", fetchMock)
    vi.spyOn(Math, "random").mockReturnValue(0)
    const reconnects: number[] = []
    const result = await streamReply({ url: "/api/widget/stream", body: {}, onReconnect: (attempt: number) => reconnects.push(attempt) })
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(reconnects).toEqual([1])
    expect(result.text).toBe("ổn")
  })

  it("does not retry once part of the reply has arrived", async () => {
    const fetchMock = vi.fn(async () => response([frame("delta", { text: "nửa câu" })]))
    vi.stubGlobal("fetch", fetchMock)
    await expect(streamReply({ url: "/api/widget/stream", body: {} })).rejects.toThrow("stream ended early")
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it("uses the transcript fallback immediately when the stream cannot identify a reply", async () => {
    const fetchMock = vi.fn(async () => response([frame("error", { error: "reply_unavailable" })]))
    vi.stubGlobal("fetch", fetchMock)
    await expect(streamReply({ url: "/api/widget/stream", body: {} })).rejects.toMatchObject({ service: true })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it("gives up after the retry budget", async () => {
    const fetchMock = vi.fn(async () => new Response("", { status: 502 }))
    vi.stubGlobal("fetch", fetchMock)
    vi.spyOn(Math, "random").mockReturnValue(0)
    await expect(streamReply({ url: "/api/widget/stream", body: {}, retries: 1 })).rejects.toThrow("stream 502")
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
})
