import assert from "node:assert/strict"
import test from "node:test"

import { createVideoRenderTool, videoReviewMarkdown, type FileRecord, type ToolContext } from "../src/index.ts"

const SCRIPT = {
  title: "AI saves a day a week",
  sources: [{ name: "Sample report", url: "https://example.com/report" }],
  scenes: [{ type: "headline", text: "AI saves a day a week" }],
}

test("without a renderer it is a dry run and never touches storage or the Inbox", async () => {
  const tool = createVideoRenderTool()
  const result = (await tool.run({ script: SCRIPT }, { workspaceId: "ws" })) as { status: string; url: null }
  assert.equal(result.status, "dry_run")
  assert.equal(result.url, null)
})

test("it needs a script", async () => {
  const tool = createVideoRenderTool({ render: async () => ({ mp4: Buffer.from(""), durationSec: 1, notes: [], title: "" }), upload: async () => "" })
  await assert.rejects(() => tool.run({}, { workspaceId: "ws" }), /needs a script/)
})

test("renders with the brand kit, keeps the MP4 in Files with its task, copies it and asks for review in the Inbox", async () => {
  const rendered: unknown[] = []
  const uploads: { fileName: string; contentType: string; campaignId: string | null }[] = []
  const files: FileRecord[] = []
  const copies: string[] = []
  const inbox: { title: string; detail: string; taskId: string | null }[] = []
  const tool = createVideoRenderTool({
    render: async (script) => {
      rendered.push(script)
      return { mp4: Buffer.from("fake-mp4"), durationSec: 48.2, notes: ["added the source scene"], title: "AI saves a day a week" }
    },
    upload: async (f) => {
      uploads.push({ fileName: f.fileName, contentType: f.contentType, campaignId: f.campaignId })
      return `https://storage.example/${f.fileName}?token=t`
    },
  })
  const ctx: ToolContext = {
    workspaceId: "ws",
    campaignId: "camp",
    taskId: "task-1",
    agentId: "inky",
    files: { upsertArtifact: async (r: FileRecord) => void files.push(r), getArtifact: async () => null } as unknown as ToolContext["files"],
    keepCopy: async (f) => void copies.push(f.mimeType),
    inbox: { create: async (item) => (inbox.push(item), { id: "inbox-1" }) },
  }
  const result = (await tool.run({ script: SCRIPT, caption: "Một ngày mỗi tuần #AI" }, ctx)) as Record<string, unknown>
  assert.equal(result.status, "rendered")
  assert.equal(result.inboxItemId, "inbox-1")
  assert.match(String(result.detail), /Not published/)

  // The default brand (no kit in this workspace) fills name and colours.
  const brand = (rendered[0] as { brand: { name: string; colours: string[] } }).brand
  assert.ok(brand.name.length > 0)
  assert.ok(brand.colours.every((c) => /^#[0-9a-f]{6}$/i.test(c)))

  assert.equal(uploads[0]!.contentType, "video/mp4")
  assert.equal(uploads[0]!.campaignId, "camp")
  assert.match(uploads[0]!.fileName, /^video-.+\.mp4$/)
  assert.equal(files[0]!.kind, "video")
  assert.equal(files[0]!.mime_type, "video/mp4")
  assert.equal(files[0]!.task_id, "task-1")
  assert.equal(files[0]!.path, `ws/camp/${uploads[0]!.fileName}`)
  await new Promise((r) => setTimeout(r, 0))
  assert.deepEqual(copies, ["video/mp4"])

  assert.equal(inbox[0]!.title, "Video: AI saves a day a week")
  assert.equal(inbox[0]!.taskId, "task-1")
  assert.match(inbox[0]!.detail, /\]\(https:\/\/storage\.example\/video-.+\.mp4\?token=t\)/)
  assert.match(inbox[0]!.detail, /Một ngày mỗi tuần #AI/)
  assert.match(inbox[0]!.detail, /\[Sample report\]\(https:\/\/example\.com\/report\)/)
})

test("VIDEO_DRY_RUN=1 forces the dry run", async () => {
  process.env.VIDEO_DRY_RUN = "1"
  try {
    let called = false
    const tool = createVideoRenderTool({ render: async () => ((called = true), { mp4: Buffer.from(""), durationSec: 1, notes: [], title: "" }), upload: async () => "" })
    const result = (await tool.run({ script: SCRIPT }, { workspaceId: "ws" })) as { status: string }
    assert.equal(result.status, "dry_run")
    assert.equal(called, false)
  } finally {
    delete process.env.VIDEO_DRY_RUN
  }
})

test("the review note says nothing is published", () => {
  const md = videoReviewMarkdown({ url: "https://x/v.mp4", title: "T", caption: "", durationSec: 50, sources: [], notes: [] })
  assert.match(md, /Nothing is published automatically/)
  assert.match(md, /no caption yet/)
})

test("one render per step: a second call on the same task does not render (two rounds per video)", async () => {
  let renders = 0
  const tool = createVideoRenderTool({
    render: async () => ((renders += 1), { mp4: Buffer.from("x"), durationSec: 50, notes: [], title: "T" }),
    upload: async (f) => `https://s/${f.fileName}`,
    rendersSoFar: async () => ({ name: "video-1.mp4", count: 1 }),
  })
  const result = (await tool.run({ script: SCRIPT }, { workspaceId: "ws", taskId: "t1" })) as { status: string; detail: string }
  assert.equal(result.status, "limit_reached")
  assert.match(result.detail, /video-1\.mp4/)
  assert.match(result.detail, /Do not render again/)
  assert.equal(renders, 0)
})

test("the frame sheet and the frames list reach the reviewer in the Inbox", async () => {
  const uploads: string[] = []
  const inbox: string[] = []
  const tool = createVideoRenderTool({
    render: async () => ({ mp4: Buffer.from("x"), durationSec: 50, notes: [], title: "T", sheet: Buffer.from("png"), report: ['Scene 1 (headline, 3.0 s): title "Hook" 1 words / 4 chars; captions 1 chunk(s), longest 6 words at 50 px'] }),
    upload: async (f) => (uploads.push(f.fileName), `https://s/${f.fileName}`),
    rendersSoFar: async () => ({ name: null, count: 0 }),
  })
  const ctx: ToolContext = { workspaceId: "ws", taskId: "t1", inbox: { create: async (item: { detail: string }) => (inbox.push(item.detail), { id: "i1" }) } as unknown as ToolContext["inbox"] }
  const result = (await tool.run({ script: SCRIPT }, ctx)) as { status: string; detail: string; contactSheetUrl: string }
  assert.equal(result.status, "rendered")
  assert.ok(uploads.some((n) => n.endsWith("-frames.png")))
  assert.match(result.contactSheetUrl, /-frames\.png$/)
  assert.match(inbox[0]!, /One frame per scene/)
  assert.match(inbox[0]!, /Scene 1 \(headline/)
  assert.match(result.detail, /longest 6 words at 50 px/)
})
