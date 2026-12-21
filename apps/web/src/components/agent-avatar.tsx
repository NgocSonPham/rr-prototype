"use client"

import * as React from "react"
import { cn } from "@/lib/utils"
import { agentFace, type AgentLook } from "@/lib/agent-avatar"

const SIZE = {
  xs: "size-[18px] text-[10px]",
  sm: "size-6 text-[11.5px]",
  md: "size-7 text-[13px]",
  lg: "size-10 text-[16px]",
} as const

/**
 * An assistant's face: the picture from Website › Look, else its initial on
 * its chat color (lib/agent-avatar.ts decides). The one mark used for an
 * assistant everywhere. A picture that fails to load falls back to the initial.
 */
export function AgentAvatar({ id, name, avatarUrl, accent, size = "md", className }: {
  id?: string
  name: string
  size?: keyof typeof SIZE
  className?: string
} & Partial<AgentLook>) {
  const face = agentFace({ id, name, avatarUrl, accent })
  const [broken, setBroken] = React.useState<string>()
  const style = { backgroundColor: face.background, color: face.ink }
  if (face.kind === "image" && broken !== face.src) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={face.src} alt="" aria-hidden data-testid="agent-avatar" onError={() => setBroken(face.src)}
        className={cn("shrink-0 rounded-full border border-black/5 object-cover", SIZE[size], className)} style={style} />
    )
  }
  return (
    <span aria-hidden data-testid="agent-avatar" className={cn("grid shrink-0 place-items-center rounded-full font-semibold leading-none", SIZE[size], className)} style={style}>
      {face.initial}
    </span>
  )
}
