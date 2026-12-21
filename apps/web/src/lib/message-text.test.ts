import { describe, expect, it } from "vitest"
import { publicStorageUrl, readableMessage, spans } from "./message-text"

describe("readableMessage", () => {
  it("turns raw tool markup and a JSON turn result into plain lines", () => {
    const raw = 'Đã ghi trạng thái.\\n\\n<tool>web.search</tool> <parameter name="input">{"query": "IT 30"}</parameter> </tool>{"type":"ask_human","question":"Sonny muốn sao?","options":["Chạy lại","Tạm hoãn"]}'
    const out = readableMessage(raw)
    expect(out).toContain("↳ Used web.search")
    expect(out).not.toContain("<parameter")
    expect(out).toContain("Sonny muốn sao?\n• Chạy lại\n• Tạm hoãn")
    expect(out).not.toContain("\\n")
  })
  it("splits bold and code", () => {
    expect(spans("Bộ **nhận diện** ở `brand/profile.md`")).toEqual([
      { text: "Bộ " }, { text: "nhận diện", bold: true }, { text: " ở " }, { text: "brand/profile.md", code: true },
    ])
  })
  it("moves a storage URL onto the app's Supabase host", () => {
    expect(publicStorageUrl("http://127.0.0.1:59961/storage/v1/object/sign/a.png?token=t", "http://192.168.0.54:59961")).toBe("http://192.168.0.54:59961/storage/v1/object/sign/a.png?token=t")
    expect(publicStorageUrl("https://example.com/a.png", "http://h")).toBe("https://example.com/a.png")
  })
})
