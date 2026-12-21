"use client"

import { LoadingState } from "../../ui/loading-state"
import * as React from "react"
import { getClient } from "@/lib/data/client"
import { refreshWebsiteAgent, type WebsiteAgentData } from "@/lib/data/website-agents"
import { LESSONS_PAGE_SIZE, readWebsiteLessons, writeWebsiteLesson, type Lesson, type LessonState } from "@/lib/data/website-lessons"
import type { WebsiteOperatorScope } from "@/lib/data/website-operator"
import { visitorLabel } from "@/lib/data/widget"
import { cn } from "@/lib/utils"
import { useInfiniteList } from "@/lib/use-infinite-list"
import { LoadMore } from "@/components/ui/load-more"
import { LESSON_BODY_LIMIT, LESSON_TITLE_LIMIT, lessonSourceHash, parseLessonSource } from "@/lib/website-agent/lesson-source"
import { useConversationSource } from "./conversation-source"
import { useWebsiteHash, websiteHash } from "./routes"
import { Btn, Card, Pill } from "./ui"

const TABS = [
  { state: "proposed", label: "Proposed", empty: "No proposed lessons yet.", tone: "warn" },
  { state: "applied", label: "Applied to draft", empty: "No lessons applied to a draft yet.", tone: "ok" },
  { state: "dismissed", label: "Dismissed", empty: "No dismissed lessons yet.", tone: "plain" },
] as const
const LINK = "rounded-sm text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-primary"

export function LessonsScreen({ data }: { data: WebsiteAgentData }) {
  if (data.error) return (
    <div className="flex flex-wrap items-center gap-2">
      <p role="alert" className="text-[13px] text-destructive">{data.error}</p>
      <Btn variant="secondary" onClick={() => void refreshWebsiteAgent()}>Retry</Btn>
    </div>
  )
  if (data.loading) return <LoadingState label="Loading lessons" size="compact" />
  const { live } = data
  if (!live?.site) return (
    <p role="status" className="text-[13px] text-muted-foreground">
      {data.empty ? "There is no website agent in this workspace." : "Lessons are available for a connected website."}
    </p>
  )
  const { workspaceId, agentId, agentName } = live.scope
  return (
    <SiteLessons key={`${workspaceId}:${agentId}:${live.site.id}`}
      scope={{ workspaceId, agentId, widgetId: live.site.id }} agentName={agentName} site={data.site.domain} />
  )
}

