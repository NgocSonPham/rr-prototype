"use client"

import { LoadingState } from "../ui/loading-state"
import { ArrowRight, CheckCircle2, ChevronDown, Sparkles, Sun } from "lucide-react"
import { useEffect, useMemo, useState } from "react"
import type { Company } from "../../lib/entry-path"
import { useAssistant } from "./state"

export type BriefSnapshot = {
  at: string
  count: number
  last?: string
  source: string
  label: string
  href: string
}

export type BriefTask = {
  id: string
  title: string | null
  workspace_id: string
  kind: string | null
}

export type StarterIdea = {
  id: string
  label: string
  prompt: string
}

export const COMPANY_STARTER_IDEAS: readonly StarterIdea[] = [
  {
    id: "marketing-priorities",
    label: "Plan this week’s marketing priorities",
    prompt: "Help me plan this week’s marketing priorities with @Chief of Staff.",
  },
  {
    id: "content-angles",
    label: "Draft 3 content angles",
    prompt: "Suggest three fresh content angles with @Inky.",
  },
  {
    id: "brand-voice",
    label: "Review brand voice & messaging",
    prompt: "Audit our brand voice and key messages with @Ollie.",
  },
]

export const PROJECT_STARTER_IDEAS: readonly StarterIdea[] = [
  {
    id: "campaign-priorities",
    label: "Review campaign priorities",
    prompt: "Summarize what we should focus on next with @Chief of Staff.",
  },
  {
    id: "post-visual-brief",
    label: "Draft a post & visual brief",
    prompt: "Draft a new social post and visual brief with @Inky.",
  },
  {
    id: "posting-schedule",
    label: "Suggest posting schedule",
    prompt: "Recommend the best posting schedule for this week with @Bea.",
  },
]

export function getStarterIdeas(isProjectScope: boolean): readonly StarterIdea[] {
  return isProjectScope ? PROJECT_STARTER_IDEAS : COMPANY_STARTER_IDEAS
}

export type BriefBodyProps = {
  org: Pick<Company, "slug" | "projects">
  project: string | null
  assistantName: string
  loaded: boolean
  tasks: readonly BriefTask[]
  snapshot: BriefSnapshot | null
  sourceOpen: boolean
  onToggleSource: () => void
  onFill: (text: string) => void
}

export function BriefBody({
  org,
  project,
  assistantName,
  loaded,
  tasks,
  snapshot,
  sourceOpen,
  onToggleSource,
  onFill,
}: BriefBodyProps) {
  const projectMap = useMemo(() => new Map(org.projects.map((p) => [p.id, p])), [org.projects])
  const visibleTasks = useMemo(
    () => (project ? [] : tasks.filter((t) => projectMap.has(t.workspace_id))),
    [project, tasks, projectMap],
  )
  const hasTasks = visibleTasks.length > 0
  const hasSnapshotActivity = (snapshot?.count ?? 0) > 0
  const date = snapshot ? new Date(snapshot.at) : new Date()
  const ideas = getStarterIdeas(Boolean(project))

  if (!loaded) {
    return (
      <div className="story">
        <LoadingState label="Loading today’s brief" size="compact" />
      </div>
    )
  }

  if (hasTasks || hasSnapshotActivity) {
    const topTasks = visibleTasks.slice(0, 3)
    const heading = hasTasks
      ? visibleTasks.length === 1
        ? "You have 1 task waiting for you today"
        : `You have ${visibleTasks.length} tasks waiting for you today`
      : `${snapshot!.count} ${snapshot!.label}`

    const subtitle = hasTasks
      ? hasSnapshotActivity
        ? `${snapshot!.count} ${snapshot!.label}.`
        : "Pick one below or ask your assistant to help prioritize."
      : "Review the latest updates or turn them into your next draft."

    const askPrompt = hasTasks
      ? `Help me prioritize my open tasks today with @Chief of Staff: ${topTasks
          .map((t) => t.title?.trim() || "Untitled task")
          .join("; ")}.`
      : `Help me review and act on today’s update (${snapshot!.count} ${snapshot!.label}) with @Chief of Staff.`

    return (
      <div className="story">
        <h3>{heading}</h3>
        <p>{subtitle}</p>
        {topTasks.length > 0 && (
          <ul className="brief-tasks" aria-label="Open tasks">
            {topTasks.map((task) => {
              const targetProject = projectMap.get(task.workspace_id)
              const href = targetProject
                ? `/${org.slug}/${targetProject.slug}?item=${encodeURIComponent(task.id)}#inbox`
                : `/${org.slug}?tasks=mine`
              return (
                <li key={task.id}>
                  <a href={href} className="brief-task-link">
                    <CheckCircle2 className="brief-task-icon" aria-hidden="true" />
                    <span className="brief-task-title">{task.title?.trim() || "Untitled task"}</span>
                    {targetProject && <span className="brief-task-project">{targetProject.name}</span>}
                  </a>
                </li>
              )
            })}
          </ul>
        )}
        <div className="follow">
          <button type="button" data-ask onClick={() => onFill(askPrompt)}>
            Prioritize today with {assistantName} <ArrowRight />
          </button>
          {visibleTasks.length > 3 && (
            <a className="brief-more-link" href={`/${org.slug}?tasks=mine`}>
              View all {visibleTasks.length} tasks
            </a>
          )}
          {snapshot && (
            <button type="button" data-source aria-expanded={sourceOpen} onClick={onToggleSource}>
              View source
            </button>
          )}
        </div>
        {sourceOpen && snapshot && (
          <p className="evidence">
            <a className="underline" href={snapshot.href}>
              {snapshot.source}
            </a>{" "}
            · Checked {date.toLocaleString()}
            {snapshot.last ? " · Latest addition " + new Date(snapshot.last).toLocaleString() : ""}. Source sync time
            unavailable.
          </p>
        )}
      </div>
    )
  }

  return (
    <div className="story">
      <h3>You’re all caught up for today</h3>
      <p>Nothing urgent on your plate — here are a few ideas to get moving:</p>
      <div className="brief-ideas" role="group" aria-label="Starter ideas">
        {ideas.map((idea) => (
          <button key={idea.id} type="button" className="brief-idea-btn" onClick={() => onFill(idea.prompt)}>
            <Sparkles className="brief-idea-spark" aria-hidden="true" />
            <span>{idea.label}</span>
            <ArrowRight className="brief-idea-arrow" aria-hidden="true" />
          </button>
        ))}
      </div>
    </div>
  )
}

