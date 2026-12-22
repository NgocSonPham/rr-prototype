"use client"

import { useState } from "react"
import { Loader2 } from "lucide-react"
import { AgentArt } from "../agent-art"
import { FIXED_AGENT_TEAM } from "../shell/agent-team"

type SpecialistMeta = {
  id: "ollie" | "scout" | "inky" | "bea" | "zip" | "coco" | "closer"
  role: string
  row: "strategy" | "execution" | "revenue"
  summary: string
}

const SPECIALISTS: SpecialistMeta[] = [
  { id: "ollie", role: "Brand", row: "strategy", summary: "Keeps every draft locked to your Brand Kit." },
  { id: "scout", role: "Research", row: "strategy", summary: "Finds daily trends and campaign angles." },
  { id: "inky", role: "Content", row: "execution", summary: "Writes posts, carousels, and newsletters." },
  { id: "bea", role: "Schedule", row: "execution", summary: "Schedules posts at peak engagement times." },
  { id: "zip", role: "Publish", row: "execution", summary: "Publishes only after your approval." },
  { id: "coco", role: "Replies", row: "revenue", summary: "Answers comments and inbox questions." },
  { id: "closer", role: "Closer", row: "revenue", summary: "Follows up on leads and bulk orders." },
]

const TEAM_BY_ID = new Map(FIXED_AGENT_TEAM.map((m) => [m.id, m]))

type ActiveId = SpecialistMeta["id"] | "chief"

function TopCircuit({ activeId }: { activeId: ActiveId }) {
  const leftHot = activeId === "chief" || activeId === "ollie" || activeId === "inky" || activeId === "bea" || activeId === "coco"
  const rightHot = activeId === "chief" || activeId === "scout" || activeId === "bea" || activeId === "zip" || activeId === "closer"
  // Vertical trunk from Ikigai enters top of badge (y=26), splits cleanly out both sides of badge,
  // rounds 90deg corners (r=8), and drops straight into Ollie (x=133) and Scout (x=387).
  const leftPath = "M 260 0 V 18 Q 260 26 252 26 H 141 Q 133 26 133 34 V 52"
  const rightPath = "M 260 0 V 18 Q 260 26 268 26 H 379 Q 387 26 387 34 V 52"
  return (
    <div className="relative flex h-[52px] w-full items-center justify-center" aria-hidden="true">
      {/* Desktop orthogonal rounded-corner circuit */}
      <svg
        className="hidden h-full w-full overflow-visible sm:block"
        viewBox="0 0 520 52"
        fill="none"
      >
        <defs>
          <linearGradient id="beam-lead" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#10B981" stopOpacity="0" />
            <stop offset="45%" stopColor="#10B981" stopOpacity="0.95" />
            <stop offset="100%" stopColor="#0EA5E9" stopOpacity="0" />
          </linearGradient>
        </defs>

        <path d={leftPath} className="ready-circuit-base is-create" data-hot={leftHot} vectorEffect="non-scaling-stroke" />
        <path d={rightPath} className="ready-circuit-base is-create" data-hot={rightHot} vectorEffect="non-scaling-stroke" />

        <path
          d={leftPath}
          pathLength={100}
          stroke="url(#beam-lead)"
          className="ready-circuit-beam"
          vectorEffect="non-scaling-stroke"
          style={{ animationDelay: "0s" }}
        />
        <path
          d={rightPath}
          pathLength={100}
          stroke="url(#beam-lead)"
          className="ready-circuit-beam"
          vectorEffect="non-scaling-stroke"
          style={{ animationDelay: "0.45s" }}
        />

        <circle cx="260" cy="1.5" r="2.4" fill="#10B981" opacity="0.88" />
        <circle cx="133" cy="50.5" r="2.2" fill={leftHot ? "#0EA5E9" : "#CBD5E1"} />
        <circle cx="387" cy="50.5" r="2.2" fill={rightHot ? "#0EA5E9" : "#CBD5E1"} />
      </svg>

      {/* Mobile clean single vertical spine */}
      <svg className="block h-full w-6 sm:hidden" viewBox="0 0 24 52" fill="none">
        <path d="M 12 0 L 12 52" className="ready-circuit-base is-create" data-hot="true" />
        <path
          d="M 12 0 L 12 52"
          pathLength={100}
          stroke="#0EA5E9"
          className="ready-circuit-beam"
        />
      </svg>

      <span className="pointer-events-none absolute z-10 inline-flex items-center gap-1.5 rounded-full border border-sky-200/90 bg-sky-50 px-3 py-0.5 text-[9.5px] font-semibold tracking-[0.12em] text-sky-700 uppercase shadow-[0_1px_2px_rgba(14,165,233,0.08)]">
        <span className="size-1.5 rounded-full bg-sky-500" />
        Create &amp; Grow
      </span>
    </div>
  )
}

