import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import { RichSelect, type RichSelectOption } from "./rich-select"

const SAMPLE_OPTIONS: readonly RichSelectOption[] = [
  {
    value: "actor_builder_fe",
    label: "Builder FE",
    description: "UI & Client Implementation",
    badge: "FE",
    avatar: <span data-testid="avatar-fe">FE</span>,
  },
  {
    value: "actor_code_reviewer",
    label: "Code Reviewer",
    description: "Static & Architecture Review",
    badge: "Review",
  },
]

describe("RichSelect (canonical app-wide custom select)", () => {
  it("SSR renders the selected label, badge, and avatar without native select markup", () => {
    const html = renderToStaticMarkup(
      <RichSelect
        ariaLabel="Assign Builder"
        testId="assign-builder"
        value="actor_builder_fe"
        onChange={() => {}}
        options={SAMPLE_OPTIONS}
      />,
    )

    expect(html).not.toContain("<select")
    expect(html).not.toContain('role="listbox"')
    expect(html).toContain('aria-haspopup="listbox"')
    expect(html).toContain('data-testid="assign-builder"')
    expect(html).toContain("Builder FE")
    expect(html).toContain("FE")
    expect(html).toContain('data-testid="avatar-fe"')
  })

  it("renders placeholder when value does not match any option", () => {
    const html = renderToStaticMarkup(
      <RichSelect
        ariaLabel="Assign QA"
        value=""
        placeholder="Unassigned"
        onChange={() => {}}
        options={SAMPLE_OPTIONS}
      />,
    )

    expect(html).toContain("Unassigned")
    expect(html).not.toContain("<select")
  })
})
