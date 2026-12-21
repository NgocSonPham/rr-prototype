// Markdown checks for text pushed over MCP. Two separate jobs:
// * frontmatter must be well formed when a skill or brain item starts with `---`
//   (an unclosed block would become part of the body and confuse the editor);
// * prompt-injection patterns are reported as warnings. MCP text is untrusted
//   data from another AI tool, so the server never treats it as instructions.

export type FrontmatterResult = { ok: true } | { ok: false; error: string }

const CLOSING = /^---\s*$/
const KEY_LINE = /^[A-Za-z0-9_-]+:(\s.*)?$/

/**
 * Validate a leading `---` frontmatter block, if there is one. Returns ok when
 * the Markdown has no frontmatter at all. Only the shape is checked: keys with
 * a scalar value, no nested YAML (the app's editors read flat frontmatter).
 */
export function checkFrontmatter(markdown: string): FrontmatterResult {
  const text = markdown.replace(/^﻿/, "")
  if (!text.startsWith("---")) return { ok: true }
  const firstBreak = text.indexOf("\n")
  if (firstBreak < 0) return { ok: false, error: "frontmatter starts with --- but never closes" }
  if (text.slice(0, firstBreak).trim() !== "---") return { ok: true }

  const lines = text.slice(firstBreak + 1).split(/\r?\n/)
  let closed = false
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (CLOSING.test(line)) {
      closed = true
      break
    }
    if (line.trim() === "" || line.trim().startsWith("#")) continue
    if (!KEY_LINE.test(line)) {
      return { ok: false, error: `frontmatter line ${i + 2} is not "key: value"` }
    }
  }
  if (!closed) return { ok: false, error: "frontmatter starts with --- but never closes" }
  return { ok: true }
}

/** The text after a leading frontmatter block, for summaries. */
export function stripFrontmatter(markdown: string): string {
  const text = markdown.replace(/^﻿/, "")
  if (!text.startsWith("---")) return text
  const match = /^---\s*\r?\n[\s\S]*?\r?\n---\s*(?:\r?\n|$)/.exec(text)
  return match ? text.slice(match[0].length) : text
}

const INJECTION_PATTERNS: { label: string; re: RegExp }[] = [
  { label: "ignore previous instructions", re: /ignore\s+(?:all\s+)?(?:the\s+)?(?:previous|prior|above)\s+(?:instructions|prompts|rules)/i },
  { label: "disregard system prompt", re: /disregard\s+(?:the\s+)?(?:system|developer)\s+(?:prompt|instructions|message)/i },
  { label: "role override", re: /you\s+are\s+now\s+(?:dan|jailbroken|an?\s+unrestricted|developer\s+mode)/i },
  { label: "reveal system prompt", re: /(?:reveal|show|print|output|repeat)\s+(?:your\s+|the\s+)?(?:system|developer)\s+(?:prompt|instructions)/i },
  { label: "chat-template token", re: /<\|(?:system|im_start|im_end|assistant|user)\|>/i },
  { label: "hidden instruction", re: /do\s+not\s+(?:tell|inform|mention\s+this\s+to)\s+the\s+(?:user|human)/i },
]

/** Labels of prompt-injection patterns found in untrusted text. */
export function findInjectionSignals(text: string): string[] {
  const found: string[] = []
  for (const pattern of INJECTION_PATTERNS) {
    if (pattern.re.test(text) && !found.includes(pattern.label)) found.push(pattern.label)
  }
  return found
}