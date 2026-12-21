"use client"

// The document column: one knowledge item as a clean page. The title is a
// large field, the body reads as rendered markdown and turns into the editor
// in place on click. Edits autosave to the draft; a new item is added with
// "Add to draft" (Ctrl/⌘+S works for both).

import { LoadingState } from "../../../ui/loading-state"
import * as React from "react"
import { CheckIcon, ChevronDownIcon, Maximize2Icon, Minimize2Icon, PlusIcon, RotateCcwIcon, Trash2Icon, XIcon } from "lucide-react"
import { cn } from "@/lib/utils"
import type { KnowledgeInput, KnowledgeItem, KnowledgeKind } from "@/lib/website-agent/knowledge/types"
import { KNOWLEDGE_LIMITS } from "@/lib/website-agent/knowledge/types"
import { PanelSection } from "../shell/panel-section"
import { Skeleton, SkeletonText } from "../shell/skeleton"
import { KnowledgeRequestError } from "./api"
import type { CategoriesData } from "./categories"
import {
  KIND_SINGULAR, addQuestion, categoryNameProblem, inputProblem, metaLine, sameInput, statusChip,
} from "./logic"
import { MarkdownView } from "./markdown-view"
import type { KnowledgeData } from "./use-knowledge"
import { StatusPill } from "./status-pill"
import { SelectMenu } from "@/components/ui/select-menu"

const MarkdownEditor = React.lazy(() => import("./markdown-editor"))

export type DocTarget =
  | { type: "item"; id: string }
  | { type: "new"; kind: KnowledgeKind; question?: string; said?: string; key: number }

type SaveState =
  | { kind: "saved" }
  | { kind: "pending" }
  | { kind: "saving" }
  | { kind: "invalid"; message: string }
  | { kind: "error"; message: string }

type Conflict = { mine: KnowledgeInput; removed: boolean }

const AUTOSAVE_MS = 900

const toInput = (item: KnowledgeItem): KnowledgeInput => ({ kind: item.kind, title: item.title, body: item.body, questions: item.questions })

export const BTN = "inline-flex min-h-11 items-center justify-center gap-2 rounded-[10px] px-4 text-[14px] font-medium whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50"
export const PRIMARY = "border border-primary bg-primary text-white hover:bg-primary-hover"
export const SECONDARY = "border border-border-strong bg-card text-foreground hover:border-foreground/40"

/** Ctrl/⌘+S while this document is open. */
function useSaveShortcut(onSave: () => void) {
  const save = React.useEffectEvent(onSave)
  React.useEffect(() => {
    const listener = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === "s") {
        event.preventDefault()
        save()
      }
    }
    window.addEventListener("keydown", listener)
    return () => window.removeEventListener("keydown", listener)
  }, [])
}

/** The empty or loading document column. */
export function DocPlaceholder({ loading, hasItems, canWrite, onAdd, onImport }: {
  loading: boolean
  hasItems: boolean
  canWrite: boolean
  onAdd: () => void
  onImport: () => void
}) {
  return (
    <PanelSection title="Document" bodyClassName="p-0">
      {loading ? (
        <div role="status" aria-label="Loading knowledge" className="mx-auto flex max-w-[720px] flex-col gap-4 px-8 py-8">
          <Skeleton height={14} width={120} />
          <Skeleton height={30} width="70%" />
          <SkeletonText lines={6} lineHeight={15} gap={12} className="mt-4" />
        </div>
      ) : (
        <div className="mx-auto flex h-full max-w-[460px] flex-col items-center justify-center gap-3 px-6 py-10 text-center">
          <h3 className="m-0 text-[16px] font-semibold">{hasItems ? "Pick something to read or edit" : "Teach your assistant what you know"}</h3>
          <p className="m-0 text-[13.5px] text-muted-foreground">
            {hasItems
              ? "Choose an item on the left. Changes save to the draft; visitors see them after you publish."
              : "Add questions customers ask, your products and prices, and your policies, or import a document you already have."}
          </p>
          {canWrite && (
            <div className="mt-2 flex flex-wrap justify-center gap-2">
              <button type="button" onClick={onAdd} className={cn(BTN, PRIMARY)}><PlusIcon className="size-4" aria-hidden />Add a question and answer</button>
              <button type="button" onClick={onImport} className={cn(BTN, SECONDARY)}>Import a file</button>
            </div>
          )}
        </div>
      )}
    </PanelSection>
  )
}