export function Brief({ fill }: { fill: (text: string) => void }) {
  const { data, org, project, request } = useAssistant()!
  const assistantName = data?.profile?.name?.trim() || "Ikigai"
  const [folded, fold] = useState(false)
  const [sourceOpen, setSourceOpen] = useState(false)
  const [state, setState] = useState<{
    scope: string
    snapshot: BriefSnapshot | null
    tasks: BriefTask[]
  }>()

  const scopeKey = `${org.id}:${project ?? "org"}`

  useEffect(() => {
    let live = true
    const load = async () => {
      const briefPromise = request<BriefSnapshot | null>({ op: "brief", focus: "Creator" })
      const tasksPromise = !project ? request<BriefTask[]>({ op: "tasks" }) : Promise.resolve<BriefTask[]>([])
      const [briefRes, tasksRes] = await Promise.allSettled([briefPromise, tasksPromise])
      if (!live) return
      const snapshot = briefRes.status === "fulfilled" ? briefRes.value : null
      const tasks = tasksRes.status === "fulfilled" && Array.isArray(tasksRes.value) ? tasksRes.value : []
      setState({ scope: scopeKey, snapshot, tasks })
    }
    void load()
    const timer = setInterval(() => {
      if (!document.hidden) void load()
    }, 300000)
    return () => {
      live = false
      clearInterval(timer)
    }
  }, [request, project, scopeKey])

  const current = state?.scope === scopeKey ? state : null
  const snapshot = current?.snapshot ?? null
  const tasks = current?.tasks ?? []
  const date = snapshot ? new Date(snapshot.at) : new Date()

  return (
    <section className="daily">
      <div className="daily-top">
        <button type="button" className="daily-toggle" aria-expanded={!folded} onClick={() => fold(!folded)}>
          <Sun />
          Today’s brief{" "}
          <small>{date.toLocaleDateString(undefined, { month: "short", day: "numeric" })}</small>
          <ChevronDown />
        </button>
      </div>

      {!folded && (
        <BriefBody
          org={org}
          project={project}
          assistantName={assistantName}
          loaded={Boolean(current)}
          tasks={tasks}
          snapshot={snapshot}
          sourceOpen={sourceOpen}
          onToggleSource={() => setSourceOpen((open) => !open)}
          onFill={fill}
        />
      )}
    </section>
  )
}
