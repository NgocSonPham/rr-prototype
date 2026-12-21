"use client"

import { useProjectEffort, type EffortLevel } from "@/lib/data/projects"
import * as React from "react"
import {
  ArrowUpIcon,
  CheckIcon,
  ChevronDownIcon,
  FileSpreadsheetIcon,
  FileTextIcon,
  FolderIcon,
  GaugeIcon,
  ImageIcon,
  Loader2Icon,
  MicIcon,
  PaperclipIcon,
  PlusIcon,
  SparklesIcon,
  SquareIcon,
  XIcon,
  ZapIcon,
} from "lucide-react"
import { cn } from "@/lib/utils"
import { AGENTS, PROVIDERS } from "@/lib/mock"
import { useTaskView } from "@/lib/data/use-task-view"
import { IS_MOCK } from "@/lib/data/client"
import { LIVE_PROVIDERS, LIVE_MODEL_ID, LIVE_MODEL_NAME } from "@/lib/data/live-model"
import { reviseMentionedTasks } from "@/lib/data/tasks"
import { AgentAvatar } from "@/components/agent"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

type Attachment = { id: string; name: string; kind: "image" | "csv" | "doc"; size: string; url?: string; rows?: number; file: File }

const SKILLS = [
  { k: "/launch-plan", d: "Plan a launch campaign" },
  { k: "/personas", d: "Research target readers" },
  { k: "/write-posts", d: "Draft posts for Facebook and Instagram" },
  { k: "/report", d: "Weekly performance report" },
]

// Mock mode keeps the prototype catalogue; live mode has the one live provider.
const CATALOGUE = IS_MOCK ? PROVIDERS : LIVE_PROVIDERS
const MODELS = CATALOGUE.flatMap((p) => p.models.map((m) => ({ provider: p.name, model: m })))
// The real crew runs on opencode DeepSeek (worker OPENCODE_MODEL), so the picker starts there (Mac WIP 0909).
const DEFAULT_MODEL = MODELS.find((m) => m.model === "deepseek-v4.1-flash") ?? MODELS[0]

function fmtSize(n: number) {
  return n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`
}

export type ComposerProps = {
  variant?: "home" | "chat"
  placeholder?: string
  /** Return (or resolve) `false` to keep the text, e.g. when sending failed. */
  /** `uploads` are the attached files themselves; return false to keep the draft (text and files). */
  onSubmit: (text: string, files: string[], uploads: File[]) => void | boolean | Promise<void | boolean>
  autoFocus?: boolean
  suggestions?: string[]
  /** The task this composer writes into (the task drawer); a `#Tn` mention is then not a separate request. */
  taskId?: string
  /** Files, skills, model, effort and dictation (the crew's chats). */
  tools?: boolean
  /** @agent, /skill and #task suggestions, and #Tn revision requests. */
  mentions?: boolean
  /** Sending or waiting for an answer: the send button spins and is off. */
  busy?: boolean
  disabled?: boolean
  /** The text box's accessible name. */
  label?: string
  /** A short line under the box (who reads it, what happens next). */
  footer?: React.ReactNode
}

type ComposerBodyProps = ComposerProps & {
  tasks: ReturnType<typeof useTaskView>["tasks"]
  projectEffort?: ReturnType<typeof useProjectEffort>
}

/**
 * The one chat prompt of the app: crew chat, home, task drawer, agent DMs,
 * Ollie's Company brain chat and website chat replies all use it, so they
 * look and behave the same (Enter sends, Shift+Enter breaks a line, grows
 * with the text). Chats that are not the crew's switch off what does not
 * apply to them: `tools` (files, skills, model, effort, dictation) and
 * `mentions` (@agent, /skill, #task, and a #Tn mention asking that task for a
 * revision).
 */
export function Composer(props: ComposerProps) {
  if (props.tools === false && props.mentions === false) {
    return <ComposerBody {...props} tasks={[]} />
  }
  return <ProjectComposer {...props} />
}