function MidCircuit({ activeId }: { activeId: ActiveId }) {
  const inkyHot = activeId === "inky" || activeId === "ollie" || activeId === "chief"
  const beaHot = activeId === "bea" || activeId === "ollie" || activeId === "scout" || activeId === "chief"
  const zipHot = activeId === "zip" || activeId === "scout" || activeId === "chief"
  // Inner width inside p-2.5 group container is 500px:
  // 2-col centers: 123, 377 | 3-col centers: 81, 250, 419
  const pOllieInky = "M 123 0 V 7 Q 123 14 116 14 H 88 Q 81 14 81 21 V 28"
  const pOllieBea = "M 123 0 V 7 Q 123 14 130 14 H 243 Q 250 14 250 21 V 28"
  const pScoutBea = "M 377 0 V 7 Q 377 14 370 14 H 257 Q 250 14 250 21 V 28"
  const pScoutZip = "M 377 0 V 7 Q 377 14 384 14 H 412 Q 419 14 419 21 V 28"
  return (
    <div className="relative hidden h-7 w-full sm:block" aria-hidden="true">
      <svg
        className="h-full w-full overflow-visible"
        viewBox="0 0 500 28"
        fill="none"
      >
        <defs>
          <linearGradient id="beam-mid" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#0EA5E9" stopOpacity="0" />
            <stop offset="50%" stopColor="#0284C7" stopOpacity="0.9" />
            <stop offset="100%" stopColor="#38BDF8" stopOpacity="0" />
          </linearGradient>
        </defs>

        <path d={pOllieInky} className="ready-circuit-base is-create" data-hot={inkyHot} vectorEffect="non-scaling-stroke" />
        <path d={pOllieBea} className="ready-circuit-base is-create" data-hot={beaHot} vectorEffect="non-scaling-stroke" />
        <path d={pScoutBea} className="ready-circuit-base is-create" data-hot={beaHot} vectorEffect="non-scaling-stroke" />
        <path d={pScoutZip} className="ready-circuit-base is-create" data-hot={zipHot} vectorEffect="non-scaling-stroke" />

        <path
          d={pOllieInky}
          pathLength={100}
          stroke="url(#beam-mid)"
          className="ready-circuit-beam is-create"
          vectorEffect="non-scaling-stroke"
          style={{ animationDelay: "0.75s" }}
        />
        <path
          d={pOllieBea}
          pathLength={100}
          stroke="url(#beam-mid)"
          className="ready-circuit-beam is-create"
          vectorEffect="non-scaling-stroke"
          style={{ animationDelay: "1.05s" }}
        />
        <path
          d={pScoutZip}
          pathLength={100}
          stroke="url(#beam-mid)"
          className="ready-circuit-beam is-create"
          vectorEffect="non-scaling-stroke"
          style={{ animationDelay: "1.3s" }}
        />
      </svg>
    </div>
  )
}

