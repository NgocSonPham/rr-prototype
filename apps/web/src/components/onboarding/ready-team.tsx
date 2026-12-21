"use client"

import { useState } from "react"
import { ArrowRight, CheckCircle2, Loader2, ShieldCheck, Sparkles, TrendingUp } from "lucide-react"
import { AgentArt } from "../agent-art"
import { FIXED_AGENT_TEAM } from "../shell/agent-team"

type SpecialistMeta = {
  id: "ollie" | "scout" | "inky" | "bea" | "zip" | "coco" | "closer"
  role: string
  track: "grow" | "revenue"
  stepLabel: string
  firstTask: (brand: string) => string
}

const SPECIALISTS: SpecialistMeta[] = [
  {
    id: "ollie",
    role: "Brand Guardian",
    track: "grow",
    stepLabel: "01 · Brand",
    firstTask: (brand) =>
      `Locks ${brand}’s tone, palette, and non-negotiable guardrails across every campaign brief.`,
  },
  {
    id: "scout",
    role: "Trend Research",
    track: "grow",
    stepLabel: "02 · Research",
    firstTask: (brand) =>
      `Scans 20 daily industry trends & audience questions to pitch high-converting angles for ${brand}.`,
  },
  {
    id: "inky",
    role: "Content Creator",
    track: "grow",
    stepLabel: "03 · Content",
    firstTask: (brand) =>
      `Drafts native LinkedIn, Facebook, Instagram, and newsletter pieces tailored to ${brand}’s voice.`,
  },
  {
    id: "bea",
    role: "Scheduler",
    track: "grow",
    stepLabel: "04 · Schedule",
    firstTask: () =>
      "Maps approved posts into peak engagement slots so your calendar stays consistently active.",
  },
  {
    id: "zip",
    role: "Publisher",
    track: "grow",
    stepLabel: "05 · Publish",
    firstTask: () =>
      "Publishes only after your explicit GO approval and captures live performance metrics.",
  },
  {
    id: "coco",
    role: "Customer Replies",
    track: "revenue",
    stepLabel: "06 · Inbox",
    firstTask: (brand) =>
      `Answers reader comments, DMs, and website questions accurately using ${brand}’s Brand Brain.`,
  },
  {
    id: "closer",
    role: "Revenue Closer",
    track: "revenue",
    stepLabel: "07 · Revenue",
    firstTask: (brand) =>
      `Follows up on warm inquiries, partnerships, and bulk orders to turn ${brand} attention into revenue.`,
  },
]

const TEAM_BY_ID = new Map(FIXED_AGENT_TEAM.map((m) => [m.id, m]))

