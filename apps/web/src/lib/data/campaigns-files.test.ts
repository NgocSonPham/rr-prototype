import { describe, expect, it } from "vitest"
import type { Row } from "@rr/db"
import { fileInsert, fileKind, formatFileSize, mapFile, storagePath } from "./campaigns-files"

const WS = "11111111-1111-4111-8111-111111111111"
const CAMPAIGN_ID = "33333333-3333-4333-8333-333333333333"

const fileRow: Row<"files"> = {
  id: "dddddddd-dddd-4ddd-8ddd-dddddddddd01",
  workspace_id: WS,
  campaign_id: CAMPAIGN_ID,
  chat_id: null,
  name: "Campaign brief",
  path: "campaigns/book-launch/campaign-brief.md",
  mime_type: "text/markdown",
  size: 4820,
  kind: "doc",
  created_by: "chief",
  task_id: null,
  created_at: "2026-12-08T09:06:00Z",
}

describe("mapFile", () => {
  it("maps a files row into the shape the Files card draws", () => {
    expect(mapFile(fileRow)).toEqual({
      id: fileRow.id,
      name: "Campaign brief",
      path: fileRow.path,
      mimeType: "text/markdown",
      size: 4820,
      kind: "doc",
      createdBy: "chief",
      createdAt: "2026-12-08T09:06:00Z",
    })
  })

  it("fills the nullable columns", () => {
    const file = mapFile({ ...fileRow, mime_type: null, size: null, kind: null, created_by: null })
    expect(file.mimeType).toBe("")
    expect(file.size).toBe(0)
    expect(file.kind).toBe("file")
    expect(file.createdBy).toBe("")
  })
})

describe("formatFileSize", () => {
  it("shows bytes, kilobytes and megabytes", () => {
    expect(formatFileSize(482)).toBe("482 B")
    expect(formatFileSize(4820)).toBe("4.7 KB")
    expect(formatFileSize(204_800)).toBe("200 KB")
    expect(formatFileSize(1_572_864)).toBe("1.5 MB")
    expect(formatFileSize(0)).toBe("—")
    expect(formatFileSize(null)).toBe("—")
  })
})

describe("fileKind", () => {
  it("picks the icon kind from the mime type or the extension", () => {
    expect(fileKind("image/png", "cover.png")).toBe("image")
    expect(fileKind("text/csv", "personas.csv")).toBe("table")
    expect(fileKind("", "matrix.xlsx")).toBe("table")
    expect(fileKind("application/json", "launch-plan.json")).toBe("plan")
    expect(fileKind("text/markdown", "brief.md")).toBe("doc")
    expect(fileKind("application/zip", "bundle.zip")).toBe("file")
  })
})

describe("storagePath", () => {
  it("puts the object under the workspace and campaign with a stamp and keeps the extension", () => {
    expect(storagePath(WS, CAMPAIGN_ID, { name: "Brand voice guide.md" }, 1000)).toBe(
      `${WS}/${CAMPAIGN_ID}/1000-Brand-voice-guide.md`,
    )
  })

  it("strips everything Storage rejects and collapses the dashes", () => {
    expect(storagePath(WS, CAMPAIGN_ID, { name: "Personas matrix (v2).csv" }, 7)).toBe(
      `${WS}/${CAMPAIGN_ID}/7-Personas-matrix-v2-.csv`,
    )
  })

  it("keeps a long name under 80 characters and survives a name with no extension", () => {
    const long = storagePath(WS, CAMPAIGN_ID, { name: `${"a".repeat(140)}.pdf` }, 9)
    expect(long.slice(`${WS}/${CAMPAIGN_ID}/9-`.length)).toHaveLength(80)
    expect(storagePath(WS, CAMPAIGN_ID, { name: "README" }, 9)).toBe(`${WS}/${CAMPAIGN_ID}/9-README`)
  })

  it("gives two uploads of the same name their own object", () => {
    expect(storagePath(WS, CAMPAIGN_ID, { name: "plan.pdf" }, 1)).not.toBe(
      storagePath(WS, CAMPAIGN_ID, { name: "plan.pdf" }, 2),
    )
  })

  it("keeps two workspaces' uploads apart even for the same campaign id", () => {
    const other = "22222222-2222-4222-8222-222222222222"
    expect(storagePath(WS, CAMPAIGN_ID, { name: "plan.pdf" }, 1)).not.toBe(
      storagePath(other, CAMPAIGN_ID, { name: "plan.pdf" }, 1),
    )
  })
})

describe("fileInsert", () => {
  it("records the upload against the campaign and the workspace", () => {
    expect(
      fileInsert(CAMPAIGN_ID, WS, { name: "Plan.pdf", type: "application/pdf", size: 12_000 }, "campaigns/x/1-Plan.pdf"),
    ).toEqual({
      workspace_id: WS,
      campaign_id: CAMPAIGN_ID,
      name: "Plan.pdf",
      path: "campaigns/x/1-Plan.pdf",
      mime_type: "application/pdf",
      size: 12_000,
      kind: "doc",
      created_by: "you",
    })
  })

  it("marks an image upload as an image", () => {
    expect(fileInsert(CAMPAIGN_ID, WS, { name: "cover.png", type: "image/png", size: 1 }, "p").kind).toBe("image")
  })
})