function RevenueCircuit({ activeId }: { activeId: ActiveId }) {
  const cocoHot = activeId === "coco" || activeId === "chief" || activeId === "inky" || activeId === "bea"
  const closerHot = activeId === "closer" || activeId === "chief" || activeId === "bea" || activeId === "zip"
  // Symmetrical mirror of TopCircuit: center trunk from Create & Grow group enters top of badge,
  // exits left & right of badge, rounds 90deg corners (r=8), and drops into Coco (x=133) and Cleo (x=387).
  const leftPath = "M 260 0 V 18 Q 260 26 252 26 H 141 Q 133 26 133 34 V 52"
  const rightPath = "M 260 0 V 18 Q 260 26 268 26 H 379 Q 387 26 387 34 V 52"
  return (
    <div className="relative flex h-[52px] w-full items-center justify-center" aria-hidden="true">
      <svg
        className="hidden h-full w-full overflow-visible sm:block"
        viewBox="0 0 520 52"
        fill="none"
      >
        <defs>
          <linearGradient id="beam-rev" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#D51027" stopOpacity="0" />
            <stop offset="50%" stopColor="#D51027" stopOpacity="0.92" />
            <stop offset="100%" stopColor="#FB7185" stopOpacity="0" />
          </linearGradient>
        </defs>

        <path d={leftPath} className="ready-circuit-base is-revenue" data-hot={cocoHot} vectorEffect="non-scaling-stroke" />
        <path d={rightPath} className="ready-circuit-base is-revenue" data-hot={closerHot} vectorEffect="non-scaling-stroke" />

        <path
          d={leftPath}
          pathLength={100}
          stroke="url(#beam-rev)"
          className="ready-circuit-beam is-revenue"
          vectorEffect="non-scaling-stroke"
          style={{ animationDelay: "1.55s" }}
        />
        <path
          d={rightPath}
          pathLength={100}
          stroke="url(#beam-rev)"
          className="ready-circuit-beam is-revenue"
          vectorEffect="non-scaling-stroke"
          style={{ animationDelay: "1.95s" }}
        />

        <circle cx="260" cy="1.5" r="2.2" fill={cocoHot || closerHot ? "#D51027" : "#CBD5E1"} opacity="0.85" />
        <circle cx="133" cy="50.5" r="2.2" fill={cocoHot ? "#D51027" : "#CBD5E1"} />
        <circle cx="387" cy="50.5" r="2.2" fill={closerHot ? "#D51027" : "#CBD5E1"} />
      </svg>

      {/* Mobile clean vertical spine */}
      <svg className="block h-full w-6 sm:hidden" viewBox="0 0 24 52" fill="none">
        <path d="M 12 0 L 12 52" className="ready-circuit-base is-revenue" data-hot="true" />
        <path
          d="M 12 0 L 12 52"
          pathLength={100}
          stroke="#D51027"
          className="ready-circuit-beam is-revenue"
          style={{ animationDelay: "1.4s" }}
        />
      </svg>

      <span className="pointer-events-none absolute z-10 inline-flex items-center gap-1.5 rounded-full border border-rose-200/90 bg-rose-50 px-3 py-0.5 text-[9.5px] font-semibold tracking-[0.12em] text-rose-700 uppercase shadow-[0_1px_2px_rgba(213,16,39,0.08)]">
        <span className="size-1.5 rounded-full bg-[#d51027]" />
        Convert &amp; Revenue
      </span>
    </div>
  )
}

