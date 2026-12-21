"use client"

import { LoadingState } from "../ui/loading-state"
import {
  Activity,
  Brain,
  Check,
  Download,
  Files,
  Gauge,
  Pencil,
  Plus,
  Trash2,
  Upload,
  Users,
  X,
} from "lucide-react"
import { useEffect, useEffectEvent, useRef, useState, type ChangeEvent, type ReactNode } from "react"
import { ChatSplitPanel, type ChatTabItem } from "../chat"
import { AgentArt } from "../agent-art"
import { findFixedAgent } from "../shell/agent-team"
import { memoryAdditions } from "./chat-controls"
import type { Agent, MemoryState, Turn } from "./conversation"

type Inspect = { model: string; budget: number; used: number; unit: string; included: string[] }

const bytes = (s: string) => new TextEncoder().encode(s).length
const errText = (e: unknown) => (e instanceof Error ? e.message : String(e))

export function ChatPanel({
  tab,
  setTab,
  turns,
  agents,
  context,
  call,
  refresh,
  scope,
  thread,
  files,
  onFilesTabClick,
}: {
  tab: string
  setTab: (t: string) => void
  turns: Turn[]
  agents: Agent[]
  context: MemoryState
  call: <T>(payload: object) => Promise<T>
  refresh: () => void
  scope: string
  thread: string
  files?: ReactNode
  onFilesTabClick?: () => void
}) {
  const tabItems: ChatTabItem[] = [
    { id: "activity", label: "Activity", icon: <Activity size={14} aria-hidden="true" /> },
    ...(files !== undefined ? [{ id: "files", label: "Files", icon: <Files size={14} aria-hidden="true" /> }] : []),
    { id: "people", label: "People", icon: <Users size={14} aria-hidden="true" /> },
    { id: "memory", label: "Memory", icon: <Brain size={14} aria-hidden="true" /> },
    { id: "context", label: "Context", icon: <Gauge size={14} aria-hidden="true" /> },
  ]
  const eff = tabItems.some((t) => t.id === tab) ? tab : "activity"

  const [mem, setMem] = useState<string[]>(context.memory)
  const [sel, setSel] = useState<number[]>([])
  const [editing, setEditing] = useState(-1)
  const [editVal, setEditVal] = useState("")
  const [draft, setDraft] = useState("")
  const [err, setErr] = useState("")
  const [saving, setSaving] = useState(false)
  const [imp, setImp] = useState<string[] | null>(null)
  const [impSel, setImpSel] = useState<number[]>([])
  const [impErr, setImpErr] = useState("")
  const [impName, setImpName] = useState("")
  const fileRef = useRef<HTMLInputElement>(null)

  const addMem = () => {
    const v = draft.trim()
    if (!v) return
    if (mem.length >= 20) {
      setErr("Max 20 memories.")
      return
    }
    if (v.length > 400) {
      setErr("Max 400 characters.")
      return
    }
    setMem([...mem, v])
    setDraft("")
    setErr("")
  }

  const commitEdit = (i: number) => {
    const v = editVal.trim()
    if (!v || v.length > 400) {
      setErr("Memory must be 1–400 characters.")
      return
    }
    setMem(mem.map((s, j) => (j === i ? v : s)))
    setEditing(-1)
    setErr("")
  }

  const delMem = (i: number) => {
    setMem(mem.filter((_, j) => j !== i))
    setSel((s) => s.filter((x) => x !== i).map((x) => (x > i ? x - 1 : x)))
    setEditing(-1)
  }

  const toggleSel = (i: number) => setSel((s) => (s.includes(i) ? s.filter((x) => x !== i) : [...s, i]))

  const exportSel = () => {
    const data = [...sel]
      .sort((a, b) => a - b)
      .map((i) => mem[i])
      .filter((x): x is string => x !== undefined)
    if (!data.length) return
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }))
    const a = document.createElement("a")
    a.href = url
    a.download = "memory.json"
    a.click()
    URL.revokeObjectURL(url)
  }

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    setImpErr("")
    setImp(null)
    setImpSel([])
    const f = e.target.files?.[0]
    e.target.value = ""
    if (!f) return
    setImpName(f.name)
    if (f.size > 30 * 1024) {
      setImpErr("File exceeds 30KB.")
      return
    }
    try {
      const data: unknown = JSON.parse(await f.text())
      if (!Array.isArray(data) || !data.every((x): x is string => typeof x === "string")) {
        setImpErr("Expected a JSON array of strings.")
        return
      }
      if (data.length > 20 || data.some((x) => x.length > 400)) {
        setImpErr("Max 20 entries of 400 characters.")
        return
      }
      setImp(data)
      setImpSel(data.map((_, i) => i))
    } catch {
      setImpErr("Invalid JSON file.")
    }
  }

  const confirmImport = () => {
    if (!imp) return
    const vals = [...impSel]
      .sort((a, b) => a - b)
      .map((i) => imp[i])
      .filter((x): x is string => x !== undefined)
    if (!vals.length) {
      setImpErr("Select at least one entry.")
      return
    }
    const additions = memoryAdditions(mem, vals)
    if (mem.length + additions.length > 20) {
      setImpErr(`Only ${20 - mem.length} slots available`)
      return
    }
    if (additions.length) setMem([...mem, ...additions])
    setImp(null)
    setImpSel([])
    setImpErr("")
    setErr("")
  }

  const saveMem = async () => {
    setErr("")
    if (mem.length > 20 || mem.some((s) => s.length > 400)) {
      setErr("Max 20 memories of 400 characters.")
      return
    }
    setSaving(true)
    try {
      await call<unknown>({ kind: "memory", memory: mem, revision: context.revision })
      refresh()
    } catch (e) {
      setErr(errText(e))
    } finally {
      setSaving(false)
    }
  }

  const dialogRef = useRef<HTMLDialogElement>(null)
  const [info, setInfo] = useState<Inspect | null>(null)
  const [ctxErr, setCtxErr] = useState("")
  const [loading, setLoading] = useState(false)
  const [compacting, setCompacting] = useState(false)

  const loadInspect = async () => {
    setCtxErr("")
    setLoading(true)
    try {
      setInfo(await call<Inspect>({ kind: "inspect" }))
    } catch (e) {
      setCtxErr(errText(e))
    } finally {
      setLoading(false)
    }
  }

  const openContext = () => {
    const d = dialogRef.current
    if (!d) return
    if (!d.open) d.showModal()
    void loadInspect()
  }

  const inspectNow = useEffectEvent(() => {
    void loadInspect()
  })

  useEffect(() => {
    if (tab === "context" && dialogRef.current && !dialogRef.current.open) {
      dialogRef.current.showModal()
      void inspectNow()
    }
  }, [tab])

  const compactNow = async () => {
    setCompacting(true)
    setCtxErr("")
    try {
      await call<unknown>({ kind: "compact", revision: context.revision })
      refresh()
      void loadInspect()
    } catch (e) {
      setCtxErr(errText(e))
    } finally {
      setCompacting(false)
    }
  }

  const included = info ? turns.filter((t) => info.included.includes(t.id)) : []
  const usagePct = info && info.budget > 0 ? Math.min(100, Math.round((info.used / info.budget) * 100)) : 0

  return (
    <>
      {tab !== "context" && (
        <ChatSplitPanel
          title="Assistant"
          tabs={tabItems}
          activeTab={eff}
          flushBody={eff === "files"}
          onTabChange={(next) => {
            if (next === "files") onFilesTabClick?.()
            setTab(next)
            if (next === "context") openContext()
          }}
          onClose={() => setTab("")}
        >
          {eff === "activity" && (
            <div className="flex flex-col gap-2">
              {turns.length === 0 ? (
                <p className="rounded-xl border border-dashed border-[var(--chat-border)] px-4 py-6 text-center text-[13px] text-[var(--chat-muted)]">
                  No activity yet.
                </p>
              ) : (
                turns.map((t) => {
                  const metaBits = [
                    ...(t.meta?.mentions ?? []).map((id) => {
                      const found = agents.find((a) => a.id === id)
                      return found ? `@${found.name}` : id
                    }),
                    ...(t.meta?.reply ? ["↳ reply"] : []),
                    t.reaction,
                    ...(t.bookmarked ? ["Bookmarked"] : []),
                    ...((t.meta?.usage?.totalTokens ?? 0) > 0 ? [`${t.meta!.usage!.totalTokens} tok`] : []),
                  ].filter(Boolean)

                  return (
                    <div
                      key={t.id}
                      className="rounded-xl border border-[var(--chat-border)] bg-[var(--chat-surface)] p-3 transition-colors hover:border-[var(--chat-border-strong)]"
                    >
                      <div className="line-clamp-2 text-[13px] font-medium text-[var(--chat-ink)]">{t.prompt}</div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11.5px] text-[var(--chat-muted)]">
                        <span>{new Date(t.sent).toLocaleString()}</span>
                        {metaBits.length > 0 && (
                          <span className="activity inline-flex flex-wrap gap-1">
                            {metaBits.map((bit, idx) => (
                              <span
                                key={idx}
                                className="rounded-md bg-[var(--chat-surface-subtle)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--chat-ink)]"
                              >
                                {bit}
                              </span>
                            ))}
                          </span>
                        )}
                      </div>
                    </div>
                  )
                })
              )}
            </div>
          )}

          {eff === "files" && files}

          {eff === "people" && (
            <div className="flex flex-col gap-2">
              {agents.length === 0 ? (
                <p className="rounded-xl border border-dashed border-[var(--chat-border)] px-4 py-6 text-center text-[13px] text-[var(--chat-muted)]">
                  No specialist agents available in this scope.
                </p>
              ) : (
                agents.map((a) => {
                  const fixed = findFixedAgent(a.id)
                  return (
                    <div
                      key={a.id}
                      className="flex items-start gap-3 rounded-xl border border-[var(--chat-border)] bg-[var(--chat-surface)] p-3"
                    >
                      <div className="grid size-8 shrink-0 place-items-center overflow-hidden rounded-full bg-[var(--chat-mention-bg)] text-xs font-semibold text-[var(--chat-mention-ink)]">
                        {fixed ? <AgentArt id={fixed.id} size={32} /> : a.name.slice(0, 2).toUpperCase()}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-[13.5px] font-semibold text-[var(--chat-ink)]">{a.name}</div>
                        <div className="mt-0.5 text-[12.5px] text-[var(--chat-muted)]">
                          {a.role || "Specialist agent"}
                        </div>
                      </div>
                    </div>
                  )
                })
              )}
            </div>
          )}

          {eff === "memory" && (
            <div className="flex flex-col gap-3">
              <p className="m-0 rounded-xl bg-[var(--chat-surface-subtle)] px-3 py-2 text-[12.5px] leading-relaxed text-[var(--chat-muted)]">
                Private memory for <strong className="text-[var(--chat-ink)]">{thread}</strong> ({scope}).
              </p>

              <div className="flex items-center gap-2">
                <input
                  value={draft}
                  maxLength={400}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") addMem()
                  }}
                  placeholder="Add a memory (max 400 chars)"
                  className="h-9 min-w-0 flex-1 rounded-lg border border-[var(--chat-border-strong)] bg-[var(--chat-surface)] px-3 text-[13px] text-[var(--chat-ink)] outline-none transition focus:border-[var(--chat-border-focus)] focus:ring-2 focus:ring-[var(--chat-focus-ring)]"
                />
                <button
                  type="button"
                  onClick={addMem}
                  disabled={mem.length >= 20 || !draft.trim()}
                  className="inline-flex h-9 shrink-0 items-center gap-1 rounded-lg border border-[var(--chat-border-strong)] bg-[var(--chat-surface)] px-3 text-[12.5px] font-semibold text-[var(--chat-ink)] transition hover:bg-[var(--chat-surface-subtle)] disabled:cursor-default disabled:opacity-45"
                >
                  <Plus size={14} aria-hidden="true" />
                  <span>Add</span>
                </button>
              </div>

              {mem.length === 0 ? (
                <p className="rounded-xl border border-dashed border-[var(--chat-border)] px-4 py-5 text-center text-[13px] text-[var(--chat-muted)]">
                  No memories yet.
                </p>
              ) : (
                <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
                  {mem.map((m, i) => (
                    <li
                      key={i}
                      className="flex items-start gap-2 rounded-xl border border-[var(--chat-border)] bg-[var(--chat-surface)] px-2.5 py-2"
                    >
                      <input
                        type="checkbox"
                        aria-label={`Select memory ${i + 1}`}
                        checked={sel.includes(i)}
                        onChange={() => toggleSel(i)}
                        className="mt-1 size-3.5 shrink-0 accent-[var(--chat-accent)]"
                      />
                      {editing === i ? (
                        <div className="flex min-w-0 flex-1 items-center gap-1.5">
                          <input
                            value={editVal}
                            maxLength={400}
                            onChange={(e) => setEditVal(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") commitEdit(i)
                              if (e.key === "Escape") setEditing(-1)
                            }}
                            autoFocus
                            className="h-8 min-w-0 flex-1 rounded-lg border border-[var(--chat-border-focus)] bg-[var(--chat-surface)] px-2.5 text-[13px] text-[var(--chat-ink)] outline-none"
                          />
                          <button
                            type="button"
                            className="rr-chat-action-btn"
                            aria-label="Save edit"
                            onClick={() => commitEdit(i)}
                          >
                            <Check size={14} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            className="rr-chat-action-btn"
                            aria-label="Cancel edit"
                            onClick={() => setEditing(-1)}
                          >
                            <X size={14} aria-hidden="true" />
                          </button>
                        </div>
                      ) : (
                        <>
                          <span className="min-w-0 flex-1 whitespace-pre-wrap wrap-anywhere text-[13px] leading-relaxed text-[var(--chat-ink)]">
                            {m}
                          </span>
                          <button
                            type="button"
                            className="rr-chat-action-btn"
                            aria-label="Edit memory"
                            title="Edit memory"
                            onClick={() => {
                              setEditing(i)
                              setEditVal(m)
                            }}
                          >
                            <Pencil size={13} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            className="rr-chat-action-btn"
                            aria-label="Delete memory"
                            title="Delete memory"
                            onClick={() => delMem(i)}
                          >
                            <Trash2 size={13} aria-hidden="true" />
                          </button>
                        </>
                      )}
                    </li>
                  ))}
                </ul>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={exportSel}
                  disabled={!sel.length}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--chat-border-strong)] bg-[var(--chat-surface)] px-2.5 text-[12px] font-medium text-[var(--chat-ink)] transition hover:bg-[var(--chat-surface-subtle)] disabled:cursor-default disabled:opacity-45"
                >
                  <Download size={13} aria-hidden="true" />
                  <span>Export selected</span>
                </button>
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--chat-border-strong)] bg-[var(--chat-surface)] px-2.5 text-[12px] font-medium text-[var(--chat-ink)] transition hover:bg-[var(--chat-surface-subtle)]"
                >
                  <Upload size={13} aria-hidden="true" />
                  <span>Import JSON</span>
                </button>
                <input
                  ref={fileRef}
                  type="file"
                  accept="application/json,.json"
                  onChange={onFile}
                  hidden
                />
                <button
                  type="button"
                  onClick={saveMem}
                  disabled={saving}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[var(--chat-accent)] px-3 text-[12px] font-semibold text-white transition hover:bg-[var(--chat-accent-hover)] disabled:opacity-50"
                >
                  {saving ? "Saving…" : "Save memory"}
                </button>
                <span className="ml-auto text-[11.5px] font-medium text-[var(--chat-muted)] tabular-nums">
                  {mem.length}/20
                </span>
              </div>

              {err && (
                <p role="alert" className="m-0 rounded-lg bg-[var(--chat-danger-soft)] px-3 py-2 text-[12.5px] text-[var(--chat-danger)]">
                  {err}
                </p>
              )}
              {impErr && (
                <p role="alert" className="m-0 rounded-lg bg-[var(--chat-danger-soft)] px-3 py-2 text-[12.5px] text-[var(--chat-danger)]">
                  {impErr}
                </p>
              )}

              {imp && (
                <div className="flex flex-col gap-2.5 rounded-xl border border-[var(--chat-border-strong)] bg-[var(--chat-surface-subtle)] p-3">
                  <strong className="text-[13px] text-[var(--chat-ink)]">Preview: {impName}</strong>
                  <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
                    {imp.map((s, i) => (
                      <li key={i} className="text-[12.5px] text-[var(--chat-ink)]">
                        <label className="flex cursor-pointer items-start gap-2">
                          <input
                            type="checkbox"
                            checked={impSel.includes(i)}
                            onChange={() =>
                              setImpSel((v) => (v.includes(i) ? v.filter((x) => x !== i) : [...v, i]))
                            }
                            className="mt-0.5 size-3.5 shrink-0 accent-[var(--chat-accent)]"
                          />
                          <span className="wrap-anywhere">{s}</span>
                        </label>
                      </li>
                    ))}
                  </ul>
                  <p className="m-0 text-[11.5px] text-[var(--chat-muted)]">
                    Destination: <strong>{scope}</strong> · thread <strong>{thread}</strong>. Import adds to the draft;
                    nothing is saved until you click Save memory.
                  </p>
                  <button
                    type="button"
                    onClick={confirmImport}
                    className="w-fit rounded-lg bg-[var(--chat-accent)] px-3 py-1.5 text-[12px] font-semibold text-white transition hover:bg-[var(--chat-accent-hover)]"
                  >
                    Confirm import to {scope}
                  </button>
                </div>
              )}
            </div>
          )}

          {eff === "context" && (
            <div className="flex flex-col items-start gap-3">
              <p className="m-0 text-[13px] text-[var(--chat-muted)]">Inspect the model context for this thread.</p>
              <button
                type="button"
                onClick={openContext}
                className="rounded-lg border border-[var(--chat-border-strong)] bg-[var(--chat-surface)] px-3 py-1.5 text-[13px] font-medium text-[var(--chat-ink)] transition hover:bg-[var(--chat-surface-subtle)]"
              >
                Open context
              </button>
            </div>
          )}
        </ChatSplitPanel>
      )}

      <dialog
        onClose={() => tab === "context" && setTab("")}
        ref={dialogRef}
        className="m-auto max-h-[88dvh] w-[min(780px,calc(100vw-24px))] max-w-none overflow-hidden rounded-2xl border border-[var(--chat-border)] bg-[var(--chat-surface)] p-0 text-[var(--chat-ink)] shadow-[var(--chat-shadow-popover)] backdrop:bg-black/35"
      >
        <div className="flex items-center justify-between gap-3 border-b border-[var(--chat-border)] px-5 py-3.5">
          <div>
            <h2 className="m-0 text-[16px] font-semibold text-[var(--chat-ink)]">Context usage</h2>
            <p className="m-0 text-[12px] text-[var(--chat-muted)]">
              {scope} · {thread}
            </p>
          </div>
          <button
            type="button"
            className="rr-chat-action-btn"
            aria-label="Close context"
            onClick={() => dialogRef.current?.close()}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div className="max-h-[calc(88dvh-68px)] space-y-4 overflow-y-auto px-5 py-4">
          {loading && <LoadingState label="Loading context details" size="compact" />}
          {ctxErr && (
            <p role="alert" className="m-0 rounded-lg bg-[var(--chat-danger-soft)] px-3 py-2 text-[12.5px] text-[var(--chat-danger)]">
              {ctxErr}
            </p>
          )}
          {info && (
            <>
              <div className="rounded-xl border border-[var(--chat-border)] bg-[var(--chat-surface-subtle)] p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
                  <span>
                    Ikigai
                  </span>
                  <span className="tabular-nums text-[var(--chat-muted)]">
                    <strong className="text-[var(--chat-ink)]">{info.used.toLocaleString()}</strong> /{" "}
                    {info.budget.toLocaleString()} {info.unit} ({usagePct}%)
                  </span>
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--chat-border)]">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{
                      width: `${usagePct}%`,
                      background:
                        usagePct >= 85 ? "var(--chat-accent)" : usagePct >= 70 ? "var(--chat-warning)" : "#475569",
                    }}
                  />
                </div>
                <div className="mt-2 text-[12px] text-[var(--chat-muted)]">
                  Memory: {bytes(context.memory.join("\n"))} B · Summary: {bytes(context.summary)} B
                </div>
              </div>

              <div>
                <h3 className="m-0 mb-2 text-[12.5px] font-semibold tracking-wide text-[var(--chat-muted)] uppercase">
                  Included turns ({included.length})
                </h3>
                {included.length === 0 ? (
                  <p className="m-0 text-[13px] text-[var(--chat-muted)]">No included turns.</p>
                ) : (
                  <div className="divide-y divide-[var(--chat-border)] rounded-xl border border-[var(--chat-border)]">
                    {included.map((t) => (
                      <div key={t.id} className="px-3.5 py-2.5">
                        <div className="line-clamp-2 text-[13px] font-medium text-[var(--chat-ink)]">{t.prompt}</div>
                        <div className="mt-0.5 text-[11.5px] text-[var(--chat-muted)]">
                          {bytes(`${t.prompt}\n${t.answer}`).toLocaleString()} bytes · {new Date(t.sent).toLocaleString()}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <h3 className="m-0 mb-1.5 text-[12.5px] font-semibold tracking-wide text-[var(--chat-muted)] uppercase">
                  Summary
                </h3>
                <p className="m-0 rounded-xl border border-[var(--chat-border)] bg-[var(--chat-surface-subtle)] p-3 text-[13px] leading-relaxed text-[var(--chat-ink)]">
                  {context.summary || "No summary yet."}
                </p>
              </div>

              <div>
                <h3 className="m-0 mb-1.5 text-[12.5px] font-semibold tracking-wide text-[var(--chat-muted)] uppercase">
                  Memory ({context.memory.length})
                </h3>
                {context.memory.length === 0 ? (
                  <p className="m-0 text-[13px] text-[var(--chat-muted)]">No memories.</p>
                ) : (
                  <ul className="m-0 list-disc space-y-1 pl-5 text-[13px] text-[var(--chat-ink)]">
                    {context.memory.map((m, i) => (
                      <li key={i}>{m}</li>
                    ))}
                  </ul>
                )}
              </div>
            </>
          )}

          <div className="flex items-center justify-end gap-2 border-t border-[var(--chat-border)] pt-3">
            <button
              type="button"
              onClick={compactNow}
              disabled={compacting}
              className="rounded-lg bg-[var(--chat-accent)] px-3.5 py-2 text-[13px] font-semibold text-white transition hover:bg-[var(--chat-accent-hover)] disabled:opacity-50"
            >
              {compacting ? "Compacting…" : "Compact now"}
            </button>
          </div>
        </div>
      </dialog>
    </>
  )
}
