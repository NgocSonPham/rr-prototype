"use client"

// The Knowledge tab: what the assistant knows, as three resizable columns —
// the list (search, kinds, groups), the document (read and edit in place,
// autosaved to the draft) and the practice chat on the draft. Under 820 px
// the columns stack with a switcher. Import and the Uploads history open on top.

import * as React from "react"
import { ChevronDownIcon, EllipsisIcon, HistoryIcon, PlusIcon, UploadIcon, XIcon } from "lucide-react"
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { TestRequestError, testsRequest } from "@/lib/data/website-agent-tests"
import type { WebsiteAgentData } from "@/lib/data/website-agents"
import type { KnowledgeInput, KnowledgeKind } from "@/lib/website-agent/knowledge/types"
import type { QaScope, QaVersion } from "@/lib/website-agent/qa/types"
import { cn } from "@/lib/utils"
import { PracticeBadge, PracticeChat } from "../practice-chat"
import { navigateWebsite, useWebsiteHash, websiteHash } from "../routes"
import { KnowledgeSwitch } from "../knowledge-switch"
import { PanelSection } from "../shell/panel-section"
import { NARROW_ICON, PHONE_ICON, TAB_BTN, TAB_GHOST, TAB_PRIMARY, TabActions } from "../shell/tab-actions"
import { WorkspaceLayout, useWorkspace } from "../shell/workspace-layout"
import type { KnowledgeScope } from "./api"
import { ImportDialog, type ImportOpen } from "./import-dialog"
import { DocPlaceholder, KnowledgeDoc, type DocTarget } from "./knowledge-doc"
import { KnowledgeList } from "./knowledge-list"
import { CategoriesDialog } from "./categories-dialog"
import { useCategories } from "./categories"
import { ADDABLE_KINDS, ALL_KNOWLEDGE, KIND_SINGULAR, newItemCategory, parseNewKnowledgeHash, testFromQa, viewItems, type KnowledgeView } from "./logic"
import { UploadsDrawer } from "./uploads-drawer"
import { handBundle } from "../bundle-handoff"
import { useKnowledge } from "./use-knowledge"

type Toast = { id: number; text: string; undo?: () => Promise<void> }

let newKeys = 0

/** Three columns need about 1000 px of content; below this window width they stack. */
const STACK_BELOW = 1180

export function KnowledgeScreen({ data }: { data: WebsiteAgentData }) {
  const live = data.demo ?? data.live
  if (!live) return null
  const scope = { workspaceId: live.scope.workspaceId, agentId: live.scope.agentId }
  const qaScope = live.site ? { ...scope, widgetId: live.site.id } : undefined
  return <Knowledge key={`${scope.workspaceId}:${scope.agentId}`} scope={scope} qaScope={qaScope} name={data.agent.name} />
}

/** A "new item" target from `#website-agents:knowledge:new?q=…&a=…`, or null. */
function linkTarget(hash: string): DocTarget | null {
  const source = /^#website-agents:knowledge:([0-9a-f-]{36})$/i.exec(hash)
  if (source) return { type: "item", id: source[1]! }
  const link = parseNewKnowledgeHash(hash)
  return link ? { type: "new", kind: "faq", question: link.question, said: link.answer || undefined, key: ++newKeys } : null
}

const isTyping = (element: Element | null) =>
  !!element && (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement || element instanceof HTMLSelectElement
    || (element as HTMLElement).isContentEditable)

