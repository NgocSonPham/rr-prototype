"use client"

import * as React from "react"
import { IS_MOCK } from "./client"
import { useLiveRows } from "./realtime"
import { mapTask } from "./mappers"
import { TASKS } from "../mock"
import type { CrewTask } from "../mock"

/** The shared task list (shape of `TASKS`), live via realtime. */
export function useTasks(): CrewTask[] {
  const { rows, loading } = useLiveRows("tasks")
  const tasks = React.useMemo(
    () => [...rows].map(mapTask).sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true })),
    [rows],
  )
  if (IS_MOCK) return TASKS
  return loading ? [] : tasks
}
