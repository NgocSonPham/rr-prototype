export type InstallationObservation =
  | { status: "never" }
  | { status: "observed" | "stale"; seenAt: string }

const RECENT_OBSERVATION_MS = 24 * 60 * 60 * 1000

export function installationObservation(seenAt: string | null, now = Date.now()): InstallationObservation {
  if (!seenAt) return { status: "never" }
  return {
    status: now - Date.parse(seenAt) >= RECENT_OBSERVATION_MS ? "stale" : "observed",
    seenAt,
  }
}