function SiteLessons({ scope, agentName, site }: { scope: WebsiteOperatorScope; agentName: string; site: string }) {
  const hash = useWebsiteHash()
  const source = parseLessonSource(hash, "lessons")
  const sourceRequested = hash.startsWith("#website-agents:lessons:")
  const sourceRead = useConversationSource(scope, source)
  const [state, setState] = React.useState<LessonState>("proposed")
  const { workspaceId, agentId, widgetId } = scope
  // Pages of 24 load as the list scrolls (shared infinite list); the newest page brings the counts and rights.
  const lessons = useInfiniteList<Lesson, number, Awaited<ReturnType<typeof readWebsiteLessons>> & { next?: number }>({
    key: JSON.stringify([workspaceId, agentId, widgetId, state]),
    enabled: Boolean(getClient()),
    errorMessage: "The site's lessons could not be loaded.",
    fetchPage: async (page = 0, signal) => {
      const client = getClient()
      if (!client) throw new Error("The site's lessons could not be loaded.")
      const result = await readWebsiteLessons(client, { workspaceId, agentId, widgetId }, state, page, signal)
      return { ...result, next: (page + 1) * LESSONS_PAGE_SIZE < result.total ? page + 1 : undefined }
    },
  })
  const data = lessons.loading ? undefined : lessons.last
  const items = lessons.items
  const [editing, setEditing] = React.useState<string>()
  const [busy, setBusy] = React.useState<string>()
  const inFlight = React.useRef(false)
  const [feedback, setFeedback] = React.useState<{ text: string; applied?: boolean }>()
  const [error, setError] = React.useState<{ text: string; conflict: boolean }>()
  const feedbackRef = React.useRef<HTMLParagraphElement>(null)
  const tab = TABS.find((tab) => tab.state === state)!

  React.useEffect(() => {
    if (feedback || error) feedbackRef.current?.focus({ preventScroll: true })
  }, [feedback, error])

  function selectState(next: LessonState) {
    setState(next)
    setEditing(undefined)
    setError(undefined)
  }

  function reloadLessons() {
    setError(undefined)
    setEditing(undefined)
    lessons.reload()
  }

  async function save(operation: Parameters<typeof writeWebsiteLesson>[2], message: string) {
    const client = getClient()
    if (!client || inFlight.current) return
    inFlight.current = true
    setBusy(operation.lessonId)
    setError(undefined)
    setFeedback(undefined)
    try {
      const reply = await writeWebsiteLesson(client, scope, operation)
      if (reply.error) {
        setError({ text: reply.error, conflict: reply.conflict })
        return
      }
      if (operation.action === "propose") {
        setState("proposed")
        if (window.location.hash === hash) window.location.hash = websiteHash("lessons")
      }
      setEditing(undefined)
      setFeedback({ text: message, applied: operation.action === "apply" })
      lessons.reload()
      if (operation.action === "apply") void refreshWebsiteAgent()
    } finally {
      setBusy(undefined)
      inFlight.current = false
    }
  }

  const compose = sourceRead.thread && source && data?.canWrite && !editing
  const sourceError = sourceRead.error ?? (sourceRequested && !source ? "This conversation link is invalid." : undefined)
  const canReview = data?.canWrite && !sourceRequested && state === "proposed"

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b text-[13.5px]">
        <div className="flex flex-wrap items-center gap-4" aria-label="Lesson status" role="group">
          {TABS.map(({ state, label }) => (
            <button type="button" key={state} aria-pressed={state === tab.state} disabled={Boolean(busy)}
              onClick={() => selectState(state)}
              className={cn("flex items-center gap-1.5 border-b-2 px-0.5 pb-2 focus-visible:outline-2 focus-visible:outline-primary",
                state === tab.state ? "border-foreground font-medium text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}>
              {label}
              {state === "proposed" && data && (
                <span className="rounded-full bg-warning-soft px-1.5 text-[11px] font-semibold text-warning">{data.proposedCount}</span>
              )}
            </button>
          ))}
        </div>
        <span className="ml-auto max-w-full truncate rounded-lg border px-2 py-[3px] text-[12.5px] text-muted-foreground" title={site}>{site}</span>
        <a className={cn(LINK, "pb-1 text-[12.5px]")} href={websiteHash("conversations")}>Open inbox</a>
      </div>

      {(feedback || error) && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-card px-3 py-2 text-[13px]">
          <p ref={feedbackRef} role={error ? "alert" : "status"} tabIndex={-1}
            className={cn("rounded-sm focus-visible:outline-2 focus-visible:outline-primary", error && "text-destructive")}>
            {error?.text ?? feedback?.text}
          </p>
          {error?.conflict && <Btn variant="secondary" onClick={reloadLessons}>Reload lessons</Btn>}
          {feedback?.applied && <a className={LINK} href={websiteHash("brain")}>View Brain</a>}
        </div>
      )}

      {sourceError && (
        <div className="flex flex-wrap items-center gap-2">
          <p role="alert" className="text-[13px] text-destructive">{sourceError}</p>
          {source && sourceRead.reload && <Btn variant="secondary" onClick={sourceRead.reload}>Retry source</Btn>}
          <a className={cn(LINK, "text-[13px]")} href={websiteHash("lessons")}>Back to lessons</a>
        </div>
      )}
      {source && !sourceError && !sourceRead.thread && <LoadingState label="Loading conversation source" size="compact" />}
      {sourceRead.thread && data && !data.canWrite && <p role="alert" className="text-[13px] text-destructive">Your workspace role cannot propose lessons.</p>}
      {compose && sourceRead.thread && source && (
        <Card className="w-full max-w-xl gap-3 p-3.5">
          <h2 className="text-[13.5px] font-semibold">Propose a lesson</h2>
          <a className={cn(LINK, "w-fit max-w-full wrap-anywhere text-[12.5px]")}
            href={lessonSourceHash("conversations", source)}>View source conversation · {visitorLabel(sourceRead.thread)}</a>
          <LessonForm key={source.conversationId} busy={Boolean(busy)} label="Propose lesson"
            cancel={<a className={LINK} href={lessonSourceHash("conversations", source)}>Cancel</a>}
            onSave={(lessonId, title, body) => save({ lessonId, title, body, action: "propose", conversationId: source.conversationId }, "Lesson proposed.")} />
        </Card>
      )}

      {lessons.loading && !lessons.error && <LoadingState label="Loading lessons" size="compact" />}
      {lessons.error && (
        <div className="flex flex-wrap items-center gap-2">
          <p role="alert" className="text-[13px] text-destructive">{lessons.error}</p>
          <Btn variant="secondary" onClick={reloadLessons}>Retry lessons</Btn>
        </div>
      )}
      {data && items.length === 0 && <p role="status" className="text-[13px] text-muted-foreground">{tab.empty}</p>}
      {data && (
        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:grid-cols-3">
          {items.map((lesson) => (
            <Card key={lesson.id} className="min-w-0 gap-2 p-3.5">
              <div className="flex flex-wrap justify-between gap-1.5">
                <Pill tone={tab.tone}>{tab.label}</Pill>
                <time dateTime={lesson.created_at} className="text-[11.5px] text-faint">
                  {new Date(lesson.created_at).toLocaleDateString(undefined, { dateStyle: "medium" })}
                </time>
              </div>
              {editing === lesson.id ? (
                <LessonForm lesson={lesson} busy={Boolean(busy)} label="Save changes"
                  cancel={<button type="button" className={LINK} onClick={() => setEditing(undefined)}>Cancel</button>}
                  onSave={(lessonId, title, body) => save({ lessonId, title, body, action: "edit", lessonRevision: lesson.revision }, "Lesson updated.")} />
              ) : (
                <>
                  <h2 className="wrap-anywhere text-[13.5px] font-semibold">{lesson.title}</h2>
                  <p className="rounded-lg bg-background px-2 py-2 text-[12px] leading-[1.5] wrap-anywhere whitespace-pre-wrap">{lesson.body}</p>
                </>
              )}
              <a className={cn(LINK, "w-fit text-[12px]")} href={lessonSourceHash("conversations", { widgetId, conversationId: lesson.conversation_id })}>View source conversation</a>
              <p className="wrap-anywhere text-[11.5px] text-faint">{lesson.author_name} · {agentName}</p>
              {canReview && !editing && (
                <div className="mt-auto flex flex-wrap gap-1.5 pt-1">
                  <Btn className="h-[30px] px-3 text-[13px]" disabled={Boolean(busy) || error?.conflict} onClick={() => void save({
                    action: "apply", lessonId: lesson.id, lessonRevision: lesson.revision, ...data.base,
                  }, "Lesson applied to the draft.")}>Apply to draft</Btn>
                  {lesson.author_id === data.userId && (
                    <Btn variant="secondary" disabled={Boolean(busy) || error?.conflict} onClick={() => setEditing(lesson.id)}>Edit</Btn>
                  )}
                  <Btn variant="secondary" disabled={Boolean(busy) || error?.conflict} onClick={() => void save({
                    action: "dismiss", lessonId: lesson.id, lessonRevision: lesson.revision,
                  }, "Lesson dismissed.")}>Dismiss</Btn>
                </div>
              )}
            </Card>
          ))}
        </div>
      )}
      {data && <LoadMore list={lessons.control} noun="lessons" />}
    </>
  )
}