/**
 * One item, or a new one. `item` is the list's copy (optimistic); the
 * document keeps its own fields while the person types.
 */
export function KnowledgeDoc({ target, item, data, categories, defaultCategory, canWrite, canAddTest, fullscreen, onFullscreen, onCreated, onCancelNew, onDeleted, onAddTest }: {
  target: DocTarget
  item: KnowledgeItem | undefined
  data: KnowledgeData
  categories: CategoriesData
  /** A new item's category to start with (the one the list is filtered to). */
  defaultCategory?: string | null
  canWrite: boolean
  /** The editor fills the whole workspace (list and practice chat hidden). */
  fullscreen: boolean
  onFullscreen: (on: boolean) => void
  /** A short message with an optional Undo (the screen's toast). */
  /** The owner-test API is reachable (a website is connected). */
  canAddTest: boolean
  onCreated: (id: string, note: string) => void
  onCancelNew: () => void
  onDeleted: (item: KnowledgeItem) => void
  onAddTest: (question: string, answer: string) => Promise<string | null>
}) {
  const isNew = target.type === "new"
  const initial: KnowledgeInput = isNew
    ? { kind: target.kind, title: target.question ?? "", body: "", questions: [] }
    : item ? toInput(item) : { kind: "faq", title: "", body: "", questions: [] }
  const [input, setInputState] = React.useState<KnowledgeInput>(initial)
  const baseline = React.useRef<KnowledgeInput>(initial)
  // What the person sees now, readable from async saves (kept in step by setInput).
  const latest = React.useRef(initial)
  const setInput = (next: KnowledgeInput) => {
    latest.current = next
    setInputState(next)
  }
  const [save, setSave] = React.useState<SaveState>({ kind: "saved" })
  const [conflict, setConflict] = React.useState<Conflict | null>(null)
  const [editorKey, setEditorKey] = React.useState(0)
  const [editing, setEditing] = React.useState<false | "end" | { x: number; y: number }>(isNew ? "end" : false)
  const [creating, setCreating] = React.useState(false)
  const [asTest, setAsTest] = React.useState(true)
  const [busy, setBusy] = React.useState(false)
  const [actionError, setActionError] = React.useState("")
  /** A new item's category until it is added (an existing item's lives on the item). */
  const [newCategory, setNewCategory] = React.useState<string | null>(defaultCategory ?? null)
  const mounted = React.useRef(true)
  React.useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
  const timer = React.useRef<ReturnType<typeof setTimeout>>(undefined)
  const inflight = React.useRef(false)
  const again = React.useRef(false)

  const deleted = item?.status === "deleted"
  const pending = !!item?.id.startsWith("pending:")
  const editable = canWrite && !deleted && !pending && !creating
  const id = item?.id

  // Someone else's change (or a restore) reached the list while nothing is unsaved here: show it.
  const revisionId = item?.revision_id
  const showServerCopy = React.useEffectEvent(() => {
    if (isNew || !item || pending) return
    if (!sameInput(latest.current, baseline.current)) return
    const next = toInput(item)
    if (sameInput(next, baseline.current)) return
    baseline.current = next
    setInput(next)
    setEditorKey((key) => key + 1)
  })
  React.useEffect(() => { showServerCopy() }, [revisionId])

  const flush = async (): Promise<void> => {
    clearTimeout(timer.current)
    if (isNew || !id || pending) return
    if (inflight.current) {
      again.current = true
      return
    }
    const snapshot = latest.current
    if (sameInput(snapshot, baseline.current)) {
      setSave({ kind: "saved" })
      return
    }
    const problem = inputProblem(snapshot)
    if (problem) {
      setSave({ kind: "invalid", message: problem })
      return
    }
    inflight.current = true
    setSave({ kind: "saving" })
    try {
      await data.update(id, snapshot)
      baseline.current = snapshot
      setSave(sameInput(latest.current, snapshot) ? { kind: "saved" } : { kind: "pending" })
      if (!sameInput(latest.current, snapshot)) again.current = true
    } catch (failure) {
      if (failure instanceof KnowledgeRequestError && failure.code === "draft_conflict") {
        const fresh = failure.state?.items.find((entry) => entry.id === id)
        const mine = latest.current
        setConflict({ mine, removed: !fresh || fresh.status === "deleted" })
        const next = fresh ? toInput(fresh) : baseline.current
        baseline.current = next
        setInput(next)
        setEditorKey((key) => key + 1)
        setSave({ kind: "saved" })
      } else {
        setSave({ kind: "error", message: failure instanceof Error ? failure.message : "The change could not be saved." })
      }
    } finally {
      inflight.current = false
      if (again.current) {
        again.current = false
        void flush()
      }
    }
  }

  // Debounced autosave of an existing item.
  const schedule = React.useEffectEvent(() => {
    clearTimeout(timer.current)
    timer.current = setTimeout(() => void flush(), AUTOSAVE_MS)
  })
  React.useEffect(() => {
    if (isNew || !editable || sameInput(input, baseline.current)) return
    schedule()
  }, [input, isNew, editable])

  // Leaving the item (or the tab) saves what is left.
  const flushOnLeave = React.useEffectEvent(() => {
    if (!sameInput(latest.current, baseline.current)) void flush()
  })
  React.useEffect(() => () => flushOnLeave(), [])
  React.useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (!isNew && !sameInput(latest.current, baseline.current)) event.preventDefault()
    }
    window.addEventListener("beforeunload", warn)
    return () => window.removeEventListener("beforeunload", warn)
  }, [isNew])

  const create = async () => {
    const problem = inputProblem(input)
    if (problem) {
      setSave({ kind: "invalid", message: problem })
      return
    }
    setCreating(true)
    setSave({ kind: "saving" })
    try {
      const created = await data.create(input, `pending:${Date.now()}`)
      let note = "Added to the draft."
      if (newCategory) {
        await data.file(created.id, newCategory).catch(() => { note = "Added to the draft. It could not be filed under the category; pick it again." })
      }
      if (input.kind === "faq" && asTest && canAddTest) {
        const testError = await onAddTest(input.title, input.body)
        note = testError ? `Added to the draft. The test was not added: ${testError}` : "Added to the draft and to your tests."
      }
      onCreated(created.id, note)
    } catch (failure) {
      setCreating(false)
      setSave({ kind: "error", message: failure instanceof Error ? failure.message : "The item could not be added." })
    }
  }

  useSaveShortcut(() => {
    if (isNew) void create()
    else void flush()
  })

  const run = async (action: () => Promise<void>) => {
    setBusy(true)
    setActionError("")
    try {
      await action()
    } catch (failure) {
      setActionError(failure instanceof Error ? failure.message : "That did not work. Try again.")
    } finally {
      setBusy(false)
    }
  }

  const remove = () => item && run(async () => {
    clearTimeout(timer.current)
    const snapshot = { ...item, ...latest.current }
    await data.remove(item.id)
    onDeleted(snapshot)
  })

  const restore = () => item && run(async () => {
    clearTimeout(timer.current)
    await data.restore(item.id)
    setSave({ kind: "saved" })
  })

  const set = (patch: Partial<KnowledgeInput>) => {
    const next = { ...latest.current, ...patch }
    setInput(next)
    if (isNew) return
    const clean = sameInput(next, baseline.current)
    setSave((current) => current.kind === "saving" ? current : clean ? { kind: "saved" } : { kind: "pending" })
  }

  const categoryId = isNew ? newCategory : item?.category_id && categories.known.has(item.category_id) ? item.category_id : null
  const changeCategory = async (next: string | null) => {
    if (isNew) { setNewCategory(next); return }
    if (!item || next === categoryId) return
    try {
      await data.file(item.id, next)
    } catch (failure) {
      setActionError(failure instanceof Error ? failure.message : "The category could not be changed.")
    }
  }

  const chip = item && !isNew ? statusChip(item.status) : null
  const faq = input.kind === "faq"
  const heading = isNew ? `New ${input.kind === "faq" ? "Q&A" : KIND_SINGULAR[input.kind].toLowerCase()}` : deleted ? "Deleted knowledge" : canWrite ? "Edit knowledge" : "Knowledge"

  return (
    <PanelSection
      title={<span className="flex items-center gap-2">{heading}{chip && <StatusPill chip={chip} />}</span>}
      actions={(
        <>
          {!isNew && editable && <SaveStatus state={save} published={item?.status === "unchanged"} onRetry={() => void flush()} />}
          {/* A mouse press must not take focus: the caret stays where the writer left it. */}
          <button type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => onFullscreen(!fullscreen)} aria-pressed={fullscreen}
            aria-label={fullscreen ? "Exit full screen" : "Edit in full screen"} title={fullscreen ? "Exit full screen (Esc)" : "Edit in full screen"}
            className="grid size-8 place-items-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary">
            {fullscreen ? <Minimize2Icon className="size-4" aria-hidden /> : <Maximize2Icon className="size-4" aria-hidden />}
          </button>
        </>
      )}
      bodyClassName="p-0"
      footer={(isNew || editable || deleted || item?.status === "edited") ? (
        <div className="flex flex-wrap items-center gap-2">
          {isNew ? (
            <>
              {faq && canAddTest && (
                <label className="mr-auto flex min-h-11 cursor-pointer items-center gap-2.5 text-[13.5px]">
                  <input type="checkbox" checked={asTest} onChange={(event) => setAsTest(event.target.checked)} className="size-4 accent-[#2563EB]" />
                  <span>
                    <span className="block font-medium">Also add as a test</span>
                    <span className="block text-[12px] text-muted-foreground">Tests ask this again later, so a wrong answer is caught.</span>
                  </span>
                </label>
              )}
              {!(faq && canAddTest) && <span className="mr-auto" />}
              <button type="button" onClick={onCancelNew} disabled={creating} className={cn(BTN, SECONDARY)}>Cancel</button>
              <button type="button" onClick={() => void create()} disabled={creating} className={cn(BTN, PRIMARY)}>
                {creating ? "Adding…" : "Add to draft"}
              </button>
            </>
          ) : deleted ? (
            <>
              <p className="m-0 mr-auto text-[13px] text-muted-foreground">Removed from the draft. Visitors still see it until you publish.</p>
              {canWrite && <button type="button" disabled={busy} onClick={() => void restore()} className={cn(BTN, SECONDARY)}><RotateCcwIcon className="size-4" aria-hidden />Restore</button>}
            </>
          ) : (
            <>
              {editable && <button type="button" disabled={busy} onClick={() => void remove()} className={cn(BTN, "border border-[#F1C9C9] bg-card text-destructive hover:bg-danger-soft")}>
                <Trash2Icon className="size-4" aria-hidden />Delete
              </button>}
              <span className="flex-1" />
              {item?.status === "edited" && canWrite && (
                <button type="button" disabled={busy} onClick={() => void restore()} title="Go back to the text visitors see now" className={cn(BTN, SECONDARY)}>
                  <RotateCcwIcon className="size-4" aria-hidden />Undo all edits
                </button>
              )}
            </>
          )}
          {actionError && <p role="alert" className="m-0 basis-full text-[12.5px] text-destructive">{actionError}</p>}
          {isNew && (save.kind === "invalid" || save.kind === "error") && <p role="alert" className="m-0 basis-full text-[12.5px] text-destructive">{save.message}</p>}
        </div>
      ) : undefined}
    >
      <article className="mx-auto flex w-full max-w-[760px] flex-col px-5 py-5 sm:px-8 sm:py-6">
        {conflict && (
          <ConflictNotice
            conflict={conflict}
            onUseMine={() => {
              if (conflict.removed) {
                void data.create(conflict.mine, `pending:${Date.now()}`).then((created) => onCreated(created.id, "Added again as a new item."))
                  .catch((failure) => setActionError(failure instanceof Error ? failure.message : "Could not add it."))
              } else {
                setInput(conflict.mine)
                setEditorKey((key) => key + 1)
              }
              setConflict(null)
            }}
            onDismiss={() => setConflict(null)}
          />
        )}

        {/* The category in one row of fixed height, so nothing below moves when it changes. The type is set by how the item was added. */}
        <Details
          categoryId={categoryId}
          categories={categories}
          onCategory={(next) => void changeCategory(next)}
          readOnly={!(editable || isNew)}
          canAddCategory={canWrite}
        />

        <label className="m-0 text-[12.5px] font-medium text-muted-foreground" htmlFor="knowledge-title">{faq ? "Customer question" : "Title"}</label>
        <TitleField
          id="knowledge-title"
          value={input.title}
          readOnly={!editable}
          autoFocus={isNew && !input.title}
          placeholder={faq ? "What does the customer ask?" : "Untitled"}
          onChange={(title) => set({ title })}
        />

        {item && !isNew && <p className="m-0 mt-2 text-[12.5px] text-muted-foreground">{metaLine(item)}</p>}

        {target.type === "new" && target.said && (
          <div className="mt-5 rounded-xl border bg-muted/60 px-4 py-3">
            <p className="m-0 text-[12px] font-semibold tracking-wide text-muted-foreground uppercase">What it said</p>
            <p className="m-0 mt-1 text-[13.5px] whitespace-pre-wrap text-muted-foreground">{target.said}</p>
            <p className="m-0 mt-1.5 text-[12px] text-muted-foreground">For reference only. Write the answer it should give below.</p>
          </div>
        )}

        <div className="mt-5 border-t pt-1">
          <p className="m-0 mt-3 text-[12.5px] font-medium text-muted-foreground">{faq ? "Answer" : "What the assistant should know"}</p>
          {editing && editable ? (
            <React.Suspense fallback={<EditorFallback body={input.body} />}>
              <MarkdownEditor
                key={editorKey}
                value={input.body}
                focusAt={isNew && !input.title ? undefined : editing}
                label={faq ? "Answer" : "Text"}
                placeholder={faq ? "Write the answer the assistant should give…" : "Write what the assistant should know…"}
                onChange={(body) => set({ body })}
              />
            </React.Suspense>
          ) : (
            <>
              <div className="flex min-h-10 items-center border-b text-[12.5px] text-muted-foreground">
                {editable ? (
                  <button type="button" onClick={() => setEditing("end")} className="rounded-md px-1 py-1 font-medium text-primary hover:underline focus-visible:outline-2 focus-visible:outline-primary">
                    Edit text
                  </button>
                ) : <span>{deleted ? "This is the text visitors still see." : "You can read this knowledge but not change it."}</span>}
                {editable && <span className="ml-1">or click anywhere in the text</span>}
              </div>
              <div
                onClick={(event) => {
                  if (!editable || (event.target as HTMLElement).closest("a")) return
                  setEditing({ x: event.clientX, y: event.clientY })
                }}
                className={cn("min-h-[220px] pt-3", editable && "cursor-text")}
              >
                {input.body.trim()
                  ? <MarkdownView markdown={input.body} />
                  : <p className="m-0 text-[15px] text-faint">Nothing written yet.</p>}
              </div>
            </>
          )}
        </div>
        <QuestionsSection
          questions={input.questions ?? []}
          readOnly={!editable && !isNew}
          startOpen={faq && isNew}
          onChange={(questions) => set({ questions })}
        />
        {!isNew && save.kind === "invalid" && <p role="alert" className="m-0 mt-3 text-[12.5px] text-destructive">{save.message} Not saved yet.</p>}
      </article>
    </PanelSection>
  )
}

