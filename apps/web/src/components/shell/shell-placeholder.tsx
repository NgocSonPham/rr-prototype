"use client"

import * as React from "react"
import { ArrowLeftIcon } from "lucide-react"
import { AgentArt } from "../agent-art"
import { cn } from "../../lib/utils"
import { FIXED_AGENT_TEAM, findFixedAgent } from "./agent-team"

export function ShellPlaceholder({
  icon: Icon,
  title,
  subtitle,
  action,
  testId,
}: {
  icon: React.ElementType
  title: string
  subtitle: string
  action?: React.ReactNode
  testId?: string
}) {
  return (
    <section
      data-testid={testId}
      className="mx-auto flex h-full w-full max-w-xl flex-col items-center justify-center px-6 py-16 text-center"
    >
      <div className="grid size-12 place-items-center rounded-2xl border bg-card text-muted-foreground shadow-xs">
        <Icon className="size-5" aria-hidden="true" />
      </div>
      <h1 className="mt-4 text-[18px] font-semibold tracking-tight text-foreground">{title}</h1>
      <p className="mt-1.5 max-w-md text-[13.5px] leading-relaxed text-muted-foreground">{subtitle}</p>
      {action && <div className="mt-5">{action}</div>}
    </section>
  )
}

/**
 * Company-level Agent Team view reusing canonical FIXED_AGENT_TEAM + 100% SVG AgentArt.
 * Works cleanly without StoreProvider.
 */
export function CompanyAgentTeamView({
  orgSlug,
  orgName,
  selectedAgentId,
  onSelectAgent,
}: {
  orgSlug: string
  orgName: string
  selectedAgentId?: string | null
  onSelectAgent?: (agentId?: string) => void
}) {
  const selected = findFixedAgent(selectedAgentId)

  if (selected) {
    return (
      <section className="mx-auto flex w-full max-w-3xl flex-col gap-5 px-5 py-7" data-testid="company-agent-detail">
        <a
          href={`/${orgSlug}?section=agents`}
          onClick={(e) => {
            if (onSelectAgent) {
              e.preventDefault()
              onSelectAgent(undefined)
            }
          }}
          className="inline-flex w-fit items-center gap-1.5 text-[13px] font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeftIcon className="size-3.5" aria-hidden="true" />
          All 8 agents
        </a>

        <div className="flex flex-wrap items-center gap-4 rounded-2xl border bg-card p-5 shadow-xs">
          <div className="shrink-0 overflow-hidden rounded-full ring-1 ring-border">
            <AgentArt id={selected.id} size={56} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-[19px] font-semibold tracking-tight text-foreground">{selected.name}</h1>
              <span className="rounded-full bg-muted px-2.5 py-0.5 text-[11.5px] font-semibold text-muted-foreground">
                {selected.shortRole}
              </span>
            </div>
            <p className="mt-0.5 text-[13.5px] text-muted-foreground">{selected.role}</p>
            <p className="mt-1 text-[13px] text-faint">{selected.tagline}</p>
          </div>
        </div>

        <div className="rounded-2xl border border-dashed bg-muted/30 p-6 text-center text-[13px] text-muted-foreground">
          {selected.name} is part of the fixed 8-agent crew for <span className="font-medium text-foreground">{orgName}</span>.
          Open a project to collaborate with {selected.name} in campaigns and chats.
        </div>
      </section>
    )
  }

  return (
    <section className="mx-auto flex w-full max-w-4xl flex-col gap-5 px-5 py-7" data-testid="company-agent-team">
      <div>
        <h1 className="text-[19px] font-semibold tracking-tight text-foreground">Agent Team</h1>
        <p className="mt-1 text-[13.5px] text-muted-foreground">
          Fixed 8-agent crew shared across {orgName}.
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {FIXED_AGENT_TEAM.map((member) => (
          <a
            key={member.id}
            href={`/${orgSlug}?section=agents&agent=${member.id}`}
            onClick={(e) => {
              if (onSelectAgent) {
                e.preventDefault()
                onSelectAgent(member.id)
              }
            }}
            className={cn(
              "group flex flex-col gap-3 rounded-2xl border bg-card p-4 transition-colors",
              "hover:border-primary/40 hover:bg-primary-soft/25 focus-visible:outline-2 focus-visible:outline-primary",
            )}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="shrink-0 overflow-hidden rounded-full ring-1 ring-border">
                <AgentArt id={member.id} size={40} />
              </div>
              <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">
                {member.shortRole}
              </span>
            </div>
            <div className="min-w-0">
              <div className="truncate text-[14px] font-semibold text-foreground group-hover:text-primary">
                {member.name}
              </div>
              <div className="mt-0.5 line-clamp-2 text-[12.5px] text-muted-foreground">{member.tagline}</div>
            </div>
          </a>
        ))}
      </div>
    </section>
  )
}
