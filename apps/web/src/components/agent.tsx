import { cn } from "@/lib/utils"
import { AgentId, agent } from "@/lib/mock"
import { AgentArt } from "./agent-art"

export function AgentAvatar({ id, state = "idle", size = 28, className }: { id: AgentId | "you"; state?: "idle" | "working" | "waiting"; size?: number; className?: string }) {
  if (id === "you")
    return (
      <span className={cn("grid shrink-0 place-items-center rounded-full bg-foreground font-semibold text-white", className)} style={{ width: size, height: size, fontSize: size * 0.36 }}>
        SP
      </span>
    )
  const a = agent(id)
  return (
    <span className={cn("relative inline-block shrink-0 rounded-full", className)} style={{ width: size, height: size }} title={a.name} role="img" aria-label={a.name}>
      <AgentArt id={id} size={size} />
      {state !== "idle" && (
        <span
          className={cn("absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full border-2 border-card", state === "working" && "rr-pulse")}
          style={{ background: state === "working" ? "var(--success)" : "var(--warning)", color: state === "working" ? "var(--success)" : "var(--warning)" }}
        />
      )}
    </span>
  )
}

export function agentLabel(id: AgentId | "you") {
  if (id === "you") return "You"
  const a = agent(id)
  return id === "chief" ? a.name : `${a.name}`
}