function EditorFallback({ body }: { body: string }) {
  return (
    <>
      <LoadingState label="Loading editor" size="compact" />
      <div className="min-h-[220px] pt-3">{body.trim() ? <MarkdownView markdown={body} /> : null}</div>
    </>
  )
}

/** `published`: the saved text is the live text (no draft change for this item), so "Published", not "Saved to draft". */
function SaveStatus({ state, published, onRetry }: { state: SaveState; published: boolean; onRetry: () => void }) {
  return (
    <span aria-live="polite" className="flex min-w-[118px] items-center justify-end gap-1.5 text-[12.5px] text-muted-foreground">
      {state.kind === "saved" && <><CheckIcon className="size-3.5 text-success" aria-hidden />{published ? "Published" : "Saved to draft"}</>}
      {state.kind === "pending" && "Unsaved changes"}
      {state.kind === "saving" && "Saving…"}
      {state.kind === "invalid" && <span className="text-warning">Not saved yet</span>}
      {state.kind === "error" && (
        <>
          <span className="text-destructive" title={state.message}>Couldn&apos;t save</span>
          <button type="button" onClick={onRetry} className="rounded px-1 font-medium text-primary hover:underline focus-visible:outline-2 focus-visible:outline-primary">Retry</button>
        </>
      )}
    </span>
  )
}

