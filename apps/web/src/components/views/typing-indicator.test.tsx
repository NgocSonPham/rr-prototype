import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import { TypingFailed, TypingIndicator } from "./typing-indicator"

const T0 = 1_000_000

describe("TypingIndicator", () => {
  it("shows three animated dots and the current step, no timer under 10 s", () => {
    const html = renderToStaticMarkup(<TypingIndicator avatar={null} label="Chief of Staff" step="Reading sandbox.digiex.ai…" startedAt={T0} lastProgressAt={T0} now={T0 + 4_000} />)
    expect(html).toContain("Chief of Staff is typing")
    expect(html.match(/rr-bounce/g)).toHaveLength(3)
    expect(html).toContain("Reading sandbox.digiex.ai…")
    expect(html).not.toContain("typing-timer")
  })

  it("keeps the dots static for reduced motion", () => {
    const html = renderToStaticMarkup(<TypingIndicator avatar={null} label="Chief of Staff" step={null} startedAt={T0} lastProgressAt={null} now={T0} />)
    expect(html.match(/motion-reduce:animate-none/g)).toHaveLength(3)
  })

  it("shows the elapsed timer after 10 s", () => {
    const html = renderToStaticMarkup(<TypingIndicator avatar={null} label="Chief of Staff" step="Drafting the brief…" startedAt={T0} lastProgressAt={T0 + 40_000} now={T0 + 42_000} />)
    expect(html).toContain("· 42 s")
    expect(html).toContain("Drafting the brief…")
  })

  it("says it is still working after 180 s without progress", () => {
    const html = renderToStaticMarkup(<TypingIndicator avatar={null} label="Chief of Staff" step="Building the plan…" startedAt={T0} lastProgressAt={T0 + 5_000} now={T0 + 190_000} />)
    expect(html).toContain("Still working — the model is slow right now")
    expect(html).not.toContain("Building the plan…")
    expect(html).toContain("3 min 10 s")
  })
})

describe("TypingFailed", () => {
  it("shows the error and a Retry button", () => {
    const html = renderToStaticMarkup(<TypingFailed avatar={null} label="Chief of Staff" error="model timed out" onRetry={() => {}} />)
    expect(html).toContain("model timed out")
    expect(html).toContain("Retry")
  })
})