export function ReadyTeam({
  onStart,
  progress,
  onBack,
}: {
  companyName?: string
  onStart: () => void
  progress: string
  onBack: () => void
}) {
  const [activeId, setActiveId] = useState<ActiveId>("chief")

  const strategyTeam = SPECIALISTS.filter((s) => s.row === "strategy")
  const executionTeam = SPECIALISTS.filter((s) => s.row === "execution")
  const revenueTeam = SPECIALISTS.filter((s) => s.row === "revenue")

  const activeSpecialist = SPECIALISTS.find((s) => s.id === activeId) ?? null
  const activeMember = TEAM_BY_ID.get(activeId)
  const activeSummary = activeSpecialist
    ? activeSpecialist.summary
    : "Leads your crew and brings every decision to you."

  return (
    <div className="studio-split ready-team">
      <section className="studio-col">
        <span className="studio-assistant-badge !text-zinc-700">
          <i className="size-2 rounded-full bg-emerald-500 ring-4 ring-emerald-100" />
          Brand Kit ready
        </span>
        <h1>
          Meet <span className="text-[#d51027]">Ikigai</span> &amp; your team
        </h1>
        <p className="studio-lede">
          Your 24/7 team of marketing and content specialists is ready to analyze markets, build
          campaigns, and bring customers and revenue straight to you.
        </p>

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
        <div className="mx-auto w-full max-w-[520px]">
          {/* Lead Card: Ikigai (compact & centered) */}
          <div className="ready-roster-enter mx-auto w-full max-w-[288px]" style={{ animationDelay: "40ms" }}>
            <button
              type="button"
              data-active={activeId === "chief"}
              onPointerEnter={() => setActiveId("chief")}
              onFocus={() => setActiveId("chief")}
              onClick={() => setActiveId("chief")}
              className="ready-card flex w-full cursor-pointer items-center gap-3 rounded-2xl border px-3.5 py-3 text-left"
            >
              <span className="ready-avatar shrink-0">
                <AgentArt id="chief" size={42} />
              </span>
              <div className="min-w-0 flex-1">
                <strong className="block text-[15px] font-semibold tracking-tight text-zinc-950">
                  Ikigai
                </strong>
                <span className="text-[12px] text-zinc-500">Lead Partner</span>
              </div>
              <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700">
                <span className="ready-live-dot size-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
                Online
              </span>
            </button>
          </div>

          {/* Animated Circuit 1: Lead -> through Create & Grow badge -> 2 branches out both sides */}
          <TopCircuit activeId={activeId} />

          {/* Group 1: Create & Grow */}
          <div className="ready-group-create">
            {/* Strategy Row (Ollie + Scout) */}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {strategyTeam.map((spec, idx) => {
                const member = TEAM_BY_ID.get(spec.id)
                return (
                  <div
                    key={spec.id}
                    className="ready-roster-enter"
                    style={{ animationDelay: `${95 + idx * 45}ms` }}
                  >
                    <button
                      type="button"
                      data-active={activeId === spec.id}
                      onPointerEnter={() => setActiveId(spec.id)}
                      onFocus={() => setActiveId(spec.id)}
                      onClick={() => setActiveId(spec.id)}
                      className="ready-card is-create flex w-full cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left"
                    >
                      <span className="ready-avatar shrink-0">
                        <AgentArt id={spec.id} size={34} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <strong className="block truncate text-[13px] font-semibold text-zinc-950">
                          {member?.name ?? spec.id}
                        </strong>
                        <span className="block truncate text-[11.5px] text-zinc-500">{spec.role}</span>
                      </span>
                    </button>
                  </div>
                )
              })}
            </div>

            {/* Animated Circuit 2: Strategy -> Execution */}
            <MidCircuit activeId={activeId} />

            {/* Execution Row (Inky + Bea + Zip) */}
            <div className="mt-2 grid grid-cols-1 gap-2 sm:mt-0 sm:grid-cols-3">
              {executionTeam.map((spec, idx) => {
                const member = TEAM_BY_ID.get(spec.id)
                return (
                  <div
                    key={spec.id}
                    className="ready-roster-enter"
                    style={{ animationDelay: `${185 + idx * 45}ms` }}
                  >
                    <button
                      type="button"
                      data-active={activeId === spec.id}
                      onPointerEnter={() => setActiveId(spec.id)}
                      onFocus={() => setActiveId(spec.id)}
                      onClick={() => setActiveId(spec.id)}
                      className="ready-card is-create flex w-full cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left"
                    >
                      <span className="ready-avatar shrink-0">
                        <AgentArt id={spec.id} size={32} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <strong className="block truncate text-[13px] font-semibold text-zinc-950">
                          {member?.name ?? spec.id}
                        </strong>
                        <span className="block truncate text-[11.5px] text-zinc-500">{spec.role}</span>
                      </span>
                    </button>
                  </div>
                )
              })}
            </div>
          </div>

          {/* Animated Circuit 3: Create & Grow -> through Convert & Revenue badge -> 2 branches out both sides */}
          <RevenueCircuit activeId={activeId} />

          {/* Group 2: Convert & Revenue */}
          <div className="ready-group-convert">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {revenueTeam.map((spec, idx) => {
                const member = TEAM_BY_ID.get(spec.id)
                return (
                  <div
                    key={spec.id}
                    className="ready-roster-enter"
                    style={{ animationDelay: `${320 + idx * 45}ms` }}
                  >
                    <button
                      type="button"
                      data-active={activeId === spec.id}
                      onPointerEnter={() => setActiveId(spec.id)}
                      onFocus={() => setActiveId(spec.id)}
                      onClick={() => setActiveId(spec.id)}
                      className="ready-card is-convert flex w-full cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left"
                    >
                      <span className="ready-avatar shrink-0">
                        <AgentArt id={spec.id} size={34} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <strong className="block truncate text-[13px] font-semibold text-zinc-950">
                          {member?.name ?? spec.id}
                        </strong>
                        <span className="block truncate text-[11.5px] text-zinc-500">{spec.role}</span>
                      </span>
                    </button>
                  </div>
                )
              })}
            </div>
          </div>

          {/* Minimal 1-line live summary */}
          <div
            aria-live="polite"
            data-testid="ready-team-caption"
            className="mt-4 flex min-h-[28px] items-center justify-center px-2 text-center text-[12.5px] text-zinc-500"
          >
            <span key={activeId} className="ready-caption-swap">
              <strong className="font-semibold text-zinc-900">
                {activeMember?.name ?? "Ikigai"}
              </strong>{" "}
              · {activeSummary}
            </span>
          </div>
        </div>
      </aside>
    </div>
  )
}
