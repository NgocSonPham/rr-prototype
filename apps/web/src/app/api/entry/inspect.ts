import { htmlToMarkdown } from "../../../lib/website-agent/knowledge/extract"

type Kind = "logos" | "images"
type Candidate = { kind: Kind; src: string }

const attr = (tag: string, name: string): string => {
  const m = tag.match(new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"))
  return (m?.[1] ?? m?.[2] ?? m?.[3] ?? "").trim()
}

export function inspectHtml(html: string): {
  headingClasses: string[]
  text: string
  stylesheet: string
  css: string
  candidates: Candidate[]
} {
  const base = html.replace(/<!--[\s\S]*?-->/g, " ").replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
  const css = [...base.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)]
    .map((m) => m[1] ?? "")
    .join("\n")
    .trim()
  const clean = base
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, " ")
  const tags = (name: string) =>
    [...clean.matchAll(new RegExp(`<${name}\\b(?:"[^"]*"|'[^']*'|[^'">])*>`, "gi"))].map((m) => m[0])
  const metas = tags("meta")
  const meta = (key: string) =>
    metas.find((t) => ["property", "name", "itemprop"].some((a) => attr(t, a).toLowerCase() === key))
  const contentOf = (key: string) => {
    const t = meta(key)
    return t ? attr(t, "content") : ""
  }
  const site = htmlToMarkdown(contentOf("og:site_name"))
  const description = htmlToMarkdown(contentOf("description") || contentOf("og:description"))
  const lang = attr(tags("html")[0] ?? "", "lang")
  const body =
    clean.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i)?.[1] ??
    clean.replace(/<head\b[^>]*>[\s\S]*?<\/head>/gi, "")
  const content = body
  const email = content.match(/mailto:([^"'\s>?]+)/i)?.[1] ?? ""
  const headingClasses: string[] = [
    ...new Set(
      (clean.match(/<h1\b[^>]*>[\s\S]*?<\/h1>/i)?.[0]?.match(/<[^>]+>/g) ?? [])
        .flatMap((t) => attr(t, "class").split(/\s+/))
        .filter(Boolean),
    ),
  ].slice(0, 16)
  const heading = (content.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1] ?? "")
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
  const bodyText = (htmlToMarkdown(content) || "").replace(/\s+/g, " ").trim()
  const text =
    !description && !bodyText
      ? ""
      : [
          site ? `og:site_name: ${site}` : null,
          lang ? `language: ${lang}` : null,
          description ? `description: ${description}` : null,
          email ? `contact: ${email}` : null,
          heading,
          bodyText,
        ]
          .filter(Boolean)
          .join("\n")
          .trim()
          .slice(0, 9000)
  const sheet = tags("link").find((t) => attr(t, "rel").toLowerCase().split(/\s+/).includes("stylesheet"))
  const stylesheet = sheet ? attr(sheet, "href") : ""
  const seen = new Set<string>()
  const candidates: Candidate[] = []
  const bad = /badge|social|avatar|favicon/i
  const items = tags("img")
    .map((tag) => {
      const src = attr(tag, "src"),
        cls = attr(tag, "class"),
        alt = attr(tag, "alt")
      const path = src.replace(/^[a-z]+:\/\/[^/]+/i, "").split(/[?#]/)[0]
      const file = path.split("/").pop() ?? ""
      const wAttr = attr(tag, "width")
      const w = wAttr.includes("%") ? NaN : Number.parseFloat(wAttr)
      const logo = /logo|brand__icon/i.test(cls) || /logo/i.test(alt) || /logo/i.test(file)
      return {
        src,
        logo,
        large: (Number.isFinite(w) && w >= 600) || /hero|banner|cover/i.test(file),
        small: Number.isFinite(w) && w < 200,
        bad: bad.test(`${cls} ${alt} ${path}`),
      }
    })
    .filter((x) => x.src && !x.bad)
  let logos = 0,
    images = 0
  for (const x of items)
    if (x.logo && logos < 3 && !seen.has(x.src)) {
      seen.add(x.src)
      candidates.push({ kind: "logos", src: x.src })
      logos++
    }
  for (const x of items)
    if (!x.logo && x.large && !x.small && images < 3 && !seen.has(x.src)) {
      seen.add(x.src)
      candidates.push({ kind: "images", src: x.src })
      images++
    }
  const og = contentOf("og:image")
  if (og && !seen.has(og)) {
    seen.add(og)
    candidates.push({ kind: "images", src: og })
  }
  return { headingClasses, text, stylesheet, css, candidates }
}
