import { describe, expect, it } from "vitest"
import { renderToStaticMarkup } from "react-dom/server"
import { taskStateOf } from "../../lib/data/canvas"
import { DocMarkdown } from "./doc-markdown"

describe("live canvas (#135)", () => {
  const t = (code: string, state: string, dependsOn: string[] = []) => ({ code, title: code, agent: "inky" as const, state, dependsOn })

  it("a ready task waits while a dependency is not done", () => {
    const tasks = [t("T1", "completed"), t("T2", "working"), t("T3", "submitted", ["T1", "T2"]), t("T4", "submitted", ["T1"])]
    expect(taskStateOf(tasks[2], tasks)).toBe("blocked")
    expect(taskStateOf(tasks[3], tasks)).toBe("submitted")
    expect(taskStateOf(tasks[1], tasks)).toBe("working")
  })

  it("renders the crew's Markdown as text, never as HTML", () => {
    const html = renderToStaticMarkup(<DocMarkdown text={"# Persona\n- **Where:** groups\n<script>x</script>\nSee https://facebook.com/groups/a"} />)
    expect(html).toContain("<strong>Where:</strong>")
    expect(html).toContain("&lt;script&gt;")
    expect(html).toContain('href="https://facebook.com/groups/a"')
  })
})

describe("inbox bodies (#160)", () => {
  it("shows --- as a divider and never leaks ## or backticks", () => {
    const html = renderToStaticMarkup(<DocMarkdown dividers text={"## 1. Group\nhttps://x.io/g\n\ntext `code`\n\n---\n\n## 2. Other"} />)
    expect(html).toContain("<hr")
    expect(html).toContain("<code")
    expect(html).not.toContain("##")
  })
})
