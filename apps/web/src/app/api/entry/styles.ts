export function styles(css: string, headingClasses: string[] = []): { colors: string[]; font?: string } {
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, ""),
    vars = new Map<string, string>()
  for (const m of clean.matchAll(/:root\b[^{}]*\{([^}]*)\}/g))
    for (const d of m[1].split(";")) {
      const i = d.indexOf(":"),
        k = d.slice(0, i).trim()
      if (i > 0 && k.startsWith("--")) {
        vars.delete(k)
        vars.set(k, d.slice(i + 1).trim())
      }
    }
  const usage = new Map<string, number>()
  for (const m of clean.matchAll(/var\(\s*(--[\w-]+)\s*[,)]/g)) usage.set(m[1], (usage.get(m[1]) ?? 0) + 1)
  const hex = (v?: string) => v?.match(/^\s*(#[0-9a-f]{6})\s*(?:!important)?\s*$/i)?.[1]
  const colors = new Map<string, string>()
  for (const [k, v] of vars) {
    const c = hex(v)
    if (c && !/(border|shadow|muted)/i.test(k) && !/(^|-)lines?(-|$)/i.test(k)) colors.set(k, c)
  }
  const score = new Map<string, number>()
  for (const k of colors.keys()) {
    const b = k.endsWith("-text") ? k.slice(0, -5) : k
    if (b !== k && colors.has(b)) score.set(b, (score.get(b) ?? usage.get(b) ?? 0) + (usage.get(k) ?? 0))
  }
  const prio = (k: string) => (/(^|-)(brand|primary|accent)(-|$)/i.test(k) ? 0 : 1)
  const isText = (k: string) => (k.endsWith("-text") && colors.has(k.slice(0, -5)) ? 1 : 0)
  const ranked = [...colors]
    .map(([k, v]) => ({ k, v, n: score.get(k) ?? usage.get(k) ?? 0 }))
    .sort((a, b) => prio(a.k) - prio(b.k) || b.n - a.n || isText(a.k) - isText(b.k))
    .map((e) => e.v)
  let body = "",
    head = ""
  for (const m of clean.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const sels = m[1].split(",").map((s) => s.trim())
    if (sels.some((s) => s.toLowerCase() === "body")) body += m[2] + ";"
    if (
      sels.some((s) => {
        const p = s.split(/[\s>+~]+/).filter(Boolean),
          ok = (x: string) =>
            (/^h[1-6](?![a-z0-9_-])/i.test(x) ||
              [...x.matchAll(/\.([\w-]+)/g)].some((m) => headingClasses.includes(m[1]))) &&
            [...x.matchAll(/\.([\w-]+)/g)].every((m) => headingClasses.includes(m[1]))
        return p.length > 0 && p.every(ok)
      })
    )
      head += m[2] + ";"
  }
  const prop = (block: string, name: string) => {
    let val: string | undefined
    for (const d of block.split(";")) {
      const i = d.indexOf(":")
      if (i > 0 && d.slice(0, i).trim().toLowerCase() === name) val = d.slice(i + 1).trim()
    }
    return val
  }
  const resolve = (v?: string): string | undefined => {
    let r = v
    for (let i = 0; r && i < 5; i++) {
      const m = r.match(/var\(\s*(--[\w-]+)\s*(?:,\s*([^)]+))?\)/)
      if (!m) break
      r = vars.get(m[1]) ?? m[2]?.trim()
    }
    return r
  }
  const bgDecl = prop(body, "background") ?? prop(body, "background-color"),
    bgVar = bgDecl?.match(/var\(\s*(--[\w-]+)/)?.[1]
  const bg =
    hex(bgDecl ? (bgVar ? vars.get(bgVar) : bgDecl) : undefined) ??
    hex(vars.get("--paper")) ??
    hex(vars.get("--background"))
  const bodyInk = hex(resolve(prop(body, "color")))
  const hc = head
    .split(";")
    .map((d) => hex(resolve(prop(d, "color"))))
    .find((c) => !!c && c.toLowerCase() !== bodyInk?.toLowerCase())
  const out: string[] = [],
    must = [bg, hc].filter((x): x is string => !!x)
  const has = (a: string[], c: string) => a.some((x) => x.toLowerCase() === c.toLowerCase())

  for (const c of [bodyInk, ...ranked.slice(0, 3), bg, hc, ...ranked])
    if (c && out.length < 5 && !has(out, c)) out.push(c)
  for (const c of must)
    if (!has(out, c)) {
      if (out.length < 5) out.push(c)
      else
        for (let i = out.length - 1; i >= 0; i--)
          if (!must.some((m) => m.toLowerCase() === out[i].toLowerCase())) {
            out[i] = c
            break
          }
    }
  const family = (v: string) =>
    v.match(/["']([^"']+)["']/)?.[1] ??
    v
      .split(",")[0]
      ?.trim()
      .replace(/^["']|["']$/g, "")
  let font: string | undefined
  const bf = prop(body, "font-family") ?? prop(body, "font")
  if (bf) {
    const r = resolve(bf)
    if (r) font = family(r)
  }
  if (!font)
    for (const m of clean.matchAll(/font-family\s*:\s*([^;}]+)/gi)) {
      const r = resolve(m[1].trim())
      if (r) {
        font = family(r)
        break
      }
    }
  if (!font) font = clean.match(/font-family\s*:[^;}]*?["']([^"']+)["']/i)?.[1]
  return font ? { colors: out, font } : { colors: out }
}
