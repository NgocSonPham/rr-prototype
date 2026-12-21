import { describe, expect, it } from "vitest"
import { fileGroup, friendlyFileName } from "./files-view"

describe("files view", () => {
  it("names files for people", () => {
    expect(friendlyFileName({ name: "browser-a53d0c3b-7e57-4cc6-9d22-c5a81e4d2b4f-390-load.png", kind: "browser-qa" })).toBe("Page check · phone 390 px")
    expect(friendlyFileName({ name: "browser-a53d0c3b-7e57-4cc6-9d22-c5a81e4d2b4f-1440-load.png", kind: "browser-qa" })).toBe("Page check · desktop 1440 px")
    expect(friendlyFileName({ name: "website-audit", kind: "blackboard" })).toBe("Website audit")
    expect(friendlyFileName({ name: "brief.pdf", kind: "doc" })).toBe("Brief.pdf")
  })
  it("groups crew notes, screenshots and uploads", () => {
    expect(fileGroup({ kind: "blackboard", mimeType: "text/markdown", createdBy: "chief" })).toBe("notes")
    expect(fileGroup({ kind: "browser-qa", mimeType: "image/png", createdBy: "inky" })).toBe("images")
    expect(fileGroup({ kind: "doc", mimeType: "application/pdf", createdBy: "you" })).toBe("uploads")
  })
})
