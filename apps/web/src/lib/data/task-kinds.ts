// What kind of work a task is (Sonny 12/2026): a one-time step of the plan, a
// recurring run on a schedule, or a standing job that wakes on an event
// (a new comment, a new lead, an approved post's time). The Plan & tasks tab
// groups by it and says when each one runs.
import type { CrewTask, TaskState } from "../mock"
import { formatClock, formatDateTime, vnDayKey } from "../time"

export type TaskKind = "once" | "recurring" | "trigger"

export const TASK_KIND_LABEL: Record<TaskKind, { title: string; hint: string }> = {
  once: { title: "One-time steps", hint: "The plan, in order. Each runs once when the steps before it are done." },
  recurring: { title: "On a schedule", hint: "Runs again and again at a fixed rhythm." },
  trigger: { title: "When something happens", hint: "Stands by and wakes on an event." },
}

const RECURRING = /\b(daily|weekly|every (day|week|morning|evening|monday|hour)|each (day|week)|recurring|nightly|monthly)\b/i

/** The task's kind and the event that wakes it (for triggers). */
export function taskKind(task: Pick<CrewTask, "agent" | "title">): { kind: TaskKind; event?: string } {
  const title = task.title.toLowerCase()
  if (task.agent === "coco" || /\b(reply|replies|answer) to (the )?comments?\b/.test(title)) return { kind: "trigger", event: "Each new comment" }
  if (task.agent === ("closer" as CrewTask["agent"]) || /\b(follow[- ]up|new leads?|messenger|dm)\b/.test(title)) return { kind: "trigger", event: "Each new lead or message" }
  if (task.agent === "zip" || /\bpublish\b/.test(title)) return { kind: "trigger", event: "Each approved post's time" }
  if (RECURRING.test(task.title)) return { kind: "recurring" }
  return { kind: "once" }
}

/** When a task runs, in plain words. */
export function taskWhen(task: CrewTask, state: TaskState, states: Record<string, TaskState>, event?: string): string {
  if (event) return state === "working" ? "Running now" : `On: ${event.toLowerCase()}`
  if (state === "completed") return ""
  if (state === "working") return "Running now"
  if (state === "input-required") return "Waiting for your answer"
  const pending = task.deps.filter((d) => states[d] !== "completed")
  return pending.length > 0 ? `Starts after ${pending.join(", ")}` : "Starts next"
}

/** "in 3 h", "tomorrow 09:00", "Mon 12 Dec 09:00". */
export function nextRunLabel(iso: string, now = new Date()): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ""
  const mins = Math.round((d.getTime() - now.getTime()) / 60_000)
  if (mins <= 0) return "due now"
  if (mins < 60) return `in ${mins} min`
  if (mins < 12 * 60) return `in ${Math.round(mins / 60)} h`
  if (vnDayKey(d) === vnDayKey(now.getTime() + 86_400_000)) return `tomorrow ${formatClock(d)}`
  return formatDateTime(d)
}
