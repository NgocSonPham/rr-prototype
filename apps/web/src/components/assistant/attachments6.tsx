"use client"

import { FileText, LoaderCircle, Plus, Upload } from "lucide-react"
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent,
  type DragEvent,
  type ReactNode,
} from "react"
import { ChatAttachmentTray, type ChatAttachmentItem } from "../chat"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { assistantFiles } from "@/lib/rr06-files/client"
import type { FileList, FileRef, FileScope, FileVersion } from "@/lib/rr06-files/types"

const EMPTY: FileList = { outputs: [], inputs: [], versions: [], bindings: [] }
type Client = Awaited<ReturnType<typeof assistantFiles>>
type Failed = { file: File; id: string }

const uid = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`

const readRefs = (key: string): FileRef[] => {
  try {
    const raw = JSON.parse(sessionStorage.getItem(key) ?? "[]")
    return Array.isArray(raw) ? raw.filter((r): r is FileRef => typeof r?.revision === "string").slice(0, 5) : []
  } catch {
    return []
  }
}

export function useFiles(
  scope: FileScope,
  getToken: () => Promise<string>,
  key: string,
  enabled: boolean,
  existing = true,
) {
  const [list, setList] = useState<FileList>(EMPTY)
  const [refs, setRefs] = useState<FileRef[]>(() => readRefs(key))
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [failed, setFailed] = useState<Failed | null>(null)
  const [open, setOpen] = useState(false)

  const scopeRef = useRef(scope)
  const tokenRef = useRef(getToken)
  const epoch = useRef(0)
  const version = useRef(0)
  const busy = useRef(false)
  const failedRef = useRef(failed)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    scopeRef.current = scope
    tokenRef.current = getToken
    failedRef.current = failed
  }, [scope, getToken, failed])

  const client = useCallback(
    async (): Promise<Client> => assistantFiles(scopeRef.current, await tokenRef.current()),
    [],
  )

  const refresh = useCallback(async () => {
    const e = epoch.current
    const v = ++version.current
    try {
      const next = await (await client()).list()
      const ok = epoch.current === e && version.current === v
      if (ok) {
        setList(next)
        setError(null)
      }
      return ok ? next : undefined
    } catch {
      if (epoch.current === e && version.current === v) setError("Files could not load.")
      return undefined
    }
  }, [client])

  useEffect(() => {
    if (!enabled || !existing) return
    let live = true
    queueMicrotask(() => {
      if (live) void refresh()
    })
    return () => {
      live = false
    }
  }, [enabled, existing, refresh])

  useEffect(
    () => () => {
      epoch.current++
    },
    [],
  )

  useEffect(() => {
    try {
      if (refs.length) sessionStorage.setItem(key, JSON.stringify(refs))
      else sessionStorage.removeItem(key)
    } catch {
      /* ignore */
    }
  }, [key, refs])

  const attach = useCallback(
    (ref: FileRef) =>
      setRefs((prev) => {
        const i = prev.findIndex((r) => r.revision === ref.revision)
        return i >= 0 ? [...prev.slice(0, i), ref, ...prev.slice(i + 1)] : prev.length >= 5 ? prev : [...prev, ref]
      }),
    [],
  )

  const remove = useCallback((revision: string) => setRefs((prev) => prev.filter((r) => r.revision !== revision)), [])

  const clear = useCallback(() => {
    setRefs([])
    try {
      sessionStorage.removeItem(key)
    } catch {
      /* ignore */
    }
  }, [key])

  const submit = useCallback(
    async (items: Failed[]) => {
      if (!items.length || busy.current) return
      const e = epoch.current
      busy.current = true
      setUploading(true)
      setError(null)
      try {
        const c = await client()
        for (const item of items) {
          try {
            const uploaded: FileVersion = await c.upload(item.file, item.id)
            attach({ revision: uploaded.revision })
          } catch {
            if (epoch.current === e) {
              failedRef.current = item
              setFailed(item)
              setError("Upload failed.")
            }
            return
          }
        }
        if (epoch.current === e) {
          failedRef.current = null
          setFailed(null)
          await refresh()
        }
      } catch {
        if (epoch.current === e) {
          const item = items[0]
          failedRef.current = item
          setFailed(item)
          setError("Upload failed.")
        }
      } finally {
        if (epoch.current === e) {
          busy.current = false
          setUploading(false)
        }
      }
    },
    [client, refresh, attach],
  )

  const uploadMany = useCallback(
    (selectedFiles: File[]) => {
      if (selectedFiles.length) void submit(selectedFiles.map((file) => ({ file, id: uid() })))
    },
    [submit],
  )

  const retry = useCallback(() => {
    const f = failedRef.current
    if (f) void submit([f])
  }, [submit])

  const events = useMemo(
    () => ({
      onDragOver: (e: DragEvent<HTMLElement>) => {
        if (Array.from(e.dataTransfer?.types ?? []).includes("Files")) {
          e.preventDefault()
          e.dataTransfer.dropEffect = "copy"
        }
      },
      onDrop: (e: DragEvent<HTMLElement>) => {
        const dropped = Array.from(e.dataTransfer?.files ?? [])
        if (dropped.length) {
          e.preventDefault()
          uploadMany(dropped)
        }
      },
      onPaste: (e: ClipboardEvent<HTMLElement>) => {
        const pasted = Array.from(e.clipboardData?.files ?? [])
        if (pasted.length) {
          e.preventDefault()
          uploadMany(pasted)
        }
      },
    }),
    [uploadMany],
  )

  const find = useCallback(
    (revision: string): FileVersion | undefined =>
      [...list.versions, ...list.outputs, ...list.inputs].find((f) => f.revision === revision),
    [list.inputs, list.outputs, list.versions],
  )

  const trayItems: ChatAttachmentItem[] = useMemo(
    () =>
      refs.map((ref) => {
        const meta = find(ref.revision)
        return {
          id: ref.revision,
          name: meta?.name ?? ref.revision,
          version: meta?.version,
          mime: meta?.mime,
          size: meta?.size,
          quote: ref.quote?.text,
          pin: ref.pin,
          metadataOnly: Boolean(meta?.mime?.startsWith("image/")),
          onRemove: () => remove(ref.revision),
        }
      }),
    [find, refs, remove],
  )

  const tray: ReactNode = trayItems.length > 0 ? <ChatAttachmentTray items={trayItems} /> : null

  const alerts: ReactNode = error ? (
    <div role="alert" className="rr-chat-alert">
      <span>{error}</span>
      {failed ? (
        <button type="button" onClick={retry} disabled={uploading}>
          Retry
        </button>
      ) : (
        <button type="button" onClick={() => void refresh()}>
          Retry
        </button>
      )}
    </div>
  ) : null

  const controls: ReactNode = (
    <div className="inline-flex items-center">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            className="rr-chat-tool-btn add-files"
            aria-label="Add files"
            title="Add files"
            aria-haspopup="menu"
            aria-expanded={open}
            aria-busy={uploading}
          >
            {uploading ? (
              <LoaderCircle size={15} className="rr-chat-spin" aria-hidden="true" />
            ) : (
              <Plus size={16} aria-hidden="true" />
            )}
          </button>
        </PopoverTrigger>
        <PopoverContent
          side="top"
          align="start"
          sideOffset={8}
          role="menu"
          aria-label="Attach files"
          className="w-[260px] max-h-[288px] overflow-y-auto rounded-[14px] border border-[var(--chat-border)] bg-[var(--chat-surface)] p-1.5 shadow-[var(--chat-shadow-popover)]"
        >
          <button
            type="button"
            role="menuitem"
            disabled={uploading}
            onClick={() => inputRef.current?.click()}
            className="flex w-full items-center gap-2 rounded-[9px] px-2.5 py-2 text-left text-[13px] font-medium text-[var(--chat-ink)] transition-colors hover:bg-[var(--chat-surface-subtle)] disabled:opacity-50"
          >
            <Upload size={14} className="shrink-0 text-[var(--chat-muted)]" aria-hidden="true" />
            <span>{uploading ? "Uploading…" : "Upload file"}</span>
          </button>
          {list.outputs.length > 0 && (
            <>
              <div className="mt-1 border-t border-[var(--chat-border)] px-2.5 pt-2 pb-1 text-[11px] font-semibold tracking-wide text-[var(--chat-faint)] uppercase">
                Project files
              </div>
              {list.outputs.map((f) => (
                <button
                  key={f.revision}
                  type="button"
                  role="menuitem"
                  title={`${f.name} v${f.version}`}
                  className="flex w-full min-w-0 items-center gap-2 rounded-[9px] px-2.5 py-1.5 text-left text-[13px] text-[var(--chat-ink)] transition-colors hover:bg-[var(--chat-surface-subtle)]"
                  onClick={() => {
                    attach({ revision: f.revision })
                    setOpen(false)
                  }}
                >
                  <FileText size={14} className="shrink-0 text-[var(--chat-accent)]" aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate">{f.name}</span>
                  <span className="shrink-0 rounded bg-[var(--chat-surface-subtle)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--chat-muted)]">
                    v{f.version}
                  </span>
                </button>
              ))}
            </>
          )}
        </PopoverContent>
      </Popover>
      <input
        ref={inputRef}
        type="file"
        multiple
        hidden
        disabled={uploading}
        onChange={(e) => {
          const picked = Array.from(e.currentTarget.files ?? [])
          e.currentTarget.value = ""
          if (picked.length) {
            setOpen(false)
            uploadMany(picked)
          }
        }}
      />
    </div>
  )

  return {
    list,
    refresh,
    refs,
    clear,
    attach,
    remove,
    uploading,
    uploadMany,
    tray,
    alerts,
    controls,
    events,
    client,
  }
}
