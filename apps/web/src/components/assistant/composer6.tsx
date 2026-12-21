"use client"

import type { ReactNode } from "react"
import { ChatComposer, ChatReplyBanner, type ChatDraft } from "../chat"
import type { Agent } from "./conversation"

export type Draft = ChatDraft

type Props = {
  draft: Draft
  setDraft: (d: Draft) => void
  agents: Agent[]
  send: () => void
  stop: () => void
  busy: boolean
  uploading?: boolean
  reply?: string
  inspect: () => void
  usage: string
  ratio: number
  name: string
  model: string
  attachments?: ReactNode
  attachmentsTray?: ReactNode
  alerts?: ReactNode
  onFilesDrop?: (files: File[]) => void
  onFilesPaste?: (files: File[]) => void
  contextOpen?: boolean
}

export function Composer({
  draft,
  setDraft,
  agents,
  send,
  stop,
  busy,
  uploading = false,
  reply,
  name,
  attachments,
  attachmentsTray,
  alerts,
  onFilesDrop,
  onFilesPaste,
}: Props) {
  const quote = reply ?? draft.reply
  const canSubmit = draft.text.trim().length > 0 && !busy && !uploading

  return (
    <ChatComposer
      value={draft.text}
      mentions={draft.mentions}
      agents={agents}
      placeholder={agents.length > 0 ? `Message ${name} or type @ to mention…` : `Message ${name}…`}
      busy={busy}
      actionMode={busy ? "stop" : "send"}
      canSubmit={canSubmit}
      onChange={(nextText, nextMentions) =>
        setDraft({
          ...draft,
          text: nextText,
          mentions: nextMentions,
          id: undefined,
        })
      }
      onSubmit={send}
      onStop={stop}
      replyBanner={
        quote ? (
          <ChatReplyBanner
            text={quote}
            onClear={() => setDraft({ ...draft, reply: undefined, id: undefined })}
          />
        ) : undefined
      }
      attachmentsTray={attachmentsTray}
      alerts={alerts}
      leftTools={attachments}
      onFilesDrop={onFilesDrop}
      onFilesPaste={onFilesPaste}
    />
  )
}
