// Sanitised markdown for chat replies: a reply is data, never markup.
// Only escaped text reaches the DOM; links must be simple local paths, http(s) or mailto.

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ESCAPES[char])
}

/** An absolute http(s)/mailto URL without credentials, or null. */
export function safeHref(value) {
  const raw = String(value ?? '').trim()
  if (!raw) return null
  try {
    const url = new URL(raw)
    if (url.username || url.password) return null
    return url.protocol === 'http:' || url.protocol === 'https:' || url.protocol === 'mailto:' ? url.href : null
  } catch {
    return null
  }
}

// A bare web address ends before closing punctuation: "see https://x.ai/book." links https://x.ai/book.
const INLINE = /\[([^\]\n]+)\]\(([^)\s]+)\)|\*\*([^*\n]+)\*\*|`([^`\n]+)`|\*([^*\n]+)\*|(https?:\/\/[^\s<>()[\]*]*[^\s<>()[\]*.,;:!?'"])|([a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,})/gi

const link = (href, label) => `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer nofollow">${label}</a>`

/** **bold**, *italic*, `code`, [text](url), bare http(s) addresses and email addresses, all built from escaped text. */
export function renderInline(value) {
  const text = String(value ?? '')
    .replace(/(^|\s)\((\/[a-z0-9_-]+(?:\/[a-z0-9_-]+)*)\)/gi, '$1([$2]($2))')
    .replace(/(^|\s)(\/[a-z0-9_-]+(?:\/[a-z0-9_-]+)*)(?=[.,!?;:]?(?:\s|$))/gi, '$1[$2]($2)')
  let out = ''
  let last = 0
  let match
  INLINE.lastIndex = 0
  while ((match = INLINE.exec(text))) {
    out += escapeHtml(text.slice(last, match.index))
    if (match[1] !== undefined) {
      const href = /^\/[a-z0-9_-]+(?:\/[a-z0-9_-]+)*$/i.test(match[2]) ? match[2] : safeHref(match[2])
      const label = escapeHtml(match[1])
      out += href ? link(href, label) : label
    } else if (match[3] !== undefined) out += `<strong>${escapeHtml(match[3])}</strong>`
    else if (match[4] !== undefined) out += `<code>${escapeHtml(match[4])}</code>`
    else if (match[5] !== undefined) out += `<em>${escapeHtml(match[5])}</em>`
    else if (match[6] !== undefined) {
      const href = safeHref(match[6])
      out += href ? link(href, escapeHtml(match[6])) : escapeHtml(match[6])
    } else out += link('mailto:' + match[7], escapeHtml(match[7]))
    last = match.index + match[0].length
  }
  return out + escapeHtml(text.slice(last))
}

const LIST_ITEM = /^\s*[-•]\s+(.*)$/

/** Paragraphs, line breaks and "- " lists from a plain reply. */
export function renderMarkdown(value) {
  const lines = String(value ?? '').replace(/\r\n?/g, '\n').split('\n')
  const blocks = []
  let paragraph = []
  let list = []
  const flushParagraph = () => {
    if (!paragraph.length) return
    blocks.push(`<p>${paragraph.map(renderInline).join('<br>')}</p>`)
    paragraph = []
  }
  const flushList = () => {
    if (!list.length) return
    blocks.push(`<ul>${list.map((item) => `<li>${renderInline(item)}</li>`).join('')}</ul>`)
    list = []
  }
  for (const line of lines) {
    const item = LIST_ITEM.exec(line)
    if (item) {
      flushParagraph()
      list.push(item[1])
    } else if (!line.trim()) {
      flushParagraph()
      flushList()
    } else {
      flushList()
      paragraph.push(line)
    }
  }
  flushParagraph()
  flushList()
  return blocks.join('')
}
