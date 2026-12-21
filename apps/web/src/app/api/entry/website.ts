import { download } from "./download"
import { inspectHtml } from "./inspect"
import { styles } from "./styles"
export type SourceAsset = { kind: "logos" | "images"; url: string; data: string }

const MAX_PER_KIND = 3

export async function website(source: string, caller?: AbortSignal) {
  caller?.throwIfAborted()
  const timeout = AbortSignal.timeout(12000)
  const signal = caller ? AbortSignal.any([timeout, caller]) : timeout
  const page = await download(source, ["text/html"], signal)
  caller?.throwIfAborted()
  const origin = page.url.origin
  const { headingClasses, text, stylesheet, css, candidates } = inspectHtml(page.bytes.toString("utf8"))
  if (!text.trim()) throw new Error("Website has no readable text")
  const external = stylesheet
    ? Promise.resolve()
        .then(function () {
          return download(new URL(stylesheet, page.url).href, ["text/css"], signal, origin)
        })
        .then((r) => r.bytes.toString("utf8"))
        .catch(() => "")
    : Promise.resolve("")
  const selected: { kind: "logos" | "images"; src: string }[] = []
  const counts = { logos: 0, images: 0 }
  for (const c of candidates) {
    if (counts[c.kind] >= MAX_PER_KIND) continue
    counts[c.kind]++
    selected.push(c)
  }
  const downloads = selected.map(async (c) => {
    try {
      const res = await download(
        new URL(c.src, page.url).href,
        ["image/png", "image/jpeg", "image/webp"],
        signal,
        origin,
      )
      return {
        kind: c.kind,
        url: res.url.href,
        data: `data:${res.mime};base64,${res.bytes.toString("base64")}`,
      }
    } catch {
      return undefined
    }
  })
  const assets: SourceAsset[] = []
  for (const r of await Promise.all(downloads)) if (r) assets.push(r)
  const externalCss = await external
  caller?.throwIfAborted()
  return {
    text,
    ...styles(externalCss + css, headingClasses),
    assets,
    assetFailures: selected.length - assets.length,
  }
}