function Knowledge({ scope: scopeIn, qaScope, name }: { scope: KnowledgeScope; qaScope?: QaScope; name: string }) {
  // Stable objects for the effects below; the key above remounts on a new agent.
  const [scope] = React.useState(scopeIn)
  const k = useKnowledge(scope)
  const hash = useWebsiteHash()
  const [picked, setTarget] = React.useState<DocTarget | null>(() => typeof window === "undefined" ? null : linkTarget(window.location.hash))
  const [view, setView] = React.useState<KnowledgeView>(ALL_KNOWLEDGE)
  const categories = useCategories(scope)
  const [categoriesOpen, setCategoriesOpen] = React.useState(false)
  const [fullscreen, setFullscreen] = React.useState(false)
  const workspaceBox = React.useRef<HTMLDivElement>(null)
  const [practiceVersion, setPracticeVersion] = React.useState<QaVersion>()
  const [importing, setImporting] = React.useState<ImportOpen | null>(null)
  const [uploadsOpen, setUploadsOpen] = React.useState(false)
  const [toast, setToast] = React.useState<Toast | null>(null)
  const [restoring, setRestoring] = React.useState<string | null>(null)
  const [focusTick, setFocusTick] = React.useState(0)
  const [dragging, setDragging] = React.useState(false)
  const searchRef = React.useRef<HTMLInputElement>(null)
  const state = k.state
  const canWrite = !!state?.can_write
  const items = React.useMemo(() => state?.items ?? [], [state?.items])

  // Deep link from the Inbox or the Test tab: a new Q&A with the visitor's question.
  React.useEffect(() => {
    const next = linkTarget(hash)
    if (!next) return
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the address is the external source of this link
    setTarget(next)
    setFocusTick((tick) => tick + 1)
    window.history.replaceState(window.history.state, "", websiteHash("knowledge"))
  }, [hash])


  // "/" searches the list.
  React.useEffect(() => {
    const listener = (event: KeyboardEvent) => {
      if (event.key === "/" && !event.metaKey && !event.ctrlKey && !event.altKey && !isTyping(document.activeElement)) {
        event.preventDefault()
        searchRef.current?.focus()
        searchRef.current?.select()
      }
    }
    window.addEventListener("keydown", listener)
    return () => window.removeEventListener("keydown", listener)
  }, [])

  const toastTimer = React.useRef<ReturnType<typeof setTimeout>>(undefined)
  const showToast = React.useCallback((text: string, undo?: () => Promise<void>) => {
    clearTimeout(toastTimer.current)
    const id = Date.now()
    setToast({ id, text, undo })
    toastTimer.current = setTimeout(() => setToast((current) => current?.id === id ? null : current), undo ? 8000 : 5000)
  }, [])
  React.useEffect(() => () => clearTimeout(toastTimer.current), [])

  const select = (id: string) => {
    setTarget({ type: "item", id })
    setFocusTick((tick) => tick + 1)
  }
  const addNew = (kind: KnowledgeKind) => {
    setTarget({ type: "new", kind, key: ++newKeys })
    setFocusTick((tick) => tick + 1)
  }

  const addTest = async (question: string, answer: string) => {
    if (!qaScope) return "connect a website first."
    try {
      await testsRequest(qaScope, "add", testFromQa(question, answer))
      return null
    } catch (failure) {
      return failure instanceof TestRequestError ? failure.message : "try again from the Test tab."
    }
  }

  const restoreItem = async (id: string) => {
    setRestoring(id)
    try {
      await k.restore(id)
    } catch (failure) {
      showToast(failure instanceof Error ? failure.message : "It could not be restored.")
    } finally {
      setRestoring(null)
    }
  }

  // Full screen: Esc leaves it (an open dialog or menu, or a field that uses Esc itself, takes it first).
  // The rich-text editor always marks Esc as handled though it does nothing with it, so Esc there still leaves.
  React.useEffect(() => {
    if (!fullscreen) return
    const listener = (event: KeyboardEvent) => {
      const fromEditor = event.target instanceof Element && !!event.target.closest(".ProseMirror")
      if (event.key !== "Escape" || (event.defaultPrevented && !fromEditor) || document.querySelector("[role=dialog],[role=menu],[role=listbox]")) return
      setFullscreen(false)
    }
    window.addEventListener("keydown", listener)
    return () => window.removeEventListener("keydown", listener)
  }, [fullscreen])
  const overlay = useOverlayRect(workspaceBox, fullscreen)

  // On a wide screen the first item is open until another is picked, so the document is never blank.
  const first = viewItems(items.filter((item) => item.status !== "deleted"), view, categories.known)[0]
  const categoryCounts = React.useMemo(() => {
    const counts = new Map<string, number>()
    for (const item of items) if (item.category_id && item.status !== "deleted") counts.set(item.category_id, (counts.get(item.category_id) ?? 0) + 1)
    return counts
  }, [items])
  const target: DocTarget | null = picked ?? (first && typeof window !== "undefined" && window.innerWidth >= STACK_BELOW ? { type: "item", id: first.id } : null)
  const defaultCategory = target?.type === "new" ? newItemCategory(target.kind, view.categories, categories.categories) : null
  const docItem = target?.type === "item" ? items.find((item) => item.id === target.id) : undefined
  const unpublished = state ? state.counts.new + state.counts.edited + state.counts.deleted : 0
  const live = state ? state.items.filter((item) => item.status !== "deleted").length : 0
  const summary = k.loading ? "Loading…" : `${live} ${live === 1 ? "item" : "items"}${unpublished ? ` · ${unpublished} not published yet` : ""}`

  const emptyList = (
    <div className="flex flex-col items-start gap-2 p-4 text-[13.5px]">
      <p className="m-0 font-semibold">No knowledge yet</p>
      <p className="m-0 text-muted-foreground">Start with the question customers ask most, or import a document you already have.</p>
    </div>
  )

  const doc = target && (target.type === "new" || docItem) ? (
    <KnowledgeDoc
      key={target.type === "new" ? `new:${target.key}` : target.id}
      target={target}
      item={docItem}
      data={k}
      categories={categories}
      defaultCategory={defaultCategory}
      fullscreen={fullscreen}
      onFullscreen={setFullscreen}
      canWrite={canWrite}
      canAddTest={!!qaScope}
      onCreated={(id, note) => {
        setTarget({ type: "item", id })
        showToast(note)
      }}
      onCancelNew={() => setTarget(null)}
      onAddTest={addTest}
      onDeleted={(deleted) => {
        if (!deleted.in_live) setTarget(null)
        const input: KnowledgeInput = { kind: deleted.kind, title: deleted.title, body: deleted.body, questions: deleted.questions }
        showToast(`“${deleted.title || "Untitled"}” deleted from the draft.`, async () => {
          if (deleted.in_live) {
            await k.restore(deleted.id)
            setTarget({ type: "item", id: deleted.id })
          } else {
            const created = await k.create(input, `pending:${Date.now()}`)
            setTarget({ type: "item", id: created.id })
          }
        })
      }}
    />
  ) : (
    <DocPlaceholder loading={k.loading} hasItems={items.length > 0} canWrite={canWrite}
      onAdd={() => addNew("faq")} onImport={() => setImporting({ mode: "pick" })} />
  )

  return (
    <div
      className="relative flex h-full min-h-0 flex-col gap-3 p-3 md:p-4"
      onDragOver={(event) => {
        if (!canWrite || importing || !event.dataTransfer.types.includes("Files")) return
        event.preventDefault()
        setDragging(true)
      }}
      onDragLeave={(event) => { if (event.currentTarget === event.target) setDragging(false) }}
      onDrop={(event) => {
        if (!dragging) return
        event.preventDefault()
        setDragging(false)
        const files = Array.from(event.dataTransfer.files)
        if (files.length) setImporting({ mode: "pick", files })
      }}
    >
      <TabActions>
        {/* One button: what to add, importing a file and past uploads all sit in its menu. */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild disabled={k.loading}>
            {canWrite || k.loading ? (
              <button type="button" title={`Add to what ${name} knows. Changes go to the draft; visitors see them after you publish.`} className={cn(TAB_BTN, TAB_PRIMARY, "@min-[40rem]:pr-1.5")}>
                <PlusIcon className="size-4" aria-hidden /><span className={PHONE_ICON}>Add<span className={NARROW_ICON}> knowledge</span></span><ChevronDownIcon className="size-3.5 opacity-80 @max-[40rem]:hidden" aria-hidden />
              </button>
            ) : (
              <button type="button" aria-label="More" title="More" className={cn(TAB_BTN, TAB_GHOST, "px-2")}>
                <EllipsisIcon className="size-4" aria-hidden />
              </button>
            )}
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-[260px] rounded-xl p-1.5">
            {canWrite && (
              <>
                {ADDABLE_KINDS.map((kind) => (
                  <DropdownMenuItem key={kind} onSelect={() => addNew(kind)} className="flex min-h-11 flex-col items-start gap-0 rounded-lg px-3 py-2">
                    <span className="text-[14px] font-medium">{KIND_SINGULAR[kind]}</span>
                    <span className="text-[12px] text-muted-foreground">{ADD_HINT[kind]}</span>
                  </DropdownMenuItem>
                ))}
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => setImporting({ mode: "pick" })} className="min-h-11 rounded-lg px-3">
                  <UploadIcon className="size-4" aria-hidden />Import files
                </DropdownMenuItem>
              </>
            )}
            <DropdownMenuItem onSelect={() => setUploadsOpen(true)} className="min-h-11 rounded-lg px-3">
              <HistoryIcon className="size-4" aria-hidden />Uploads
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </TabActions>

      <div ref={workspaceBox} className="min-h-0 flex-1 overflow-hidden rounded-xl border bg-card">
        <WorkspaceLayout
          id="knowledge"
          label="Knowledge"
          main="doc"
          stackBelow={STACK_BELOW}
          columns={[
            {
              id: "list", label: "Knowledge", defaultSize: 30, minSize: 280, maxSize: "45%",
              children: (
                <div className="flex h-full min-h-0 flex-col">
                  <StackFocus column={target ? "doc" : "list"} tick={focusTick} />
                  <KnowledgeSwitch current="knowledge" />
                  <div className="min-h-0 flex-1">
                  <KnowledgeList
                    items={items}
                    loading={k.loading}
                    error={k.error}
                    onRetry={() => void k.reload()}
                    selectedId={target?.type === "item" ? target.id : null}
                    onSelect={(item) => select(item.id)}
                    onRestore={(item) => void restoreItem(item.id)}
                    restoring={restoring}
                    view={view}
                    onView={setView}
                    categories={categories}
                    onManageCategories={() => setCategoriesOpen(true)}
                    searchRef={searchRef}
                    summary={summary}
                    empty={emptyList}
                  />
                  </div>
                </div>
              ),
            },
            {
              id: "doc", label: "Document", minSize: 360,
              // Full screen keeps this same element (unsaved text and the caret stay) and lays it over the whole workspace.
              children: (
                <div className={cn("h-full min-h-0", fullscreen && "overflow-hidden rounded-xl border bg-card shadow-[0_12px_40px_rgba(16,24,40,0.18)]")}
                  style={fullscreen && overlay ? { position: "fixed", zIndex: 40, ...overlay } : undefined}>
                  {doc}
                </div>
              ),
            },
            {
              id: "chat", label: "Practice chat", defaultSize: 28, minSize: 300, maxSize: "40%",
              children: (
                <PanelSection
                  title={<span className="flex items-center gap-2">Practice chat<PracticeBadge version={practiceVersion} /></span>}
                  description="Ask what a visitor would. Uses your latest edits."
                  bodyClassName="p-0"
                >
                  {qaScope ? <PracticeChat scope={qaScope} version="draft" locale="en" onVersion={setPracticeVersion} draft={state?.draft?.version_id ?? null} /> : (
                    <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center text-[13.5px]">
                      <p className="m-0 font-semibold">Add your website address to practise</p>
                      <p className="m-0 text-muted-foreground">The practice chat uses the same chat window visitors see on your site. Nothing shows there until you turn it on.</p>
                      <a href={websiteHash("website")} className="mt-1 font-medium text-primary hover:underline">Add website</a>
                    </div>
                  )}
                </PanelSection>
              ),
            },
          ]}
        />
      </div>

      {dragging && (
        <div aria-hidden className="pointer-events-none absolute inset-3 z-20 grid place-items-center rounded-xl border-2 border-dashed border-primary bg-primary-soft/80 md:inset-4">
          <p className="m-0 text-[16px] font-semibold text-primary">Drop the file to import it</p>
        </div>
      )}

      {toast && (
        <div role="status" className="absolute bottom-6 left-1/2 z-30 flex max-w-[min(560px,calc(100%-2rem))] -translate-x-1/2 items-center gap-3 rounded-xl bg-foreground py-2 pr-2 pl-4 text-[13.5px] text-white shadow-[0_12px_32px_rgba(16,24,40,0.3)]">
          <span className="min-w-0">{toast.text}</span>
          {toast.undo && (
            <button type="button" onClick={() => {
              const undo = toast.undo
              setToast(null)
              void undo?.().catch((failure) => showToast(failure instanceof Error ? failure.message : "It could not be undone."))
            }} className="min-h-9 shrink-0 rounded-lg px-3 font-semibold text-[#93B4FF] hover:bg-white/10">Undo</button>
          )}
          <button type="button" aria-label="Dismiss" onClick={() => setToast(null)} className="grid size-9 shrink-0 place-items-center rounded-lg hover:bg-white/10"><XIcon className="size-4" aria-hidden /></button>
        </div>
      )}

      {importing && (
        <ImportDialog
          open={importing}
          scope={scope}
          data={k}
          categories={categories}
          qaScope={qaScope}
          onClose={() => setImporting(null)}
          onOpenItem={(id) => { setImporting(null); select(id) }}
          onBundle={(file) => { setImporting(null); handBundle(file); navigateWebsite("import") }}
          onAdded={(summary, ids) => {
            setImporting(null)
            showToast(summary)
            if (ids[0]) select(ids[0])
          }}
        />
      )}
      {categoriesOpen && (
        <CategoriesDialog
          data={categories}
          counts={categoryCounts}
          canWrite={canWrite}
          onClose={() => setCategoriesOpen(false)}
          onDeleted={(id) => {
            k.uncategorize(id)
            setView((current) => ({ ...current, categories: current.categories.filter((value) => value !== id) }))
          }}
        />
      )}
      {uploadsOpen && (
        <UploadsDrawer
          scope={scope}
          canWrite={canWrite}
          onClose={() => setUploadsOpen(false)}
          onImport={() => { setUploadsOpen(false); setImporting({ mode: "pick" }) }}
          onOpenUpload={(upload) => { setUploadsOpen(false); setImporting({ mode: "upload", uploadId: upload.id }) }}
        />
      )}
    </div>
  )
}