function LessonForm({ lesson, label, busy, cancel, onSave }: {
  lesson?: Lesson
  label: string
  busy: boolean
  cancel: React.ReactNode
  onSave: (id: string, title: string, body: string) => Promise<void>
}) {
  const [title, setTitle] = React.useState(lesson?.title ?? "")
  const [body, setBody] = React.useState(lesson?.body ?? "")
  const fieldId = React.useId()
  const first = React.useRef<HTMLInputElement>(null)
  const retry = React.useRef<{ id: string; title: string; body: string }>(undefined)
  React.useEffect(() => { first.current?.focus() }, [])
  return (
    <form className="space-y-2.5" onSubmit={(event) => {
      event.preventDefault()
      const text = { title: title.trim(), body: body.trim() }
      if (!text.title || !text.body || busy) return
      if (retry.current?.title !== text.title || retry.current?.body !== text.body) {
        retry.current = { id: lesson?.id ?? crypto.randomUUID(), ...text }
      }
      void onSave(retry.current.id, text.title, text.body)
    }}>
      <div className="space-y-1 text-[12.5px]">
        <label htmlFor={`${fieldId}-title`}>Title</label>
        <input id={`${fieldId}-title`} ref={first} required value={title} onChange={(event) => setTitle(event.target.value)} maxLength={LESSON_TITLE_LIMIT}
          className="block w-full rounded-lg border bg-background px-2.5 py-1.5 focus-visible:outline-2 focus-visible:outline-primary" />
      </div>
      <div className="space-y-1 text-[12.5px]">
        <label htmlFor={`${fieldId}-body`}>Lesson</label>
        <textarea id={`${fieldId}-body`} required value={body} onChange={(event) => setBody(event.target.value)} maxLength={LESSON_BODY_LIMIT}
          rows={4} className="block w-full rounded-lg border bg-background px-2.5 py-1.5 focus-visible:outline-2 focus-visible:outline-primary" />
      </div>
      <p className="text-[12px] text-muted-foreground">Write the guidance you want the agent to follow. Up to {LESSON_BODY_LIMIT.toLocaleString()} characters.</p>
      <div className="flex items-center gap-3 text-[13px]">
        <Btn type="submit" disabled={busy || !title.trim() || !body.trim()}>{label}</Btn>
        {cancel}
      </div>
    </form>
  )
}
