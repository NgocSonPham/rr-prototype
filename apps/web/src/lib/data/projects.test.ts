import { describe, expect, it } from "vitest"
import { mapProject, parseLinks, projectMeta } from "./projects"

describe("projects", () => {
  it("keeps only real links from what was typed", () => {
    expect(parseLinks("https://www.linkedin.com/in/sanster/\nnot a link, https://staging.workoptional-website.pages.dev https://www.linkedin.com/in/sanster/")).toEqual([
      "https://www.linkedin.com/in/sanster/",
      "https://staging.workoptional-website.pages.dev",
    ])
  })
  it("stores what the crew reads first and reads it back", () => {
    const meta = projectMeta({ name: "Work Optional", website: "https://w.dev", references: ["https://l.in/a"], language: "en", description: " New book " })
    expect(meta).toMatchObject({ website: "https://w.dev", references: ["https://l.in/a"], language: "en", description: "New book" })
    expect(mapProject({ id: "1", name: "Work Optional", slug: "work-optional", active: true, meta })).toMatchObject({ website: "https://w.dev", references: ["https://l.in/a"], active: true })
  })
})