const ADD_HINT: Record<KnowledgeKind, string> = {
  faq: "A question customers ask, and the answer",
  note: "Something the assistant should know",
  product: "What you sell and what it costs",
  policy: "Refunds, delivery, privacy and other rules",
  page: "",
}

/** The workspace box's place on screen while `on`, so a column can be laid over all of it. */
function useOverlayRect(box: React.RefObject<HTMLDivElement | null>, on: boolean) {
  const [rect, setRect] = React.useState<{ top: number; left: number; width: number; height: number } | null>(null)
  React.useLayoutEffect(() => {
    const element = box.current
    if (!on || !element) return
    const measure = () => {
      const r = element.getBoundingClientRect()
      setRect({ top: r.top, left: r.left, width: r.width, height: r.height })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    window.addEventListener("resize", measure)
    return () => { observer.disconnect(); window.removeEventListener("resize", measure) }
  }, [box, on])
  return on ? rect : null
}

/** When stacked, show the document after picking an item and the list otherwise. */
function StackFocus({ column, tick }: { column: "list" | "doc"; tick: number }) {
  const workspace = useWorkspace()
  React.useEffect(() => {
    if (workspace?.stacked) workspace.show(column)
  // Follow each pick (tick), not every render.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspace?.stacked, tick])
  return null
}
