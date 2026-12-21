import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vitest"

vi.mock("@/lib/utils", () => import("../../lib/utils"))
vi.mock("@/components/ui/select-menu", () => ({
  SelectMenu: ({ label, options, value }: { label: string; options: Array<{ value: string; label: string }>; value: string }) => (
    <div data-select-menu={label} data-value={value}>
      {options.map((o) => (
        <span key={o.value} data-option={o.value}>
          {o.label}
        </span>
      ))}
    </div>
  ),
}))

import { Artifacts } from "../assistant/artifacts6"
import {
  ANNOTATION_COLORS,
  clampNormalized,
  classifyAttachmentStrategy,
  clearAnnotations,
  computeExportDimensions,
  makeAnnotatedFilename,
  pushAnnotation,
  toNormalizedPoint,
  undoAnnotation,
  type ImageAnnotation,
} from "./index"

describe("ChatImageViewer pure helpers", () => {
  it("clamps normalized coordinates cleanly to [0..1]", () => {
    expect(clampNormalized(-0.25)).toBe(0)
    expect(clampNormalized(0.5)).toBe(0.5)
    expect(clampNormalized(1.4)).toBe(1)
    expect(clampNormalized(Number.NaN)).toBe(0)

    expect(toNormalizedPoint(150, 250, { left: 100, top: 200, width: 200, height: 100 })).toEqual({
      x: 0.25,
      y: 0.5,
    })
    expect(toNormalizedPoint(50, 400, { left: 100, top: 200, width: 200, height: 100 })).toEqual({
      x: 0,
      y: 1,
    })
    expect(toNormalizedPoint(10, 10, { left: 0, top: 0, width: 0, height: 0 })).toEqual({ x: 0, y: 0 })
  })

  it("generates clean -annotated.png filenames without duplicating suffixes", () => {
    expect(makeAnnotatedFilename("photo.jpg")).toBe("photo-annotated.png")
    expect(makeAnnotatedFilename("launch.banner.webp")).toBe("launch.banner-annotated.png")
    expect(makeAnnotatedFilename("banner")).toBe("banner-annotated.png")
    expect(makeAnnotatedFilename("hero-annotated.png")).toBe("hero-annotated.png")
    expect(makeAnnotatedFilename("   ")).toBe("image-annotated.png")
  })

  it("manages annotation stack immutably for push, undo, and clear", () => {
    const brush: ImageAnnotation = {
      kind: "brush",
      color: ANNOTATION_COLORS[0].hex,
      width: 3.5,
      points: [
        { x: 0.1, y: 0.2 },
        { x: 0.3, y: 0.4 },
      ],
    }
    const box: ImageAnnotation = {
      kind: "box",
      color: ANNOTATION_COLORS[2].hex,
      width: 3,
      start: { x: 0.2, y: 0.2 },
      end: { x: 0.6, y: 0.7 },
    }
    const s1 = pushAnnotation([], brush)
    const s2 = pushAnnotation(s1, box)
    expect(s1).toHaveLength(1)
    expect(s2).toHaveLength(2)
    expect(undoAnnotation(s2)).toEqual([brush])
    expect(undoAnnotation([])).toEqual([])
    expect(clearAnnotations()).toEqual([])
  })

  it("classifies attachment strategy: empty -> original, single pin -> pin, brush/box/multi-pin -> composite", () => {
    expect(classifyAttachmentStrategy([])).toEqual({ kind: "original" })
    expect(
      classifyAttachmentStrategy([{ kind: "pin", color: "#d51027", point: { x: 0.42, y: 0.68 } }]),
    ).toEqual({ kind: "pin", point: { x: 0.42, y: 0.68 } })

    expect(
      classifyAttachmentStrategy([
        { kind: "pin", color: "#d51027", point: { x: 0.2, y: 0.2 } },
        { kind: "pin", color: "#d51027", point: { x: 0.7, y: 0.8 } },
      ]),
    ).toEqual({ kind: "composite" })

    expect(
      classifyAttachmentStrategy([
        { kind: "brush", color: "#d51027", width: 3.5, points: [{ x: 0.1, y: 0.1 }] },
      ]),
    ).toEqual({ kind: "composite" })
  })

  it("preserves aspect ratio while capping exported image dimensions at 2048px", () => {
    expect(computeExportDimensions(1200, 800)).toEqual({ width: 1200, height: 800 })
    expect(computeExportDimensions(4096, 2048)).toEqual({ width: 2048, height: 1024 })
    expect(computeExportDimensions(1500, 3000)).toEqual({ width: 1024, height: 2048 })
  })
})

