"use client"

// Knowledge bodies come from people, imported files and the model, so they
// render as plain markdown only: no raw HTML (react-markdown escapes it without
// rehype-raw), no images, and links only when they are http(s) or mailto.

import Markdown, { type Components } from "react-markdown"
import { cn } from "@/lib/utils"
import { safeHref } from "./logic"

/** Shared document typography: the read view and the editor look the same. */
export const DOC_PROSE = cn(
  "text-[15px] leading-[1.65] text-foreground break-words",
  "[&_p]:my-2 [&_h1]:mt-5 [&_h1]:mb-2 [&_h1]:text-[20px] [&_h1]:font-semibold [&_h1]:leading-7",
  "[&_h2]:mt-5 [&_h2]:mb-1.5 [&_h2]:text-[17px] [&_h2]:font-semibold [&_h2]:leading-6",
  "[&_h3]:mt-4 [&_h3]:mb-1 [&_h3]:text-[15px] [&_h3]:font-semibold",
  "[&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-6 [&_li]:my-0.5 [&_li>p]:my-0",
  "[&_a]:text-primary [&_a]:underline [&_a]:underline-offset-2",
  "[&_blockquote]:my-2 [&_blockquote]:border-l-2 [&_blockquote]:pl-3 [&_blockquote]:text-muted-foreground",
  "[&_code]:rounded [&_code]:bg-muted [&_code]:px-1 [&_code]:text-[13px] [&_pre]:my-2 [&_pre]:overflow-x-auto [&_pre]:rounded-lg [&_pre]:bg-muted [&_pre]:p-3",
  "[&_hr]:my-4 [&_hr]:border-border [&>*:first-child]:mt-0 [&>*:last-child]:mb-0",
)

const components: Components = {
  a: ({ href, children }) => {
    const safe = safeHref(href)
    return safe
      ? <a href={safe} target="_blank" rel="noopener noreferrer nofollow">{children}</a>
      : <span>{children}</span>
  },
  img: ({ alt }) => alt ? <span>{alt}</span> : null,
}

export function MarkdownView({ markdown, className }: { markdown: string; className?: string }) {
  return (
    <div className={cn(DOC_PROSE, className)}>
      <Markdown components={components} skipHtml urlTransform={(url) => safeHref(url) ?? ""}>{markdown}</Markdown>
    </div>
  )
}
