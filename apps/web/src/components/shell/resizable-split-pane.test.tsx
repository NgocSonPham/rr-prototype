import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, describe, expect, it, vi } from "vitest"
import {
  clampSplitPercent,
  readStoredSplitPercent,
  resetStoredSplitPercent,
  ResizableSplitPane,
  SPLIT_STORAGE_PREFIX,
  writeStoredSplitPercent,
} from "./resizable-split-pane"

describe("ResizableSplitPane helpers", () => {
  afterEach(() => {
    resetStoredSplitPercent()
    vi.unstubAllGlobals()
  })

  it("clamps split percentages safely against minLeftPx and minRightPx", () => {
    // 1000px container: minLeft=280 (28%), minRight=360 (maxLeft=64%)
    expect(clampSplitPercent(10, 1000, 280, 360)).toBe(28)
    expect(clampSplitPercent(90, 1000, 280, 360)).toBe(64)
    expect(clampSplitPercent(44.44, 1000, 280, 360)).toBe(44.4)
    expect(clampSplitPercent(Number.NaN, 1000, 280, 360)).toBe(40)
    // Zero/invalid container falls back to 20..80 safe range
    expect(clampSplitPercent(5, 0, 280, 360)).toBe(20)
    expect(clampSplitPercent(95, 0, 280, 360)).toBe(80)
  })

  it("persists and resets split percentages via localStorage under rr.split.<key>", () => {
    const store = new Map<string, string>()
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => store.set(k, v),
        removeItem: (k: string) => store.delete(k),
      },
    })

    expect(readStoredSplitPercent("approvals", 38)).toBe(38)

    writeStoredSplitPercent("approvals", 52.34)
    expect(store.get(`${SPLIT_STORAGE_PREFIX}approvals`)).toBe("52.3")
    expect(readStoredSplitPercent("approvals", 38)).toBe(52.3)

    resetStoredSplitPercent("approvals")
    expect(store.has(`${SPLIT_STORAGE_PREFIX}approvals`)).toBe(false)
    expect(readStoredSplitPercent("approvals", 38)).toBe(38)
  })

  it("renders accessible vertical separator with ARIA attributes and responsive panes", () => {
    const html = renderToStaticMarkup(
      <ResizableSplitPane
        storageKey="test-split"
        defaultLeftPercent={42}
        minLeftPx={280}
        minRightPx={360}
        left={<div>Left queue</div>}
        right={<div>Right detail</div>}
      />,
    )

    expect(html).toContain('data-testid="split-pane-test-split"')
    expect(html).toContain('data-testid="split-pane-handle-test-split"')
    expect(html).toContain('role="separator"')
    expect(html).toContain('aria-orientation="vertical"')
    expect(html).toContain('aria-valuenow="42"')
    expect(html).toContain("--split-left:42%")
    expect(html).toContain('data-split-pane="left"')
    expect(html).toContain('data-split-pane="right"')
    expect(html).toContain("lg:overflow-y-auto")
    expect(html).toContain("Left queue")
    expect(html).toContain("Right detail")

    const managedScrollHtml = renderToStaticMarkup(
      <ResizableSplitPane
        storageKey="managed-split"
        defaultLeftPercent={34}
        disableInnerScroll
        variant="hairline"
        left={<div>Queue</div>}
        right={<div>Detail</div>}
      />,
    )
    expect(managedScrollHtml).not.toContain("lg:overflow-y-auto")
    expect(managedScrollHtml).toContain("lg:overflow-hidden")
    expect(managedScrollHtml).toContain("w-[11px]")
  })
})