function ConflictNotice({ conflict, onUseMine, onDismiss }: { conflict: Conflict; onUseMine: () => void; onDismiss: () => void }) {
  return (
    <div role="alert" className="mb-5 rounded-xl border border-[#F3D9A4] bg-[#FFFBEB] px-4 py-3 text-[13.5px] text-[#7A3A0A]">
      <p className="m-0 font-semibold">Someone else changed the knowledge while you were editing</p>
      <p className="m-0 mt-1">
        {conflict.removed
          ? "This item was removed in the meantime. Your text is kept below; you can add it again as a new item."
          : "The latest version is shown now. Your text was not saved, but it is kept below so nothing is lost."}
      </p>
      <details className="mt-2">
        <summary className="cursor-pointer font-medium">Show your unsaved text</summary>
        <div className="mt-2 max-h-48 overflow-auto rounded-lg border border-[#F3D9A4] bg-card p-3 text-foreground">
          <p className="m-0 font-semibold">{conflict.mine.title}</p>
          <pre className="m-0 mt-1 font-sans text-[13px] whitespace-pre-wrap">{conflict.mine.body}</pre>
        </div>
      </details>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" onClick={onUseMine} className={cn(BTN, PRIMARY, "min-h-9 px-3 text-[13px]")}>
          {conflict.removed ? "Add my text as a new item" : "Use my text instead"}
        </button>
        <button type="button" onClick={() => void navigator.clipboard?.writeText(`${conflict.mine.title}\n\n${conflict.mine.body}`)} className={cn(BTN, SECONDARY, "min-h-9 px-3 text-[13px]")}>
          Copy my text
        </button>
        <button type="button" onClick={onDismiss} className={cn(BTN, "min-h-9 px-3 text-[13px] text-[#7A3A0A] hover:bg-[#FEF3C7]")}>Keep the latest</button>
      </div>
    </div>
  )
}

