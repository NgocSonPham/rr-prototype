import { describe, expect, it } from "vitest"
import { groupAssets, isGeneratedAsset, type AssetFile } from "./brand-assets"

const file = (over: Partial<AssetFile>): AssetFile => ({
  id: "f",
  name: "post.png",
  path: "ws/c1/post.png",
  kind: "image",
  mime_type: "image/png",
  campaign_id: "c1",
  task_id: null,
  created_by: "inky",
  created_at: "2026-12-10T08:00:00Z",
  ...over,
})

describe("brand assets", () => {
  it("keeps only what the crew generated", () => {
    expect(isGeneratedAsset(file({}))).toBe(true)
    expect(isGeneratedAsset(file({ kind: "browser-qa" }))).toBe(true)
    expect(isGeneratedAsset(file({ kind: "upload", mime_type: "image/png" }))).toBe(false)
    expect(isGeneratedAsset(file({ kind: "blackboard", mime_type: "text/markdown" }))).toBe(false)
  })

  it("groups by campaign, then task (loose files last), newest first", () => {
    const groups = groupAssets(
      [
        file({ id: "a", task_id: "t3", created_at: "2026-12-10T08:00:00Z" }),
        file({ id: "b", task_id: null, created_at: "2026-12-10T09:00:00Z" }),
        file({ id: "c", task_id: "t3", created_at: "2026-12-10T10:00:00Z" }),
        file({ id: "d", campaign_id: null, created_at: "2026-12-09T10:00:00Z" }),
        file({ id: "e", kind: "upload" }),
      ],
      { c1: "Book launch" },
      { t3: { code: "T3", title: "Week 1 posts" } },
    )
    expect(groups.map((g) => [g.label, g.count])).toEqual([["Book launch", 3], ["No campaign", 1]])
    expect(groups[0]!.tasks.map((t) => [t.label, t.files.map((f) => f.id)])).toEqual([
      ["T3 · Week 1 posts", ["c", "a"]],
      ["Not from a task", ["b"]],
    ])
  })
})
