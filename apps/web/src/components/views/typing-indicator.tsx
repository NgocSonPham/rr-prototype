"use client"

import * as React from "react"
import { CheckCircle2Icon, XCircleIcon } from "lucide-react"
import { durationLabel, elapsedLabel, isStalled } from "../../lib/data/chat-progress"

/** Three bouncing dots. Static under `prefers-reduced-motion` (motion-reduce). */
export function TypingDots() {
  return (
    <span className="flex items-end gap-0.5" data-testid="typing-dots" aria-hidden>
      {[0, 150, 300].map((delay) => (
        <span key={delay} className="rr-bounce size-1 rounded-full bg-current motion-reduce:animate-none" style={{ animationDelay: `${delay}ms` }} />
      ))}
    </span>
  )
}

function useNow(): number {
  const [now, setNow] = React.useState(() => Date.now())
  React.useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])
  return now
}

/**
 * "<Agent> is typing" with animated dots, the live step line, an elapsed timer
 * after 10 s and a "still working" note after 180 s without progress (#133).
 */
export function TypingIndicator({
  avatar,
  label,
  step,
  startedAt,
  lastProgressAt,
  now: nowOverride,
}: {
  avatar: React.ReactNode
  label: string
  step: string | null
  /** When the wait began; null = now (this component's mount). */
  startedAt: number | null
  lastProgressAt: number | null
  /** Tests pass a fixed clock; the app ticks every second. */
  now?: number
}) {
  const ticking = useNow()
  const [mountedAt] = React.useState(() => Date.now())
  const now = nowOverride ?? ticking
  startedAt = startedAt ?? mountedAt
  const timer = elapsedLabel(startedAt, now)
  const stalled = isStalled(lastProgressAt ?? startedAt, now)
  return (
    <div className="flex items-start gap-2 py-1 text-[12.5px] text-faint rr-in" role="status" aria-live="polite">
      {avatar}
      <div className="min-w-0">
        <div className="flex items-center gap-1.5">
          <span>{label} is typing</span>
          <TypingDots />
          {timer && <span data-testid="typing-timer">· {timer}</span>}
        </div>
        {stalled ? (
          <div className="mt-0.5 text-warning">Still working — the model is slow right now</div>
        ) : (
          step && <div className="mt-0.5 truncate" data-testid="typing-step">{step}</div>
        )}
      </div>
    </div>
  )
}

/** The failed turn: the error and a Retry that re-queues the reply. */
export function TypingFailed({ avatar, label, error, onRetry }: { avatar: React.ReactNode; label: string; error: string; onRetry: () => void }) {
  return (
    <div className="flex items-start gap-2 py-1 text-[12.5px] rr-in" role="alert">
      {avatar}
      <div className="min-w-0">
        <div className="text-destructive">{label} could not reply: {error}</div>
        <button type="button" onClick={onRetry} className="mt-1 rounded-md border border-border px-2 py-0.5 text-[12px] font-medium text-foreground hover:bg-muted">
          Retry
        </button>
      </div>
    </div>
  )
}

/**
 * The finished steps of a turn (#135): "✓ Reading sandbox.digiex.ai · 1.2 s",
 * "✗ Reading facebook.com · could not finish". Shown under the message that
 * started the turn, so a viewer sees what the agent did, not just a wait.
 */
export function StepLines({ steps }: { steps: { stepId: string; label: string; status: "running" | "done" | "failed"; ms: number | null }[] }) {
  if (steps.length === 0) return null
  return (
    <ul className="flex flex-col gap-0.5 py-0.5 pl-[30px] text-[12px] text-muted-foreground" data-testid="step-lines">
      {steps.map((step) => (
        <li key={step.stepId} className="flex items-center gap-1.5 rr-in">
          {step.status === "failed" ? (
            <XCircleIcon className="size-3.5 shrink-0 text-destructive" aria-label="failed" />
          ) : (
            <CheckCircle2Icon className="size-3.5 shrink-0 text-success" aria-label="done" />
          )}
          <span className="truncate">{step.label}</span>
          <span className="shrink-0 tabular-nums text-faint">
            · {step.status === "failed" ? "could not finish" : step.ms !== null ? durationLabel(step.ms) : "done"}
          </span>
        </li>
      ))}
    </ul>
  )
}
