import { describe, expect, it } from "vitest"
import { escapeHtml, renderMarkdown, renderInline, safeHref } from "./markdown.js"

describe("renderMarkdown", () => {
  it("renders paragraphs, bullets, bold and a link like the design", () => {
    const html = renderMarkdown(
      "Dạ có ạ. Sách có hai bản:\n- **Bản in**, giao tận nơi\n- **Ebook**, gửi qua email\nAnh/chị xem chi tiết ở [trang đặt sách ↗](https://workoptional.ai/)",
    )
    expect(html).toContain("<p>Dạ có ạ. Sách có hai bản:</p>")
    expect(html).toContain("<li><strong>Bản in</strong>, giao tận nơi</li>")
    expect(html).toContain(
      '<a href="https://workoptional.ai/" target="_blank" rel="noopener noreferrer nofollow">trang đặt sách ↗</a>',
    )
  })

  it("escapes markup a reply might contain", () => {
    const html = renderMarkdown('<span title="index">book</span> **ok**')
    expect(html).not.toContain("<span")
    expect(html).toContain("&lt;span")
    expect(html).toContain("<strong>ok</strong>")
  })

  it.each([
    ["<strong>literal</strong>", "&lt;strong&gt;literal&lt;/strong&gt;"],
    ["<!-- literal -->", "&lt;!-- literal --&gt;"],
    ["**<span>literal</span>**", "<strong>&lt;span&gt;literal&lt;/span&gt;</strong>"],
    ["`<a title=\"quoted\">literal</a>`", "<code>&lt;a title=&quot;quoted&quot;&gt;literal&lt;/a&gt;</code>"],
    ["[<b>label</b>](https://workoptional.ai/)", 'rel="noopener noreferrer nofollow">&lt;b&gt;label&lt;/b&gt;</a>'],
  ])("converts untrusted markup to text in %s", (input, escaped) => {
    expect(renderMarkdown(input)).toContain(escaped)
  })

  it("keeps a reply's line breaks inside one paragraph", () => {
    expect(renderMarkdown("one\ntwo")).toBe("<p>one<br>two</p>")
  })

  it("shows the label as text for a link outside the protocol allowlist", () => {
    expect(renderMarkdown("[Catalog](ftp://example.test/catalog)")).toBe("<p>Catalog</p>")
  })
})

describe("renderInline", () => {
  it("renders inline code and italics", () => {
    expect(renderInline("`pnpm build` and *soon*")).toBe("<code>pnpm build</code> and <em>soon</em>")
  })
})

describe("bare web addresses", () => {
  const a = (href: string) => `<a href="${href}" target="_blank" rel="noopener noreferrer nofollow">${href}</a>`
  it("links an address without taking the sentence's closing punctuation", () => {
    expect(renderInline("Reserve at https://www.workoptional.ai/book.")).toBe(`Reserve at ${a("https://www.workoptional.ai/book")}.`)
    expect(renderInline("(see https://x.ai/a?b=1), then")).toBe(`(see ${a("https://x.ai/a?b=1")}), then`)
    expect(renderInline("Privacy Policy: https://www.workoptional.ai/privacy")).toBe(`Privacy Policy: ${a("https://www.workoptional.ai/privacy")}`)
  })
  it("keeps [text](url) links and bold text as they were", () => {
    expect(renderInline("[Privacy Policy](https://www.workoptional.ai/privacy)"))
      .toBe('<a href="https://www.workoptional.ai/privacy" target="_blank" rel="noopener noreferrer nofollow">Privacy Policy</a>')
    expect(renderInline("**https://x.ai**")).toBe("<strong>https://x.ai</strong>")
  })
  it("links an email address to mailto", () => {
    expect(renderInline("Write to iki@workoptional.ai.")).toBe('Write to <a href="mailto:iki@workoptional.ai" target="_blank" rel="noopener noreferrer nofollow">iki@workoptional.ai</a>.')
    expect(renderInline("[mail us](mailto:iki@workoptional.ai)")).toBe('<a href="mailto:iki@workoptional.ai" target="_blank" rel="noopener noreferrer nofollow">mail us</a>')
  })
  it("never links other schemes or markup", () => {
    expect(renderInline("javascript:alert(1) ftp://x.ai")).toBe("javascript:alert(1) ftp://x.ai")
    expect(renderInline('https://x.ai/"><b>')).toBe(`${a("https://x.ai/")}&quot;&gt;&lt;b&gt;`)
  })
})

describe("safeHref", () => {
  it("allows http, https and mailto only", () => {
    expect(safeHref("https://workoptional.ai/book")).toBe("https://workoptional.ai/book")
    expect(safeHref("mailto:hello@workoptional.ai")).toBe("mailto:hello@workoptional.ai")
    expect(safeHref("ftp://example.test/catalog")).toBeNull()
    expect(safeHref("tel:+15550100")).toBeNull()
    expect(safeHref("https://user:pass@example.com/")).toBeNull()
    expect(safeHref("not a url")).toBeNull()
  })
})

describe("escapeHtml", () => {
  it("escapes every character that can open markup", () => {
    expect(escapeHtml(`<a href="x">&'</a>`)).toBe("&lt;a href=&quot;x&quot;&gt;&amp;&#39;&lt;/a&gt;")
  })
})

it("links simple local paths for any agent without accepting protocol-relative URLs", () => {
  expect(renderMarkdown("[Help](/support/team)")).toContain('href="/support/team"')
  expect(renderMarkdown("Policy (/privacy).")).toContain('href="/privacy"')
  expect(renderMarkdown("Visit /catalog.")).toContain('href="/catalog"')
  expect(renderMarkdown("[Help](//example.test) /bad?query [Bad](/\\evil)")).not.toContain("<a ")
})