export function ReadyTeam({
  companyName,
  onStart,
  progress,
  onBack,
}: {
  companyName?: string
  onStart: () => void
  progress: string
  onBack: () => void
}) {
  const brand = companyName?.trim() || "your brand"
  const [activeId, setActiveId] = useState<SpecialistMeta["id"] | "chief">("chief")

  const growTeam = SPECIALISTS.filter((s) => s.track === "grow")
  const revenueTeam = SPECIALISTS.filter((s) => s.track === "revenue")

  const activeSpecialist = SPECIALISTS.find((s) => s.id === activeId) ?? null
  const activeMember = TEAM_BY_ID.get(activeId)
  const activeCaption = activeSpecialist
    ? activeSpecialist.firstTask(brand)
    : `Orchestrates all 7 specialists for ${brand}, synthesizes campaign plans, and brings every key decision to you.`

  return (
    <div className="studio-split ready-team">
      <section className="studio-col">
        <span className="studio-assistant-badge">
          <i className="size-2 rounded-full bg-emerald-500 ring-4 ring-emerald-100" />
          Brand Kit locked · 8 specialists ready
        </span>
        <h1>
          Ready to meet <span className="text-[#d51027]">Ikigai</span> &amp; your team?
        </h1>
        <p className="studio-lede">
          Your brand is set up and your AI agent team is ready. Say hello to Ikigai — your lead
          partner ready to brainstorm campaigns, execute across every channel, and drive real
          revenue with you.
        </p>

        <dl className="mb-7 grid grid-cols-3 gap-3 border-y border-zinc-200/80 py-3.5 text-left">
          <div>
            <dt className="flex items-center gap-1 text-[11px] font-medium text-zinc-500">
              <CheckCircle2 className="size-3.5 text-emerald-600" aria-hidden="true" />
              Brand Kit
            </dt>
            <dd className="mt-0.5 text-[12.5px] font-semibold text-zinc-900">Locked for all 8</dd>
          </div>
          <div>
            <dt className="flex items-center gap-1 text-[11px] font-medium text-zinc-500">
              <ShieldCheck className="size-3.5 text-zinc-600" aria-hidden="true" />
              Control
            </dt>
            <dd className="mt-0.5 text-[12.5px] font-semibold text-zinc-900">You approve every GO</dd>
          </div>
          <div>
            <dt className="flex items-center gap-1 text-[11px] font-medium text-zinc-500">
              <TrendingUp className="size-3.5 text-[#d51027]" aria-hidden="true" />
              First Sprint
            </dt>
            <dd className="mt-0.5 text-[12.5px] font-semibold text-zinc-900">Ready in chat</dd>
          </div>
        </dl>

        <div className="flex flex-wrap items-center gap-4">
          <button
            type="button"
            disabled={!!progress}
            className="cursor-pointer text-sm font-medium text-zinc-600 transition-colors hover:text-zinc-950 disabled:opacity-45"
            onClick={onBack}
          >
            ← Back
          </button>
          <button
            type="button"
            className="studio-btn-primary inline-grid min-w-[232px] place-items-center"
            disabled={!!progress}
            aria-busy={!!progress}
            onClick={onStart}
          >
            <span className={progress ? "invisible col-start-1 row-start-1" : "col-start-1 row-start-1"}>
              Start chatting with Ikigai →
            </span>
            {progress && (
              <span className="col-start-1 row-start-1 inline-flex items-center gap-2 whitespace-nowrap">
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                <span>Opening workspace…</span>
              </span>
            )}
          </button>
        </div>
      </section>

      <aside
        className="crew-stage relative isolate flex min-w-0 flex-col justify-center bg-transparent py-2 lg:pl-4"
        aria-label="Ikigai and the specialists"
      >
        <div className="mx-auto w-full max-w-[540px] space-y-3">
          {/* Top Lead Anchor: Ikigai */}
          <button
            type="button"
            onMouseEnter={() => setActiveId("chief")}
            onFocus={() => setActiveId("chief")}
            onClick={() => setActiveId("chief")}
            className={
              "ready-roster-card group flex w-full cursor-pointer items-center gap-3.5 rounded-2xl border bg-white/95 p-4 text-left transition-all duration-200 " +
              (activeId === "chief"
                ? "border-zinc-900/20 shadow-[0_12px_32px_-16px_rgba(15,23,42,0.22)] ring-1 ring-zinc-900/5"
                : "border-zinc-200/85 shadow-[0_6px_20px_-14px_rgba(15,23,42,0.14)] hover:border-zinc-300")
            }
            style={{ animationDelay: "40ms" }}
          >
            <span className="relative shrink-0">
              <AgentArt id="chief" size={48} />
              <span
                className="ready-live-dot absolute -right-0.5 -bottom-0.5 size-3 rounded-full border-2 border-white bg-emerald-500"
                aria-hidden="true"
              />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <strong className="text-[15px] font-semibold tracking-tight text-zinc-950">
                  Ikigai
                </strong>
                <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-[11px] font-medium text-zinc-700">
                  Lead Partner · Single Point of Contact
                </span>
              </div>
              <p className="mt-1 text-[12.5px] leading-snug text-zinc-600">
                Briefs your crew for <span className="font-medium text-zinc-900">{brand}</span>,
                protects brand consistency, and brings finished work to you.
              </p>
            </div>
            <span className="hidden shrink-0 items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 sm:inline-flex">
              <span className="size-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
              Online
            </span>
          </button>

          {/* Subtle Editorial Hairline Flow Connector */}
          <div className="relative mx-auto flex h-5 w-full items-center justify-center" aria-hidden="true">
            <span className="h-full w-px bg-gradient-to-b from-zinc-300 via-zinc-200 to-zinc-200" />
            <span className="ready-connector-spark absolute top-0 h-2.5 w-[2px] rounded-full bg-emerald-500/80" />
          </div>

          {/* Track 1: Create & Grow (5-step Marketing Pipeline) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between px-1">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-zinc-500 uppercase">
                <Sparkles className="size-3 text-zinc-400" aria-hidden="true" />
                Create &amp; Grow Pipeline
              </span>
              <span className="text-[11px] text-zinc-400">Brand → Publish</span>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {growTeam.map((spec, idx) => {
                const member = TEAM_BY_ID.get(spec.id)
                const selected = activeId === spec.id
                return (
                  <button
                    key={spec.id}
                    type="button"
                    onMouseEnter={() => setActiveId(spec.id)}
                    onFocus={() => setActiveId(spec.id)}
                    onClick={() => setActiveId(spec.id)}
                    style={{ animationDelay: `${110 + idx * 55}ms` }}
                    className={
                      "ready-roster-card flex cursor-pointer items-center gap-2.5 rounded-xl border bg-white/95 px-3 py-2.5 text-left transition-all duration-200 " +
                      (selected
                        ? "-translate-y-0.5 border-zinc-900/20 shadow-[0_8px_20px_-12px_rgba(15,23,42,0.2)] ring-1 ring-zinc-900/5"
                        : "border-zinc-200/80 shadow-2xs hover:-translate-y-0.5 hover:border-zinc-300 hover:shadow-sm")
                    }
                  >
                    <span className="relative shrink-0">
                      <AgentArt id={spec.id} size={32} />
                      <span
                        className="absolute -right-0.5 -bottom-0.5 size-2 rounded-full border border-white bg-emerald-500"
                        aria-hidden="true"
                      />
                    </span>
                    <span className="min-w-0 flex-1">
                      <strong className="block truncate text-[12.5px] font-semibold text-zinc-950">
                        {member?.name ?? spec.id}
                      </strong>
                      <span className="block truncate text-[11px] text-zinc-500">{spec.role}</span>
                    </span>
                  </button>
                )
              })}
            </div>
          </div>

          {/* Track 2: Convert & Revenue (2 Revenue Specialists) */}
          <div className="space-y-2 pt-1">
            <div className="flex items-center justify-between px-1">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-zinc-500 uppercase">
                <TrendingUp className="size-3 text-[#d51027]/75" aria-hidden="true" />
                Convert &amp; Revenue
              </span>
              <span className="text-[11px] text-zinc-400">Replies → Deals</span>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {revenueTeam.map((spec, idx) => {
                const member = TEAM_BY_ID.get(spec.id)
                const selected = activeId === spec.id
                return (
                  <button
                    key={spec.id}
                    type="button"
                    onMouseEnter={() => setActiveId(spec.id)}
                    onFocus={() => setActiveId(spec.id)}
                    onClick={() => setActiveId(spec.id)}
                    style={{ animationDelay: `${390 + idx * 55}ms` }}
                    className={
                      "ready-roster-card flex cursor-pointer items-center gap-2.5 rounded-xl border bg-white/95 px-3 py-2.5 text-left transition-all duration-200 " +
                      (selected
                        ? "-translate-y-0.5 border-zinc-900/20 shadow-[0_8px_20px_-12px_rgba(15,23,42,0.2)] ring-1 ring-zinc-900/5"
                        : "border-zinc-200/80 shadow-2xs hover:-translate-y-0.5 hover:border-zinc-300 hover:shadow-sm")
                    }
                  >
                    <span className="relative shrink-0">
                      <AgentArt id={spec.id} size={34} />
                      <span
                        className="absolute -right-0.5 -bottom-0.5 size-2 rounded-full border border-white bg-emerald-500"
                        aria-hidden="true"
                      />
                    </span>
                    <span className="min-w-0 flex-1">
                      <strong className="block truncate text-[12.5px] font-semibold text-zinc-950">
                        {member?.name ?? spec.id}
                      </strong>
                      <span className="block truncate text-[11px] text-zinc-500">{spec.role}</span>
                    </span>
                    <ArrowRight
                      className={
                        "size-3.5 shrink-0 transition-all " +
                        (selected ? "translate-x-0.5 text-zinc-800" : "text-zinc-300")
                      }
                      aria-hidden="true"
                    />
                  </button>
                )
              })}
            </div>
          </div>

          {/* Live Specialist Focus Caption Bar */}
          <div
            aria-live="polite"
            data-testid="ready-team-caption"
            className="ready-roster-card flex items-start gap-2.5 rounded-xl border border-zinc-200/75 bg-zinc-50/90 px-3.5 py-2.5 text-[12px] leading-relaxed text-zinc-600"
            style={{ animationDelay: "500ms" }}
          >
            <span className="mt-0.5 shrink-0 rounded-md bg-white px-1.5 py-0.5 text-[10.5px] font-semibold text-zinc-800 ring-1 ring-zinc-200/80">
              {activeSpecialist ? activeSpecialist.stepLabel : "Lead"}
            </span>
            <p className="min-w-0 flex-1">
              <strong className="font-semibold text-zinc-900">
                {activeMember?.name ?? "Ikigai"}:
              </strong>{" "}
              {activeCaption}
            </p>
          </div>
        </div>
      </aside>
    </div>
  )
}
