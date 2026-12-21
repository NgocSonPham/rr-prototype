import { useState } from "react"
import { Loader2 } from "lucide-react"
import { AgentArt } from "../agent-art"
import { FIXED_AGENT_TEAM } from "../shell/agent-team"

const roles = ["Brand", "Research", "Content", "Schedule", "Publish", "Replies", "Closer"]
const crew = FIXED_AGENT_TEAM.slice(1).map((member, i) => {
  const angle = (i * 2 * Math.PI) / 7
  return { ...member, x: 50 + 37 * Math.sin(angle), y: 50 - 38 * Math.cos(angle), role: roles[i] }
})

const skills = [
  "Protects your brand voice and visual identity",
  "Researches 20 daily AI trends and proposes angles",
  "Drafts posts for each channel",
  "Finds the right time to reach your readers",
  "Publishes approved work",
  "Answers questions from readers",
  "Follows up on keynote and bulk orders",
]

export function ReadyTeam({
  onStart,
  progress,
  onBack,
}: {
  onStart: () => void
  progress: string
  onBack: () => void
}) {
  const [focus, setFocus] = useState<number | null>(null)
  return (
    <div className="studio-split ready-team">
      <section className="studio-col">
        <span className="studio-assistant-badge">
          <i className="size-2 rounded-full bg-rose-600 ring-4 ring-rose-100" />
          Your team is ready
        </span>
        <h1>
          Ready to meet <span className="text-[#d51027]">Ikigai</span> &amp; your team?
        </h1>
        <p className="studio-lede">
          Your brand is set up and your AI agent team is ready. Say hello to Ikigai — your lead
          partner ready to brainstorm campaigns, execute across every channel, and drive real
          revenue with you.
        </p>
        <div className="flex flex-wrap items-center gap-4">
          <button
            disabled={!!progress}
            className="text-sm text-zinc-600 hover:text-zinc-950"
            onClick={onBack}
          >
            ← Back
          </button>
          <button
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
        className="crew-stage relative isolate min-w-0 bg-transparent px-3 pt-5 pb-12"
        aria-label="Ikigai and the specialists"
      >
        <div className="relative mx-auto aspect-square w-full max-w-[520px]">
          <div className="ready-team-wheel absolute inset-0">
            <svg className="absolute inset-0 size-full" viewBox="0 0 100 100" aria-hidden>
              {[19, 29, 37, 46].map((r) => (
                <circle
                  key={r}
                  cx="50"
                  cy="50"
                  r={r}
                  fill="none"
                  stroke="rgba(15,23,42,.075)"
                  strokeWidth=".23"
                />
              ))}
              {crew.map((m, i) => (
                <g key={m.id}>
                  <line x1="50" y1="50" x2={m.x} y2={m.y} stroke="rgba(15,23,42,.09)" strokeWidth=".24" />
                  <circle
                    r=".65"
                    className="team-signal"
                    fill="#E11D48"
                    style={{
                      animationDelay: -i * 0.57 + "s",
                      offsetPath: 'path("M50 50 L' + m.x + " " + m.y + '")',
                    }}
                  />
                </g>
              ))}
            </svg>
            {crew.map((m, i) => (
              <div
                key={m.id}
                className="absolute -translate-x-1/2 -translate-y-1/2"
                style={{ left: m.x + "%", top: m.y + "%" }}
              >
                <button
                  onFocus={() => setFocus(i)}
                  onBlur={() => setFocus(null)}
                  onMouseEnter={() => setFocus(i)}
                  onMouseLeave={() => setFocus(null)}
                  className="crew-pill flex items-center gap-2 rounded-full border border-zinc-200/80 bg-white/95 py-1.5 pr-3.5 pl-1.5 text-left text-xs shadow-sm backdrop-blur-sm transition hover:scale-105 hover:shadow-md"
                >
                  <AgentArt id={m.id} size={32} />
                  <span>
                    <strong className="block font-semibold">{m.name}</strong>
                    <span className="text-[11px] text-zinc-500">{m.role}</span>
                  </span>
                </button>
              </div>
            ))}
          </div>
          <div className="ready-team-hub absolute top-1/2 left-1/2 grid size-24 -translate-x-1/2 -translate-y-1/2 place-content-center justify-items-center rounded-full bg-white text-xs shadow-lg ring-1 ring-zinc-200/80">
            <AgentArt id="chief" size={42} />
            <strong>Ikigai</strong>
            <span className="text-[11px] text-zinc-500">Your Lead</span>
          </div>
        </div>
        <div aria-live="polite" className="absolute inset-x-3 bottom-4 text-center text-xs text-zinc-600">
          {focus !== null && crew[focus].name + " · " + skills[focus]}
        </div>
      </aside>
    </div>
  )
}
