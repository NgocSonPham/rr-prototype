"use client"

// First-run onboarding: the RPCs (supabase/migrations/*_onboarding.sql) and
// the hook the app guard and /onboarding read. The rules live in
// lib/onboarding/state.ts (pure, tested).

import * as React from "react"
import { getClient, IS_MOCK } from "./client"
import { parseOnboardingState, type OnboardingState, type OnboardingStep } from "../onboarding/state"

/** Mock mode: the demo project is set up; the guard never sends anyone to onboarding. */
const MOCK_STATE: OnboardingState = { state: "ready", step: "chief", workspaceName: "WorkOptional", role: "owner", connectSkipped: false, checklistDismissed: false }

export async function fetchOnboardingState(): Promise<{ state: OnboardingState | null; error?: string }> {
  const client = getClient()
  if (IS_MOCK || !client) return { state: MOCK_STATE }
  const { data, error } = await client.rpc("onboarding_state")
  if (error) return { state: null, error: error.message }
  return { state: parseOnboardingState(data) }
}

/** The signed-in user's onboarding state; null while loading. `error` when the read failed. */
export function useOnboardingState(enabled = true): { state: OnboardingState | null; error: string | null; reload: () => void } {
  const [state, setState] = React.useState<OnboardingState | null>(IS_MOCK ? MOCK_STATE : null)
  const [error, setError] = React.useState<string | null>(null)
  const [tick, setTick] = React.useState(0)
  React.useEffect(() => {
    if (!enabled || IS_MOCK) return
    let live = true
    void fetchOnboardingState().then((r) => {
      if (!live) return
      setState(r.state)
      setError(r.error ?? null)
    })
    return () => {
      live = false
    }
  }, [enabled, tick])
  return { state, error, reload: React.useCallback(() => setTick((t) => t + 1), []) }
}

export type OnboardingRecord = { step: OnboardingStep; connectSkipped: boolean; checklistDismissed: boolean; completed: boolean }

const record = (raw: unknown): OnboardingRecord => {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>
  const step = r.step === "connect" || r.step === "chief" ? r.step : "profile"
  return { step, connectSkipped: r.connect_skipped === true, checklistDismissed: r.checklist_dismissed === true, completed: r.completed_at != null }
}

/**
 * Move the active project's onboarding forward. The server never moves back:
 * the reply's step may be further than asked (another owner was faster).
 */
export async function updateOnboarding(
  step: OnboardingStep | null,
  flags: { connect_skipped?: boolean; checklist_dismissed?: boolean; continue_anyway?: boolean } = {},
): Promise<{ ok: true; record: OnboardingRecord } | { ok: false; error: string }> {
  const client = getClient()
  if (IS_MOCK || !client) return { ok: true, record: { step: step === "project" || !step ? "profile" : step, connectSkipped: !!flags.connect_skipped, checklistDismissed: !!flags.checklist_dismissed, completed: false } }
  const { data, error } = await client.rpc("update_onboarding", { next_step: step === "project" ? null : step, flags })
  if (error) return { ok: false, error: error.message }
  return { ok: true, record: record(data) }
}

export async function completeOnboarding(): Promise<{ ok: boolean; error?: string }> {
  const client = getClient()
  if (IS_MOCK || !client) return { ok: true }
  const { error } = await client.rpc("complete_onboarding")
  return error ? { ok: false, error: error.message } : { ok: true }
}
