import { EventEmitter } from "node:events"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { download } from "./download"
type FakeReq = EventEmitter & { destroy: () => void }
type FakeRes = FakeReq & { statusCode: number; headers: Record<string, string> }
const mocks = vi.hoisted(() => ({
  resolve4: vi.fn<(host: string, options?: unknown) => Promise<string[]>>(),
  get: vi.fn<(url: URL, options: unknown, callback: (res: FakeRes) => void) => FakeReq>(),
}))
vi.mock("node:dns/promises", () => ({ resolve4: mocks.resolve4 }))
vi.mock("node:https", () => ({ get: mocks.get }))
const TARGET = "https://brand.example/cover.webp"
const TYPES = ["image/webp"]
const ORIGIN = "https://brand.example"
const PUBLIC_IP = "93.184.216.34"
const BODY = Buffer.from("image-bytes")
const call = (signal = new AbortController().signal) => download(TARGET, TYPES, signal, ORIGIN)
const makeRes = (statusCode: number, location?: string): FakeRes => {
  const res = new EventEmitter() as FakeRes
  res.statusCode = statusCode
  res.headers = { "content-type": "image/webp", ...(location ? { location } : {}) }
  res.destroy = vi.fn()
  return res
}
const queueResponse = (statusCode = 200, location?: string) => {
  mocks.get.mockImplementationOnce((_url, _options, callback) => {
    const req = Object.assign(new EventEmitter(), { destroy: vi.fn() }) as FakeReq
    const res = makeRes(statusCode, location)
    callback(res)
    queueMicrotask(() => (res.emit("data", BODY), res.emit("end")))
    return req
  })
}
beforeEach(() => {
  vi.resetAllMocks()
  mocks.resolve4.mockResolvedValue([PUBLIC_IP])
})
describe("download", () => {
  it("retries 503 then returns bytes", async () => {
    queueResponse(503)
    queueResponse(200)
    const result = await call()
    expect(mocks.get).toHaveBeenCalledTimes(2)
    expect([result.bytes, result.mime, result.url.href]).toEqual([BODY, "image/webp", TARGET])
  })
  it("rejects a 404 once", async () => {
    queueResponse(404)
    await expect(call()).rejects.toThrow()
    expect(mocks.get).toHaveBeenCalledTimes(1)
  })
  it("rejects after two 503 responses", async () => {
    queueResponse(503)
    queueResponse(503)
    await expect(call()).rejects.toThrow()
    expect(mocks.get).toHaveBeenCalledTimes(2)
  })
  it("aborts while DNS is pending", async () => {
    mocks.resolve4.mockImplementation(() => new Promise<string[]>(() => {}))
    const controller = new AbortController()
    const pending = call(controller.signal)
    const rejection = expect(pending).rejects.toThrow()
    await Promise.resolve()
    controller.abort()
    await rejection
    expect(mocks.get).not.toHaveBeenCalled()
  })
  it("rejects a cross-origin redirect once", async () => {
    queueResponse(302, "https://evil.example/cover.webp")
    await expect(call()).rejects.toThrow()
    expect(mocks.get).toHaveBeenCalledTimes(1)
  })
  it("rejects a private IP without a request", async () => {
    mocks.resolve4.mockResolvedValue(["10.0.0.8"])
    await expect(call()).rejects.toThrow()
    expect(mocks.get).not.toHaveBeenCalled()
  })
  it("times out during pending DNS on the first attempt and succeeds on retry", async () => {
    queueResponse(200)
    const controller = new AbortController()
    const timeoutSpy = vi.spyOn(AbortSignal, "timeout").mockReturnValueOnce(controller.signal)
    mocks.resolve4.mockImplementationOnce(() => new Promise<string[]>(() => {}))
    try {
      const pending = call()
      await Promise.resolve()
      controller.abort()
      const result = await pending
      expect(result.bytes).toEqual(BODY)
      expect(mocks.resolve4).toHaveBeenCalledTimes(2)
      expect(mocks.get).toHaveBeenCalledTimes(1)
    } finally {
      timeoutSpy.mockRestore()
    }
  })
  it("rejects without retrying DNS or fetching when aborted during lookup", async () => {
    mocks.resolve4.mockImplementationOnce(() => new Promise<string[]>(() => {}))
    const controller = new AbortController()
    const pending = download(TARGET, TYPES, controller.signal, ORIGIN)
    await Promise.resolve()
    controller.abort()
    await expect(pending).rejects.toThrow()
    expect(mocks.resolve4).toHaveBeenCalledTimes(1)
    expect(mocks.get).not.toHaveBeenCalled()
  })
})
