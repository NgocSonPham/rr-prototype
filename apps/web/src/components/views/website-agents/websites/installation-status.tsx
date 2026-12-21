import type { InstallationState } from "@/lib/data/website-installation"
import { Pill } from "../ui"

const LABELS = {
  observed: "Installed",
  stale: "Observation stale",
  never: "Never observed",
  unavailable: "Check unavailable",
  "origin-needed": "Exact origin needed",
  loading: "Checking…",
} as const

export function InstallationPill({ state }: { state: InstallationState }) {
  const tone = state.status === "observed" ? "ok" : state.status === "stale" || state.status === "unavailable" ? "warn" : "plain"
  return <Pill tone={tone}>{LABELS[state.status]}</Pill>
}

export function InstallationTime({ state }: { state: InstallationState }) {
  if (!("seenAt" in state)) return null
  return (
    <span className="text-faint">
      Last seen <time dateTime={state.seenAt}>{new Date(state.seenAt).toLocaleString(undefined, {
        dateStyle: "medium", timeStyle: "short",
      })}</time>
    </span>
  )
}
