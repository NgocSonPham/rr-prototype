import { createHash } from "node:crypto"
import { getSharp } from "next/dist/server/image-optimizer/sharp"
import { beforeAll, describe, expect, it } from "vitest"
import { excerpt, inspect } from "./content"
import { fileRefsSchema } from "./server"
import { FileError } from "./types"
import type { FileRef } from "./types"
const REV_A = "66666666-6666-4666-8666-666666666666"
const REV_B = "77777777-7777-4777-8777-777777777777"
const TEXT_BYTES = new Uint8Array(Buffer.from("hello", "utf8"))
let pngBytes: Uint8Array<ArrayBuffer>

beforeAll(async () => {
  const sharp = getSharp(undefined, undefined)
  const buffer = await sharp({
    create: {
      width: 2,
      height: 2,
      channels: 3,
      background: { r: 255, g: 0, b: 0 },
    },
  })
    .png()
    .toBuffer()
  pngBytes = new Uint8Array(buffer)
})

function sha256(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex")
}

const utf16Bytes = new TextEncoder().encode("Before\nRevenues Rocket\nAfter")
const quoteRef = (revision: string, text: string) => ({
  revision,
  quote: { start: 7, end: 7 + text.length, text },
})
const pinRef = (revision: string, x = 0.5, y = 0.5) => ({ revision, pin: { x, y } })
describe("FileError", () => {
  it("keeps its status and message", () => {
    const error = new FileError(409, "conflict")
    expect(error).toBeInstanceOf(Error)
    expect(error).toBeInstanceOf(FileError)
    expect(error.status).toBe(409)
    expect(error.message).toBe("conflict")
  })
})

describe("inspect", () => {
  it("accepts valid txt files and returns the content metadata", async () => {
    const bytes = new Uint8Array(Buffer.from("Revenues Rocket", "utf8"))
    const info = await inspect(new File([bytes], "notes.txt", { type: "text/plain" }), false)
    expect(info.name).toBe("notes.txt")
    expect(info.mime).toBe("text/plain")
    expect(info.size).toBe(bytes.byteLength)
    expect(info.sha256).toBe(sha256(bytes))
    expect(Array.from(info.bytes)).toEqual(Array.from(bytes))
  })

  it("accepts valid markdown files", async () => {
    const bytes = new Uint8Array(Buffer.from("# Title\n\nBody", "utf8"))
    const info = await inspect(new File([bytes], "readme.md", { type: "text/markdown" }), false)
    expect(info.name).toBe("readme.md")
    expect(info.mime).toBe("text/markdown")
    expect(info.sha256).toBe(sha256(bytes))
  })

  it("accepts html only as output", async () => {
    const bytes = new Uint8Array(Buffer.from("<h1>Hello</h1>", "utf8"))
    const html = new File([bytes], "report.html", { type: "text/html" })
    const info = await inspect(html, true)
    expect(info.name).toBe("report.html")
    expect(info.mime).toBe("text/html")
    expect(info.sha256).toBe(sha256(bytes))
    await expect(inspect(html, false)).rejects.toThrow()
  })

  it("accepts a png image and hashes its exact bytes", async () => {
    const info = await inspect(new File([pngBytes], "pixel.png", { type: "image/png" }), false)
    expect(info.name).toBe("pixel.png")
    expect(info.mime).toBe("image/png")
    expect(info.size).toBe(pngBytes.byteLength)
    expect(info.sha256).toBe(sha256(pngBytes))
    expect(Array.from(info.bytes)).toEqual(Array.from(pngBytes))
  })

  it("rejects a mismatched MIME type", async () => {
    await expect(inspect(new File(["plain"], "notes.txt", { type: "image/png" }), false)).rejects.toThrow()
    await expect(inspect(new File([pngBytes], "notes.txt", { type: "text/plain" }), false)).rejects.toThrow()
  })

  it("rejects a fake png and a fake pdf", async () => {
    await expect(inspect(new File(["not a png"], "fake.png", { type: "image/png" }), false)).rejects.toThrow()
    await expect(
      inspect(new File(["not a pdf"], "fake.pdf", { type: "application/pdf" }), false),
    ).rejects.toThrow()
  })

  it("rejects invalid utf-8 text", async () => {
    const bad = new Uint8Array([0xc3, 0x28])
    await expect(inspect(new File([bad], "bad.txt", { type: "text/plain" }), false)).rejects.toThrow()
  })

  it("rejects unsafe paths", async () => {
    await expect(
      inspect(new File(["hello"], "../secret.txt", { type: "text/plain" }), false),
    ).rejects.toThrow()
  })

  it("rejects empty files", async () => {
    await expect(inspect(new File([], "empty.txt", { type: "text/plain" }), false)).rejects.toThrow()
  })

  it("rejects files larger than 10 MiB", async () => {
    const tooBig = new Uint8Array(10 * 1024 * 1024 + 1)
    await expect(inspect(new File([tooBig], "big.txt", { type: "text/plain" }), false)).rejects.toThrow()
  })
})

describe("excerpt", () => {
  it("finds an exact quote in UTF-16 offsets", async () => {
    const result = await excerpt(utf16Bytes, "text/plain", quoteRef(REV_A, "Revenues Rocket"))
    expect(typeof result).toBe("string")
    expect(result).toContain("Revenues Rocket")
  })

  it("rejects a mismatched quote", async () => {
    await expect(excerpt(utf16Bytes, "text/plain", quoteRef(REV_A, "Not in the file"))).rejects.toThrow()
  })

  it("accepts a pin on an image and rejects a pin on text", async () => {
    const pin = pinRef(REV_B)
    const pinned = await excerpt(pngBytes, "image/png", pin)
    expect(typeof pinned).toBe("string")
    await expect(excerpt(TEXT_BYTES, "text/plain", pin)).rejects.toThrow()
  })
})

describe("fileRefsSchema", () => {
  function revision(index: number): string {
    return `00000000-0000-4000-8000-${index.toString(16).padStart(12, "0")}`
  }

  it("accepts a good quote and pin on separate revisions", () => {
    const parsed = fileRefsSchema.safeParse([quoteRef(REV_A, "Revenues Rocket"), pinRef(REV_B)])
    expect(parsed.success).toBe(true)
  })

  it("rejects duplicate revisions", () => {
    expect(
      fileRefsSchema.safeParse([quoteRef(REV_A, "Revenues Rocket"), quoteRef(REV_A, "Another quote")])
        .success,
    ).toBe(false)
    expect(fileRefsSchema.safeParse([quoteRef(REV_A, "Revenues Rocket"), pinRef(REV_A)]).success).toBe(false)
  })

  it("rejects more than five refs", () => {
    const refs = Array.from({ length: 6 }, (_, index) => quoteRef(revision(index + 1), "Revenues Rocket"))
    expect(fileRefsSchema.safeParse(refs).success).toBe(false)
  })

  it("rejects an invalid pin", () => {
    expect(fileRefsSchema.safeParse([pinRef(REV_B, -1, -1)]).success).toBe(false)
    const missing = {
      kind: "pin",
      type: "pin",
      revision: REV_B,
    } as unknown as FileRef
    expect(fileRefsSchema.safeParse([missing]).success).toBe(false)
  })
})
