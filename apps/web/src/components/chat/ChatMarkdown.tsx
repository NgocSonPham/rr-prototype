"use client"

import { Check, Copy } from "lucide-react"
import { isValidElement, useState, type ReactNode } from "react"
import Markdown from "react-markdown"

type Part = { kind: "md"; text: string } | { kind: "table"; head: string[]; rows: string[][] }

const splitRow = (s: string) =>
  s
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((c) => c.trim())

const isSep = (s: string) => s.includes("|") && splitRow(s).every((c) => /^:?-{3,}:?$/.test(c))

export const stripReasoning = (t: string) =>
  t
    .replace(/<(think|reasoning)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, "")
    .replace(/<(think|reasoning)\b[^>]*>[\s\S]*$/gi, "")
    .replace(/<\/?(?:think|reasoning)\b[^>]*>/gi, "")

function parseParts(text: string): Part[] {
  const lines = text.split(/\r?\n/)
  const parts: Part[] = []
  let buf: string[] = []
  let fence = ""

  const flush = () => {
    if (buf.length) parts.push({ kind: "md", text: buf.join("\n") })
    buf = []
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const mark = line.match(/^\s*(`{3,}|~{3,})/)?.[1] ?? ""
    if (
      mark &&
      (!fence || (mark.charAt(0) === fence.charAt(0) && mark.length >= fence.length && line.trim() === mark))
    ) {
      fence = fence ? "" : mark
      buf.push(line)
      continue
    }
    if (
      !fence &&
      line.includes("|") &&
      i + 1 < lines.length &&
      isSep(lines[i + 1]) &&
      splitRow(line).length === splitRow(lines[i + 1]).length
    ) {
      flush()
      const head = splitRow(line)
      const rows: string[][] = []
      let j = i + 2
      while (j < lines.length && lines[j].includes("|") && lines[j].trim() && !/^\s*(```|~~~)/.test(lines[j])) {
        const cells = splitRow(lines[j++])
        rows.push(head.map((_, k) => cells[k] ?? ""))
      }
      parts.push({ kind: "table", head, rows })
      i = j - 1
      continue
    }
    buf.push(line)
  }
  flush()
  return parts
}

const textOf = (node: ReactNode): string =>
  typeof node === "string" || typeof node === "number"
    ? String(node)
    : Array.isArray(node)
      ? node.map(textOf).join("")
      : isValidElement<{ children?: ReactNode }>(node)
        ? textOf(node.props.children)
        : ""

const languageOf = (node: ReactNode): string => {
  if (isValidElement<{ className?: string }>(node) && typeof node.props.className === "string") {
    const m = /language-([a-z0-9_+-]+)/i.exec(node.props.className)
    if (m?.[1]) return m[1]
  }
  return "code"
}

export const safeHref = (href?: string) => {
  if (!href) return undefined
  try {
    const u = new URL(href)
    return /^https?:$/.test(u.protocol) && !u.username && !u.password ? u.href : undefined
  } catch {
    return undefined
  }
}

function CodeBlock({ children }: { children?: ReactNode }) {
  const [status, setStatus] = useState<"idle" | "copied" | "failed">("idle")
  const lang = languageOf(children)

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(textOf(children))
      setStatus("copied")
    } catch {
      setStatus("failed")
    }
    setTimeout(() => setStatus("idle"), 1500)
  }

  return (
    <div className="rr-chat-codeblock">
      <div className="rr-chat-codeblock-bar">
        <span className="rr-chat-codeblock-lang">{lang}</span>
        <button type="button" className="rr-chat-codeblock-copy" onClick={copy} aria-live="polite">
          {status === "copied" ? <Check size={12} aria-hidden="true" /> : <Copy size={12} aria-hidden="true" />}
          <span>{status === "copied" ? "Copied" : status === "failed" ? "Failed" : "Copy"}</span>
        </button>
      </div>
      <pre>{children}</pre>
    </div>
  )
}

const markdownComponents = {
  a: ({ href, children }: { href?: string; children?: ReactNode }) => {
    const safe = safeHref(href)
    return safe ? (
      <a href={safe} target="_blank" rel="noreferrer noopener">
        {children}
      </a>
    ) : (
      <span>{children}</span>
    )
  },
  img: () => null,
  pre: CodeBlock,
}

export function ChatMarkdown({ text, className }: { text: string; className?: string }) {
  const parts = parseParts(stripReasoning(text))
  return (
    <div className={`rr-chat-md${className ? ` ${className}` : ""}`}>
      {parts.map((part, i) =>
        part.kind === "table" ? (
          <div key={i} className="rr-chat-table-wrap">
            <table className="rr-chat-table">
              {part.head.some((c) => c.trim().length > 0) && (
                <thead>
                  <tr>
                    {part.head.map((c, j) => (
                      <th key={j}>{c}</th>
                    ))}
                  </tr>
                </thead>
              )}
              <tbody>
                {part.rows.map((row, r) => (
                  <tr key={r}>
                    {row.map((c, k) => (
                      <td key={k}>{c}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Markdown key={i} skipHtml components={markdownComponents}>
            {part.text}
          </Markdown>
        ),
      )}
    </div>
  )
}