function ProjectComposer(props: ComposerProps) {
  const { tasks } = useTaskView()
  const projectEffort = useProjectEffort()
  return <ComposerBody {...props} tasks={tasks} projectEffort={projectEffort} />
}

function ComposerBody({
  variant = "chat",
  placeholder,
  onSubmit,
  autoFocus,
  suggestions,
  taskId,
  tools = true,
  mentions = true,
  busy = false,
  disabled = false,
  label = "Message",
  footer,
  tasks,
  projectEffort,
}: ComposerBodyProps) {
  const home = variant === "home"
  const [si, setSi] = React.useState(0)
  React.useEffect(() => {
    if (!suggestions?.length) return
    const id = window.setInterval(() => setSi((i) => (i + 1) % suggestions.length), 3500)
    return () => window.clearInterval(id)
  }, [suggestions])
  const tip = suggestions?.length ? suggestions[si % suggestions.length] : null
  const [text, setText] = React.useState("")
  const [files, setFiles] = React.useState<Attachment[]>([])
  const [drag, setDrag] = React.useState(false)
  const [model, setModel] = React.useState(DEFAULT_MODEL)
  // Live mode: the project's effort, sent to the smart router with every turn.
  const [mockEffort, setMockEffort] = React.useState<EffortLevel>("Medium")
  const [liveEffort, setLiveEffort] = projectEffort ?? ([mockEffort, setMockEffort] as ReturnType<typeof useProjectEffort>)
  const [effort, setEffort] = IS_MOCK ? [mockEffort, setMockEffort] : [liveEffort, setLiveEffort]
  const [project, setProject] = React.useState("WorkOptional · Book launch")
  const [auto, setAuto] = React.useState(false)
  const [rec, setRec] = React.useState<null | { start: number; mode: "dictate" | "voice" }>(null)
  const [now, setNow] = React.useState(0)
  const ta = React.useRef<HTMLTextAreaElement>(null)
  const fileRef = React.useRef<HTMLInputElement>(null)
  const imgRef = React.useRef<HTMLInputElement>(null)

  React.useEffect(() => {
    if (!rec) return
    const id = window.setInterval(() => setNow(Date.now()), 200)
    return () => window.clearInterval(id)
  }, [rec])

  React.useEffect(() => {
    const el = ta.current
    if (!el) return
    el.style.height = "auto"
    el.style.height = Math.min(el.scrollHeight, home ? 220 : 180) + "px"
  }, [text, home])

  const addFiles = (list: FileList | null) => {
    if (!list) return
    Array.from(list).forEach((f) => {
      const kind: Attachment["kind"] = f.type.startsWith("image/") ? "image" : /csv|spreadsheet|excel/.test(f.type) || f.name.endsWith(".csv") ? "csv" : "doc"
      const a: Attachment = { id: `${f.name}-${f.size}-${Math.random()}`, name: f.name, kind, size: fmtSize(f.size), url: kind === "image" ? URL.createObjectURL(f) : undefined, file: f }
      setFiles((x) => [...x, a])
      if (kind === "csv") {
        f.text().then((t) => setFiles((x) => x.map((y) => (y.id === a.id ? { ...y, rows: Math.max(0, t.trim().split(/\r?\n/).length - 1) } : y))))
      }
    })
  }

  const last = text.split(/\s/).pop() ?? ""
  const suggest = !mentions
    ? []
    : last.startsWith("@")
    ? AGENTS.filter((a) => a.name.toLowerCase().replace(/ /g, "").startsWith(last.slice(1).toLowerCase())).map((a) => ({ k: "@" + a.name.replace(/ /g, ""), d: a.role, agent: a.id }))
    : last.startsWith("/")
      ? SKILLS.filter((c) => c.k.startsWith(last)).map((c) => ({ ...c, agent: undefined }))
      : last.startsWith("#")
        ? tasks.filter((t) => (t.id + " " + t.title).toLowerCase().includes(last.slice(1).toLowerCase())).map((t) => ({ k: "#" + t.id, d: t.title, agent: t.agent }))
        : []

  const insert = (k: string) => {
    const parts = text.split(/(\s)/)
    parts[parts.length - 1] = k + " "
    setText(parts.join(""))
    ta.current?.focus()
  }

  const submit = async () => {
    const t = text.trim()
    if ((!t && !files.length) || busy || disabled) return
    const sent = text
    setText("")
    const result = await onSubmit(t || `Attached ${files.length} file(s)`, files.map((f) => f.name), files.map((f) => f.file))
    if (result === false) {
      // Not sent: give the text back unless something new was typed meanwhile.
      setText((now) => (now === "" ? sent : now))
      return
    }
    // A chat message that names a task ("#T3 tighten the intro") asks that
    // task's agent for a revision (#13). The drawer owns its own task, so it
    // passes `taskId` and only the note it already sends counts.
    if (t && !taskId && mentions) void reviseMentionedTasks(t)
    setFiles([])
  }

  const stopRec = () => {
    if (rec?.mode === "dictate") setText((t) => (t ? t + " " : "") + "Target young professionals in Vietnam first, and keep the tone calm and expert.")
    setRec(null)
  }

  const secs = rec ? Math.floor((now - rec.start) / 1000) : 0

  return (
    <div>
    <div
      onDragOver={(e) => {
        if (!tools) return
        e.preventDefault()
        setDrag(true)
      }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => {
        e.preventDefault()
        if (!tools) return
        setDrag(false)
        addFiles(e.dataTransfer.files)
      }}
      className={cn(
        "@container relative rounded-[20px] border bg-card transition-shadow",
        home ? "p-3.5 shadow-[0_4px_20px_rgba(16,24,40,.06)]" : "p-2.5 shadow-sm",
        drag && "border-primary ring-4 ring-primary/15"
      )}
    >
      {drag && <div className="pointer-events-none absolute inset-0 z-10 grid place-items-center rounded-[20px] bg-primary-soft/80 text-sm font-medium text-primary">Drop files to attach</div>}

      {files.length > 0 && (
        <div className="mb-2 flex flex-wrap gap-2">
          {files.map((f) => (
            <span key={f.id} className="rr-pop group relative flex items-center gap-2 rounded-xl border bg-background py-1.5 pr-2 pl-1.5 text-xs">
              {f.kind === "image" && f.url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={f.url} alt="" className="size-9 rounded-md object-cover" />
              ) : (
                <span className={cn("grid size-9 place-items-center rounded-md", f.kind === "csv" ? "bg-success-soft text-success" : "bg-primary-soft text-primary")}>
                  {f.kind === "csv" ? <FileSpreadsheetIcon className="size-4" /> : <FileTextIcon className="size-4" />}
                </span>
              )}
              <span className="max-w-[160px]">
                <span className="block truncate font-medium">{f.name}</span>
                <span className="text-faint">{f.kind === "csv" ? `CSV · ${f.rows ?? "…"} rows` : f.size}</span>
              </span>
              <button aria-label={`Remove ${f.name}`} onClick={() => setFiles((x) => x.filter((y) => y.id !== f.id))} className="grid size-5 place-items-center rounded-full text-faint hover:bg-accent hover:text-foreground">
                <XIcon className="size-3" />
              </button>
            </span>
          ))}
        </div>
      )}

      {rec ? (
        <div className="flex h-[56px] items-center gap-3 px-2">
          <span className="size-2.5 rounded-full bg-destructive rr-pulse text-destructive" />
          <span className="font-mono text-sm tabular-nums text-muted-foreground">0:{String(secs).padStart(2, "0")}</span>
          <span className="flex flex-1 items-center gap-[3px]" aria-hidden>
            {Array.from({ length: 48 }).map((_, i) => (
              <span key={i} className="w-[3px] rounded-full bg-foreground/70" style={{ height: 4 + Math.abs(Math.sin((now / 160 + i) * 0.9)) * 22 * (0.4 + ((i * 7) % 10) / 16) }} />
            ))}
          </span>
          <span className="text-sm text-muted-foreground">Listening…</span>
          <button onClick={stopRec} aria-label="Stop" className="grid size-9 place-items-center rounded-full bg-foreground text-white">
            <SquareIcon className="size-3.5 fill-current" />
          </button>
        </div>
      ) : (
        <label className="relative block">
          <span className="sr-only">{label}</span>
          {tip && !text && (
            <kbd aria-hidden className="pointer-events-none absolute top-1 right-1 rounded border bg-muted px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground">Tab</kbd>
          )}
          <textarea
            ref={ta}
            autoFocus={autoFocus}
            rows={home ? 2 : 1}
            value={text}
            onChange={(e) => setText(e.target.value)}
            disabled={disabled}
            onPaste={(e) => tools && e.clipboardData.files.length && addFiles(e.clipboardData.files)}
            onKeyDown={(e) => {
              if (e.key === "Tab" && !e.shiftKey && !text && tip) {
                e.preventDefault()
                setText(tip)
                return
              }
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                if (suggest.length) insert(suggest[0].k)
                else void submit()
              }
            }}
            placeholder={tip ?? placeholder ?? (home ? "How can I help you today?" : "Reply to Chief of Staff…")}
            className={cn("w-full resize-none bg-transparent px-1.5 outline-none placeholder:text-faint", tip && "pr-12", home ? "min-h-[56px] text-[16px]" : "min-h-[28px] text-[15px]")}
          />
        </label>
      )}

      {suggest.length > 0 && (
        <div className="absolute bottom-full left-3 z-20 mb-2 w-[300px] overflow-hidden rounded-xl border bg-popover p-1 shadow-lg">
          {suggest.map((s) => (
            <button key={s.k} onMouseDown={(e) => e.preventDefault()} onClick={() => insert(s.k)} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-accent">
              {s.agent ? <AgentAvatar id={s.agent} size={20} /> : <SparklesIcon className="size-4 text-primary" />}
              <span className="font-medium">{s.k}</span>
              <span className="truncate text-faint">{s.d}</span>
            </button>
          ))}
        </div>
      )}

      <input ref={fileRef} type="file" multiple hidden accept=".csv,.pdf,.doc,.docx,.txt,.md,image/*" onChange={(e) => addFiles(e.target.files)} />
      <input ref={imgRef} type="file" multiple hidden accept="image/*" onChange={(e) => addFiles(e.target.files)} />

      <div className="mt-1.5 flex min-w-0 items-center gap-1">
        <div className="flex min-w-0 flex-1 items-center gap-1 overflow-hidden">
        {tools && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button aria-label="Add files, photos or skills" className={cn("grid size-8 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground", home && "border")}>
              <PlusIcon className="size-[18px]" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-60">
            <DropdownMenuItem onSelect={() => fileRef.current?.click()}>
              <PaperclipIcon /> Upload files <span className="ml-auto text-xs text-faint">CSV, PDF, DOC</span>
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => imgRef.current?.click()}>
              <ImageIcon /> Add photos
            </DropdownMenuItem>
            <DropdownMenuItem disabled>
              <FolderIcon /> From Google Drive <span className="ml-auto text-xs">Soon</span>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuLabel className="text-xs text-faint">Skills</DropdownMenuLabel>
            {SKILLS.map((s) => (
              <DropdownMenuItem key={s.k} onSelect={() => setText((t) => (t ? t + " " : "") + s.k + " ")}>
                <SparklesIcon /> {s.k}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        )}

        {home && tools && IS_MOCK && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button className="inline-flex h-8 min-w-0 items-center whitespace-nowrap gap-1.5 rounded-lg border px-2.5 text-[13px] text-muted-foreground hover:bg-accent">
                <FolderIcon className="size-3.5 shrink-0" /> <span className="hidden min-w-0 max-w-[12rem] truncate @[42rem]:inline">{project}</span> <ChevronDownIcon className="size-3.5" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <DropdownMenuLabel className="text-xs text-faint">Project</DropdownMenuLabel>
              {["WorkOptional · Book launch", "WorkOptional · Daily newsletter", "New project…"].map((p) => (
                <DropdownMenuItem key={p} onSelect={() => setProject(p)}>
                  {p} {p === project && <CheckIcon className="ml-auto" />}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}

        {home && tools && (
          <button
            onClick={() => setAuto(!auto)}
            aria-pressed={auto}
            title="Auto lets agents act inside your rules. Posting and off-template replies always ask first."
            className={cn("inline-flex h-8 shrink-0 items-center whitespace-nowrap gap-1.5 rounded-lg px-2.5 text-[13px]", auto ? "bg-primary-soft text-primary" : "text-muted-foreground hover:bg-accent")}
          >
            <ZapIcon className="size-3.5" /> <span className="hidden @[36rem]:inline">{auto ? "Auto" : "Ask first"}</span>
          </button>
        )}

        </div>
        <div className="flex shrink-0 items-center gap-1">

        {/* Live mode runs one model (the smart router, qwen/deepseek-v4.1-flash):
            show it as a label, not a picker. Mock mode keeps the prototype's. */}
        {tools && (IS_MOCK ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button className="inline-flex h-8 shrink-0 items-center whitespace-nowrap gap-1 rounded-lg px-2 text-[13px] text-foreground hover:bg-accent">
                <span className="max-w-[5.5rem] truncate @[28rem]:max-w-[11rem]">{model.model}</span> <ChevronDownIcon className="size-3.5 text-muted-foreground" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-64">
              {CATALOGUE.filter((p) => p.models.length).map((p) => (
                <React.Fragment key={p.id}>
                  <DropdownMenuLabel className="text-xs text-faint">{p.name}</DropdownMenuLabel>
                  {p.models.map((m) => (
                    <DropdownMenuItem key={m} onSelect={() => setModel({ provider: p.name, model: m })}>
                      {m} {m === model.model && <CheckIcon className="ml-auto" />}
                    </DropdownMenuItem>
                  ))}
                </React.Fragment>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : (
          <span title="Smart router picks the best model for each step" aria-label={`Model: ${LIVE_MODEL_NAME}`} data-model-id={LIVE_MODEL_ID} className="inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2 text-[13px] text-foreground">
            {LIVE_MODEL_NAME}
          </span>
        ))}

        {tools && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button className="hidden h-8 shrink-0 items-center gap-1 rounded-lg px-2 text-[13px] whitespace-nowrap text-muted-foreground hover:bg-accent @[24rem]:inline-flex" aria-label={`Effort: ${effort}`}>
              <GaugeIcon className="size-3.5" /> <span className="hidden @[46rem]:inline">{effort}</span>
              <ChevronDownIcon className="size-3.5" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuLabel className="text-xs text-faint">Effort</DropdownMenuLabel>
            {(["Low", "Medium", "High"] as const).map((e) => (
              <DropdownMenuItem key={e} onSelect={() => setEffort(e)}>
                {e} <span className="ml-3 text-xs text-faint">{e === "Low" ? "fast, cheap" : e === "Medium" ? "balanced" : "thinks longer"}</span>
                {e === effort && <CheckIcon className="ml-auto" />}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        )}

        {!home && tools && (
          <span title="Context used: 34%" className="mx-1 hidden @[26rem]:grid size-[18px] place-items-center rounded-full" style={{ background: "conic-gradient(var(--primary) 34%, var(--border) 0)" }}>
            <span className="size-3 rounded-full bg-card" />
          </span>
        )}

        {tools && (
        <button aria-label="Dictate" onClick={() => setRec({ start: Date.now(), mode: "dictate" })} className="grid size-8 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground">
          <MicIcon className="size-[18px]" />
        </button>
        )}
        <button aria-label="Send" onClick={() => void submit()} disabled={busy || disabled || (!text.trim() && !files.length)} className="grid size-8 shrink-0 place-items-center rounded-[10px] bg-foreground text-white hover:opacity-90 disabled:opacity-30">
          {busy ? <Loader2Icon className="size-[18px] animate-spin" /> : <ArrowUpIcon className="size-[18px]" />}
        </button>
        </div>
      </div>
    </div>
    {footer && <p className="mt-1.5 px-1 text-[11.5px] text-faint">{footer}</p>}
    </div>
  )
}
