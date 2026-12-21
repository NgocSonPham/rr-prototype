import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { expect, it } from "vitest"
import { EmptyState, emptyStateVariants } from "./empty-state"

it("renders a plain status without empty optional slots", () => {
  const html = renderToStaticMarkup(<EmptyState title="No results" testId="results" />)
  expect(html).toContain('role="status"')
  expect(html).toContain('data-testid="results"')
  expect(html).toContain("No results")
  expect(html).not.toMatch(/empty-icon|border|text-muted-foreground/)
  expect(emptyStateVariants()).toBe(emptyStateVariants({ surface: "plain", size: "section" }))
})

it("supports rich content, decorative icons, multiple actions and div props", () => {
  const html = renderToStaticMarkup(
    <EmptyState
      id="files"
      surface="canvas"
      size="page"
      tone="primary"
      icon={<svg />}
      title={<strong>Files</strong>}
      description="Create a file"
      action={<><button>Create</button><a href="/help">Help</a></>}
      className="mx-auto"
    />,
  )
  for (const token of ['id="files"', "radial-gradient", "min-h-80", "text-primary",
    'aria-hidden="true"', "<strong>Files</strong>", "Create a file", "<button>", 'href="/help"', "mx-auto"]) {
    expect(html).toContain(token)
  }
})

it("supports compact error alerts and muted panels", () => {
  const html = renderToStaticMarkup(
    <EmptyState role="alert" tone="error" size="compact" surface="card" title="Unavailable" />,
  )
  expect(html).toContain('role="alert"')
  expect(html).toMatch(/bg-card.*p-3.*text-destructive/)
  expect(emptyStateVariants({ surface: "subtle", tone: "muted" })).toMatch(/border-dashed.*text-muted-foreground/)
})
