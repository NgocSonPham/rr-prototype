import * as React from "react"

/**
 * The small Markdown the crew writes on the blackboard (#135): headings,
 * bullets, paragraphs, **bold**, *italic* and links. Plain text only: no HTML
 * from the document is ever rendered.
 */
export function DocMarkdown({ text, dividers = false }: { text: string; dividers?: boolean }) {
  return <div className="flex flex-col gap-1.5 text-[13.5px] leading-relaxed">{blocks(text, dividers)}</div>
}

function blocks(text: string, dividers = false): React.ReactNode[] {
  const out: React.ReactNode[] = []
  let bullets: string[] = []
  const flush = () => {
    if (bullets.length === 0) return
    const items = bullets
    out.push(
      <ul key={`ul-${out.length}`} className="list-disc pl-5 text-foreground/90">
        {items.map((item, i) => <li key={i}>{inline(item)}</li>)}
      </ul>,
    )
    bullets = []
  }
  for (const raw of text.replace(/\r\n?/g, "\n").split("\n")) {
    const line = raw.trimEnd()
    const bullet = /^\s*(?:[-*+]|\d+[.)])\s+(.*)$/.exec(line)
    if (bullet) {
      bullets.push(bullet[1])
      continue
    }
    flush()
    if (dividers && /^\s*-{3,}\s*$/.test(line)) {
      out.push(<hr key={`hr-${out.length}`} className="my-1.5 border-border" />)
      continue
    }
    if (line.trim() === "" || /^\s*(?:-{3,}|\|?[\s:-]+\|[\s|:-]*)$/.test(line)) continue
    const heading = /^(#{1,6})\s+(.*)$/.exec(line)
    if (heading) {
      const level = heading[1].length
      const cls = level === 1 ? "mt-2 text-lg font-semibold" : level === 2 ? "mt-3 text-[15px] font-semibold" : "mt-2 text-[13.5px] font-semibold"
      out.push(<div key={`h-${out.length}`} className={cls} role="heading" aria-level={Math.min(level + 1, 6)}>{inline(heading[2])}</div>)
      continue
    }
    if (line.trim().startsWith("|")) {
      // A table row: shown as one line, cells split by " · ".
      const cells = line.split("|").map((c) => c.trim()).filter(Boolean)
      out.push(<p key={`t-${out.length}`} className="text-foreground/90">{inline(cells.join(" · "))}</p>)
      continue
    }
    out.push(<p key={`p-${out.length}`} className="text-foreground/90">{inline(line)}</p>)
  }
  flush()
  return out
}

/** **bold**, *italic*, [label](url) and bare URLs. */
export function inline(text: string): React.ReactNode[] {
  const parts: React.ReactNode[] = []
  const pattern = /`([^`]+)`|\*\*([^*]+)\*\*|\*([^*\s][^*]*)\*|\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)|(https?:\/\/[^\s)]+)/g
  let last = 0
  let match: RegExpExecArray | null
  while ((match = pattern.exec(text))) {
    if (match.index > last) parts.push(text.slice(last, match.index))
    const key = parts.length
    if (match[1] !== undefined) parts.push(<code key={key} className="rounded bg-muted px-1 font-mono text-[12px]">{match[1]}</code>)
    else if (match[2] !== undefined) parts.push(<strong key={key}>{match[2]}</strong>)
    else if (match[3] !== undefined) parts.push(<em key={key}>{match[3]}</em>)
    else {
      const href = match[5] ?? match[6]
      parts.push(<a key={key} href={href} target="_blank" rel="noreferrer" className="break-all text-primary hover:underline">{match[4] ?? href}</a>)
    }
    last = match.index + match[0].length
  }
  if (last < text.length) parts.push(text.slice(last))
  return parts
}
