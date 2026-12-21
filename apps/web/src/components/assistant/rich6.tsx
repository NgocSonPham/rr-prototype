"use client"

import { ChatMarkdown } from "../chat"

export function RichText({ text }: { text: string }) {
  return <ChatMarkdown text={text} />
}