describe("Artifacts decluttered header & version selector", () => {
  const dummyApi = {
    link: vi.fn(),
    upload: vi.fn(),
    save: vi.fn(),
    remove: vi.fn(),
    list: vi.fn(),
  } as never

  it("shows ONLY directory lists when no revision is selected (list view)", () => {
    const file = {
      file: "f1",
      revision: "r1",
      name: "hero-shot.png",
      mime: "image/png",
      size: 342016,
      version: 1,
      source: "input" as const,
      created: "2026-12-17T08:00:00Z",
      parent: null,
      sha256: "sha1",
      message: null,
    }
    const html = renderToStaticMarkup(
      <Artifacts
        api={dummyApi}
        files={{ outputs: [], inputs: [file], versions: [file], bindings: [] }}
        selected=""
        onSelectRevision={() => {}}
        select={() => {}}
        refresh={() => {}}
      />,
    )

    expect(html).toContain('data-view="list"')
    expect(html).toContain('aria-label="Uploads"')
    expect(html).toContain("hero-shot.png")
    expect(html).not.toContain('aria-label="File preview"')
    expect(html).not.toContain("All files")
  })

  it("hides directory lists and version dropdown in focused viewer for single-version upload", () => {
    const file = {
      file: "f1",
      revision: "r1",
      name: "hero-shot.png",
      mime: "image/png",
      size: 342016,
      version: 1,
      source: "input" as const,
      created: "2026-12-17T08:00:00Z",
      parent: null,
      sha256: "sha1",
      message: null,
    }
    const html = renderToStaticMarkup(
      <Artifacts
        api={dummyApi}
        files={{ outputs: [], inputs: [file], versions: [file], bindings: [] }}
        selected="r1"
        onSelectRevision={() => {}}
        select={() => {}}
        refresh={() => {}}
      />,
    )

    expect(html).toContain('data-view="focused"')
    expect(html).toContain("All files")
    expect(html).not.toContain('aria-label="Uploads"')
    expect(html).not.toContain('aria-label="Artifacts"')
    expect(html).toContain("hero-shot.png")
    expect(html).toContain("Uploaded")
    expect(html).not.toContain("· input")
    expect(html).not.toContain("data-select-menu")
    expect(html).not.toContain("Click anywhere on the image to pin")
    expect(html).toContain('aria-label="Attach to chat"')
    expect(html).toContain('aria-label="Remove file"')
  })

  it("renders concise v1/v2 version switcher without repeating filename when multiple versions exist", () => {
    const v1 = {
      file: "f2",
      revision: "r1",
      name: "launch-copy.md",
      mime: "text/markdown",
      size: 2048,
      version: 1,
      source: "output" as const,
      created: "2026-12-17T08:00:00Z",
      parent: null,
      sha256: "sha2",
      message: "m1",
    }
    const v2 = {
      ...v1,
      revision: "r2",
      version: 2,
      size: 2560,
    }
    const html = renderToStaticMarkup(
      <Artifacts
        api={dummyApi}
        files={{ outputs: [v2], inputs: [], versions: [v2, v1], bindings: [] }}
        selected="r2"
        onSelectRevision={() => {}}
        select={() => {}}
        refresh={() => {}}
      />,
    )

    expect(html).toContain('data-view="focused"')
    expect(html).toContain('data-select-menu="Version"')
    expect(html).toContain(">v2</span>")
    expect(html).toContain(">v1</span>")
    expect(html).not.toContain("v2 · launch-copy.md")
    expect(html).toContain("Artifact")
    expect(html).not.toContain("· output")
  })
})
