"use client"

import { AgentArt } from "../agent-art"
import { findFixedAgent } from "../shell/agent-team"

export type ChatSystemJoinProps = {
  agents: ReadonlyArray<{ id: string; name: string }>
  text?: string
  className?: string
}

export function ChatSystemJoin({ agents, text, className }: ChatSystemJoinProps) {
  if (agents.length === 0 && !text) return null
  const names = agents.map((a) => a.name).join(", ")
  const resolvedText = text ?? `+ ${names} joined this thread`

  return (
    <div className={`rr-chat-system-join${className ? ` ${className}` : ""}`} role="status">
      {agents.length > 0 && (
        <span className="rr-chat-system-join-avatars" aria-hidden="true">
          {agents.slice(0, 5).map((agent) => {
            const fixed = findFixedAgent(agent.id)
            return (
              <span key={agent.id} className="rr-chat-system-join-avatar">
                {fixed ? (
                  <AgentArt id={fixed.id} size={20} />
                ) : (
                  <span className="rr-chat-system-join-initial">{agent.name.slice(0, 1).toUpperCase()}</span>
                )}
              </span>
            )
          })}
        </span>
      )}
      <span className="rr-chat-system-join-text">{resolvedText}</span>
    </div>
  )
}