/** A document-style title: large, borderless, grows with its text. */
function TitleField({ id, value, onChange, readOnly, placeholder, autoFocus }: {
  id: string
  value: string
  onChange: (value: string) => void
  readOnly: boolean
  placeholder: string
  autoFocus?: boolean
}) {
  const ref = React.useRef<HTMLTextAreaElement>(null)
  React.useLayoutEffect(() => {
    const element = ref.current
    if (!element) return
    const fit = () => {
      element.style.height = "0px"
      element.style.height = `${element.scrollHeight}px`
    }
    fit()
    // Again when the column is resized or shown (a stacked tab starts hidden).
    let width = element.clientWidth
    const observer = new ResizeObserver(() => {
      if (element.clientWidth === width) return
      width = element.clientWidth
      fit()
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [value])
  return (
    <textarea
      ref={ref}
      id={id}
      rows={1}
      value={value}
      readOnly={readOnly}
      autoFocus={autoFocus}
      maxLength={KNOWLEDGE_LIMITS.title}
      placeholder={placeholder}
      onChange={(event) => onChange(event.target.value.replace(/\n/g, " "))}
      onKeyDown={(event) => { if (event.key === "Enter") event.preventDefault() }}
      className="m-0 mt-0.5 w-full resize-none overflow-hidden border-0 bg-transparent p-0 text-[22px] leading-[30px] font-semibold text-foreground outline-none placeholder:text-faint"
    />
  )
}

/** How many "Other ways to ask" chips show before "+N more", so the answer stays in view. */
const QUESTIONS_SHOWN = 3

/** Other ways visitors ask the same question, as removable chips. */
function QuestionChips({ questions, onChange, readOnly }: { questions: string[]; onChange: (questions: string[]) => void; readOnly: boolean }) {
  const [draft, setDraft] = React.useState("")
  const [adding, setAdding] = React.useState(false)
  const [expanded, setExpanded] = React.useState(false)
  const listId = React.useId()
  const hidden = questions.length - QUESTIONS_SHOWN
  const shown = expanded || hidden <= 0 ? questions : questions.slice(0, QUESTIONS_SHOWN)
  const add = () => {
    onChange(addQuestion(questions, draft))
    setDraft("")
  }
  return (
    <div>
      <ul id={listId} className="m-0 flex list-none flex-wrap gap-1.5 p-0">
        {shown.map((question) => (
          <li key={question} className="inline-flex max-w-full items-center gap-1 rounded-full border bg-muted/60 py-1 pr-1 pl-3 text-[13px]">
            <span className="truncate">{question}</span>
            {!readOnly && (
              <button type="button" aria-label={`Remove “${question}”`} onClick={() => onChange(questions.filter((q) => q !== question))}
                className="grid size-6 place-items-center rounded-full text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary">
                <XIcon className="size-3.5" aria-hidden />
              </button>
            )}
          </li>
        ))}
        {hidden > 0 && (
          <li>
            <button type="button" aria-expanded={expanded} aria-controls={listId} onClick={() => setExpanded(!expanded)}
              className="inline-flex h-8 items-center rounded-full px-2.5 text-[13px] font-medium text-primary hover:bg-primary-soft focus-visible:outline-2 focus-visible:outline-primary">
              {expanded ? "Show fewer" : `+${hidden} more`}
            </button>
          </li>
        )}
        {!readOnly && (
          <li>
            {adding ? (
              <input
                autoFocus
                value={draft}
                maxLength={KNOWLEDGE_LIMITS.question}
                aria-label="Another way to ask"
                placeholder="Type and press Enter"
                onChange={(event) => setDraft(event.target.value)}
                onBlur={() => { if (draft.trim()) add(); setAdding(false) }}
                onKeyDown={(event) => {
                  if (event.key === "Enter") { event.preventDefault(); add() }
                  if (event.key === "Escape") { setDraft(""); setAdding(false) }
                }}
                className="h-8 w-[220px] rounded-full border border-primary px-3 text-[13px] outline-none"
              />
            ) : (
              <button type="button" onClick={() => setAdding(true)}
                className="inline-flex h-8 items-center gap-1 rounded-full border border-dashed border-border-strong px-3 text-[13px] font-medium text-primary hover:bg-primary-soft focus-visible:outline-2 focus-visible:outline-primary">
                <PlusIcon className="size-3.5" aria-hidden />Add
              </button>
            )}
          </li>
        )}
      </ul>
    </div>
  )
}

/**
 * "Other ways to ask", under the text and folded by default, so the text never
 * moves when the type changes. Kept for every type: retrieval matches them
 * for every item (weighted above the title), not only for Q&A.
 */
function QuestionsSection({ questions, readOnly, startOpen, onChange }: {
  questions: string[]
  readOnly: boolean
  startOpen: boolean
  onChange: (questions: string[]) => void
}) {
  const [open, setOpen] = React.useState(startOpen)
  const panelId = React.useId()
  const panel = React.useRef<HTMLDivElement>(null)
  // Opening near the bottom of the panel: bring the chips into view instead of leaving them under the footer.
  const opened = React.useRef(false)
  React.useEffect(() => {
    if (open && opened.current) panel.current?.scrollIntoView({ block: "nearest" })
    opened.current = true
  }, [open])
  if (readOnly && !questions.length) return null
  return (
    <section className="mt-6 border-t pt-2">
      <button type="button" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen(!open)}
        className="flex min-h-10 w-full items-center gap-2 rounded-md text-left text-[12.5px] font-medium text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary">
        <ChevronDownIcon className={cn("size-4 transition-transform motion-reduce:transition-none", !open && "-rotate-90")} aria-hidden />
        Other ways to ask
        <span className="rounded-full bg-muted px-1.5 text-[11.5px] tabular-nums">{questions.length}</span>
      </button>
      {open && (
        <div id={panelId} ref={panel} className="pb-1 pl-6">
          <p className="m-0 mb-2 text-[12px] text-muted-foreground">Other words visitors might use for the same thing. The assistant uses them to find this item, whatever its type.</p>
          <QuestionChips questions={questions} readOnly={readOnly} onChange={onChange} />
        </div>
      )}
    </section>
  )
}

/** One row of fixed height: the item's category, in the app's own select with "+ New category" inside. */
function Details({ categoryId, categories, onCategory, readOnly, canAddCategory }: {
  categoryId: string | null
  categories: CategoriesData
  onCategory: (id: string | null) => void
  readOnly: boolean
  canAddCategory: boolean
}) {
  const options = [{ value: "", label: "Uncategorized" }, ...categories.categories.map((category) => ({ value: category.id, label: category.name }))]
  return (
    <div className="mb-4 flex h-9 min-w-0 items-center gap-1.5" title="Categories only organise the list. A change applies right away and needs no publishing.">
      <span className="text-[12.5px] text-muted-foreground">Category</span>
      <SelectMenu
        label="Category"
        value={categoryId ?? ""}
        options={options}
        onChange={(value) => onCategory(value || null)}
        disabled={readOnly}
        className="max-w-[220px]"
        createNoun="category"
        onCreate={canAddCategory ? async (name) => (await categories.create(name)).id : undefined}
        createProblem={(name) => categoryNameProblem(name, categories.categories)}
      />
    </div>
  )
}
