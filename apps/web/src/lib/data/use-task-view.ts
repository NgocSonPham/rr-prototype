"use client"

import { useStore } from "../store"
import { TASKS } from "../mock"
import type { CrewTask, TaskState } from "../mock"
import { IS_MOCK } from "./client"
import { useTaskBoard } from "./tasks"

/**
 * The tasks a view lists and the state of each. Mock mode keeps the prototype's
 * script (TASKS + the store's clock); live mode reads the `tasks` rows, so an
 * empty workspace gets an empty list.
 */
export function useTaskView(campaignId?: string | null): { tasks: CrewTask[]; stateOf: (t: CrewTask) => TaskState } {
  const { taskState } = useStore()
  const board = useTaskBoard(campaignId)
  if (IS_MOCK) return { tasks: TASKS, stateOf: taskState }
  return { tasks: board.tasks, stateOf: (t) => board.states[t.id] ?? "submitted" }
}
