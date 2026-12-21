"use client"

import { IS_MOCK } from "@/lib/data/client"
import { starters } from "@/lib/content-os/draft"
import { BrandPostPreviewCard } from "../content-os/shared"
import { AgentSteps, type PostActivity, usePostPrompt } from "../content-os/post-prompt"
import { TrendRun, TrendArtifact, ThreadPosts } from "./trend-run"

import { CampaignProposal } from "./campaign-proposal"
import { campaignTeam, parseCampaign, wantsCampaign } from "../../lib/chat-campaign"
import { LoadingState } from "../ui/loading-state"
import {
  Bookmark,
  Check,
  Copy,
  CornerDownRight,
  FilePlus,
  FileText,
  LoaderCircle,
  MoreHorizontal,
  PanelRight,
  PanelRightClose,
  Pencil,
  Reply,
  Smile,
  Star,
  Trash2,
  X,
} from "lucide-react"
import { Fragment, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react"
import {
  ChatArtifactCard,
  ChatBackgroundJobBar,
  ChatInlineConfirm,
  ChatMentionPill,
  ChatMessageActions,
  ChatReactionBadge,
  ChatReactionPicker,
  ChatScrollToBottom,
  ChatSystemJoin,
  decodeMultiAgentAnswer,
  extractDocumentArtifact,
  formatArtifactBytes,
  formatMultiAgentForCopy,
  formatMultiAgentForPreview,
  splitMentionSegments,
  type AgentContribution,
} from "../chat"
import { RR06_FILES } from "@/lib/rr06"
import { assistantFiles } from "@/lib/rr06-files/client"
import type { FileRef } from "@/lib/rr06-files/types"
import { AgentArt } from "../agent-art"
import { COMPANY_MENTION_AGENTS, findFixedAgent, mergeMentionAgents } from "../shell/agent-team"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "../ui/dropdown-menu"
import { Artifacts, type ArtifactBrandContext } from "./artifacts6"
import { useCompanyBrandMarks } from "../../lib/company-brand-mark"
import { useFiles } from "./attachments6"
import { Composer, type Draft } from "./composer6"
import "./conversation.css"
import { ChatPanel } from "./panel6"
import { Portrait } from "./portrait"
import { RichText } from "./rich6"
import { useAssistant, type Thread } from "./state"

export type Agent = { id: string; name: string; role: string }
export type Turn = {
  postIds?:string[]
  activity?: PostActivity
  id: string
  prompt: string
  answer: string
  sent: string
  bookmarked: boolean
  reaction?: string
  meta?: { mentions?: string[]; reply?: string; usage?: { totalTokens: number } }
}
export type MemoryState = { revision: number; memory: string[]; summary: string; through_id: string | null }
type Inspect = { agents: Agent[]; model: string; used: number; budget: number; unit: string; included: string[] }
type Page = { turns: Turn[]; more: boolean; context: MemoryState }
type ActionKind = "react" | "bookmark" | "remove"
type PendingDraft = Draft & { replyPreview?: string; refs?: FileRef[] }

const EMPTY: MemoryState = { revision: 0, memory: [], summary: "", through_id: null }

const msgOf = (e: unknown) => (e instanceof Error ? e.message : String(e))

const fmt = (n: number, unit: string) =>
  unit !== "bytes"
    ? `${n.toLocaleString()} ${unit}`
    : n >= 1048576
      ? `${(n / 1048576).toFixed(1)} MB`
      : n >= 1024
        ? `${(n / 1024).toFixed(1)} KB`
        : `${n} B`

const readDraft = (k: string): Draft => {
  try {
    const raw = sessionStorage.getItem(k)
    if (raw) {
      const d = JSON.parse(raw) as Draft
      return { text: d.text ?? "", mentions: Array.isArray(d.mentions) ? d.mentions : [], reply: d.reply, id: d.id }
    }
  } catch {}
  return { text: "", mentions: [] }
}

export function AssistantAuthorButton({
  avatar,
  name,
  onEdit,
}: {
  avatar: number
  name: string
  onEdit: () => void
}) {
  return (
    <button
      type="button"
      className="rr6-author-btn"
      onClick={onEdit}
      aria-label={`Edit ${name} profile`}
      title={`Edit ${name} profile & settings`}
    >
      <span className="rr6-avatar">
        <Portrait index={avatar} />
      </span>
      <strong className="rr6-author-name">{name}</strong>
    </button>
  )
}

export function AssistantAuthorIdentity({
  contribution,
  avatar,
  name,
  onEdit,
}: {
  contribution?: { id: string; name: string; role: string } | null
  avatar: number
  name: string
  onEdit: () => void
}) {
  if (!contribution) {
    return <AssistantAuthorButton avatar={avatar} name={name} onEdit={onEdit} />
  }
  const fixed = findFixedAgent(contribution.id)
  return (
    <>
      <span className="rr6-avatar rr6-avatar--specialist" aria-hidden="true">
        {fixed ? (
          <AgentArt id={fixed.id} size={26} />
        ) : (
          <span className="rr6-specialist-initial">{contribution.name.slice(0, 1).toUpperCase()}</span>
        )}
      </span>
      <strong className="rr6-author-name">{contribution.name}</strong>
      {contribution.role && <span className="rr6-specialist-role">{contribution.role}</span>}
    </>
  )
}

export function PendingAssistantTurn({
  agentSteps,
  mentionAgents,
  avatar,
  name,
  onEdit,
  showBackgroundMove,
  backgroundMoveDisabled,
  onMoveToBackground,
}: {
  agentSteps?: React.ReactNode
  mentionAgents: Agent[]
  avatar: number
  name: string
  onEdit: () => void
  showBackgroundMove: boolean
  backgroundMoveDisabled: boolean
  onMoveToBackground: () => void
}) {
  const thinking = useAssistant()?.thinking
  const singleAgent = mentionAgents.length === 1 ? mentionAgents[0] : null
  return (
    <article
      className={`rr-chat-turn rr6-msg-assistant msg rr6-thinking-turn typing${singleAgent ? " rr6-msg-specialist" : ""}`}
      role="status"
      aria-live="polite"
      data-specialist={singleAgent?.id}
    >
      <div className="rr6-by by">
        <AssistantAuthorIdentity
          contribution={singleAgent}
          avatar={avatar}
          name={name}
          onEdit={onEdit}
        />
      </div>
      {agentSteps || <div className="rr6-thinking">
        <span className="rr6-thinking-dots" aria-hidden="true">
          <span />
          <span />
          <span />
        </span>
        <span className="rr6-thinking-text">
          {singleAgent
            ? `${singleAgent.name} is responding…`
            : mentionAgents.length > 0
              ? `${mentionAgents.map((a) => a.name).join(", ")} & ${name} are collaborating…`
              : thinking || "Thinking…"}
        </span>
        {showBackgroundMove && (
          <button
            type="button"
            className="rr6-bg-move-link backgroundMove"
            onClick={onMoveToBackground}
            disabled={backgroundMoveDisabled}
          >
            Run in background
          </button>
        )}
      </div>}
    </article>
  )
}

export function SpecialistTurn({
  contribution,
  copied,
  expanded,
  saving,
  coverUrl,
  onCopy,
  onToggleExpand,
  onOpenArtifact,
}: {
  contribution: AgentContribution
  copied: boolean
  expanded: boolean
  saving?: boolean
  coverUrl?: string | null
  onCopy: () => void
  onToggleExpand: () => void
  onOpenArtifact?: (doc: NonNullable<ReturnType<typeof extractDocumentArtifact>>) => void
}) {
  const fixed = findFixedAgent(contribution.id)
  const detectedDoc = RR06_FILES && onOpenArtifact ? extractDocumentArtifact(contribution.answer) : null

  return (
    <article
      className="rr-chat-turn rr6-msg-assistant rr6-msg-specialist msg"
      data-specialist={contribution.id}
    >
      <div className="rr6-by by">
        <span className="rr6-avatar rr6-avatar--specialist" aria-hidden="true">
          {fixed ? (
            <AgentArt id={fixed.id} size={26} />
          ) : (
            <span className="rr6-specialist-initial">{contribution.name.slice(0, 1).toUpperCase()}</span>
          )}
        </span>
        <strong className="rr6-author-name">{contribution.name}</strong>
        {contribution.role && <span className="rr6-specialist-role">{contribution.role}</span>}
      </div>

      <div className="rr6-md-wrap md">
        <RichText text={detectedDoc && !expanded ? detectedDoc.lead : contribution.answer} />
      </div>

      {detectedDoc && onOpenArtifact && (
        <div className="rr-chat-artifact-stack">
          <ChatArtifactCard
            title={detectedDoc.title}
            kind={detectedDoc.kind}
            coverUrl={coverUrl}
            sizeLabel={formatArtifactBytes(detectedDoc.sizeBytes)}
            opening={saving}
            onOpen={() => onOpenArtifact(detectedDoc)}
          />
          <button type="button" className="rr-chat-artifact-toggle" onClick={onToggleExpand}>
            {expanded ? "Collapse to card" : "Show full text in chat"}
          </button>
        </div>
      )}

      <ChatMessageActions className="actions">
        <button
          type="button"
          className="rr-chat-action-btn"
          aria-label={`Copy ${contribution.name}'s reply`}
          title={`Copy ${contribution.name}'s reply`}
          onClick={onCopy}
        >
          {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
        </button>
      </ChatMessageActions>
    </article>
  )
}

export function Conversation({ chat }: { chat: Thread }) {
  const { data, org, project, getToken, request, reload, edit, draftKey, mark } = useAssistant()!
  const { name, avatar } = data!.profile!
  const brandMarks = useCompanyBrandMarks([org])
  const activeBrandMark = brandMarks[org.id]
  const isWorkOptionalOrg = /workoptional/i.test(`${org.name} ${org.slug}`)
  const activeProjectName = project ? org.projects.find((p) => p.id === project)?.name : undefined
  const artifactBrand: ArtifactBrandContext = {
    name: org.name,
    logoUrl: activeBrandMark?.logoUrl ?? org.logoUrl ?? (isWorkOptionalOrg ? "/demo/workoptional/logo-wave.png" : null),
    color: activeBrandMark?.color ?? org.color ?? (isWorkOptionalOrg ? "#1B2A4A" : null),
    coverUrl: activeBrandMark?.coverUrl ?? (isWorkOptionalOrg ? "/demo/workoptional/art-moonbridge.jpg" : null),
    eyebrow: activeProjectName || "Company workspace",
  }
  const brief = IS_MOCK ? chat.postBrief : undefined
  const key = draftKey(chat.id, chat.project_id) + ":6"

  const [turns, setTurns] = useState<Turn[]>([])
  const [ctx, setCtx] = useState<MemoryState>(EMPTY)
  const [more, setMore] = useState(false)
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState("")
  const [sendErr, setSendErr] = useState("")
  const [busy, setBusy] = useState(false)
  const [pending, setPending] = useState<PendingDraft | null>(null)
  const [tab, setTabState] = useState(()=>{
    const post=IS_MOCK && typeof window!=="undefined" && sessionStorage.getItem("wo.openPost."+chat.id)
    return post?"post:"+post:brief && window.innerWidth >= 1024 ? "post:new" : ""
  })
  useEffect(()=>{if(IS_MOCK)sessionStorage.removeItem("wo.openPost."+chat.id)},[chat.id])
  const lastTabRef = useRef(RR06_FILES ? "files" : "activity")
  const setTab = (next: string | ((prev: string) => string)) => {
    setTabState((prev) => {
      const resolved = typeof next === "function" ? next(prev) : next
      if (resolved) lastTabRef.current = resolved.startsWith("post:") ? "files" : resolved
      return resolved
    })
  }
  const togglePanel = () => {
    setTab((cur) => {
      if (cur) return ""
      setSelected("")
      return lastTabRef.current
    })
  }
  const [agents, setAgents] = useState<Agent[]>(() => COMPANY_MENTION_AGENTS.map((a) => ({ ...a })))
  const [model, setModel] = useState("")
  const [usage, setUsage] = useState("")
  const [ratio, setRatio] = useState(0)
  const [editing, setEditing] = useState(false)
  const [title, setTitle] = useState(chat.title)
  const [picker, setPicker] = useState("")
  const [menuId, setMenuId] = useState("")
  const [confirmId, setConfirmId] = useState("")
  const pickerBtnRef = useRef<HTMLButtonElement | null>(null)
  const [copiedKey, setCopiedKey] = useState("")
  const [flashedId, setFlashedId] = useState("")
  const [awayFromBottom, setAwayFromBottom] = useState(false)
  const [hasUnread, setHasUnread] = useState(false)
  const [draft, setDraftState] = useState<Draft>(() => {
    const saved = readDraft(key)
    return !saved.text && brief?.text ? {...saved,text:brief.text} : saved
  })
  const draftRef = useRef<Draft>(draft)
  const failedDraftRef = useRef<{ draft: Draft; refs: FileRef[] } | null>(null)

  const files = useFiles({ org: org.id, project: chat.project_id, thread: chat.id }, getToken, key + ":files", RR06_FILES)
  const postPrompt=usePostPrompt(!!brief,brief?.media,brief?.platform,files.uploadMany)
  const saveIds = useRef(new Map<string, string>())
  const [savingId, setSavingId] = useState("")
  const [selected, setSelected] = useState("")
  const [expandedTurns, setExpandedTurns] = useState<Record<string, boolean>>({})

  useEffect(() => {
    try {
      const pendingArtifact = sessionStorage.getItem("rr.pin.pendingArtifact")
      if (!pendingArtifact) return
      sessionStorage.removeItem("rr.pin.pendingArtifact")
      setTab(RR06_FILES ? "files" : "activity")
      setSelected(pendingArtifact)
    } catch {
      /* ignore */
    }
  }, [chat.id])

  const feed = useRef<HTMLDivElement>(null)
  const near = useRef(true)
  const first = useRef(true)
  const prevTurnCount = useRef(0)
  const seq = useRef(0)
  const abortRef = useRef<AbortController | null>(null)
  const alive = useRef(true)
  const chanRef = useRef<BroadcastChannel | null>(null)

  const orgName = org.name
  const projectName = org.projects.find((p) => p.id === project)?.name
  const scope = [orgName, projectName].filter(Boolean).join(" / ")
  const draftBytes = new TextEncoder().encode(draft.text).length

  const setDraft = (d: Draft) => {
    draftRef.current = d
    setDraftState(d)
    try {
      if (d.text || d.mentions.length) sessionStorage.setItem(key, JSON.stringify(d))
      else sessionStorage.removeItem(key)
    } catch {}
    mark((x) => x + 1)
  }

  const restoreDraftIfEmpty = (saved: Draft, savedRefs?: FileRef[]) => {
    const current = draftRef.current
    if (!current.text.trim() && !current.reply && current.mentions.length === 0) {
      setDraft(saved)
      if (RR06_FILES && savedRefs?.length) {
        for (const r of savedRefs) files.attach(r)
      }
    }
  }

  function stripOuter(raw: string, ext: "md" | "html"): string {
    let out = raw.trim()
    const fence = out.match(/^```[^\n]*\n([\s\S]*?)\n?```$/)
    if (fence) out = fence[1].trim()
    if (ext === "html") {
      const html = out.match(/<html[^>]*>([\s\S]*?)<\/html>/i)
      if (html) out = html[1].trim()
    }
    return out
  }

  function answerBodyFor(t: Turn): string {
    const d = decodeMultiAgentAnswer(t.answer)
    if (d.contributions.length === 1 && !d.summary.trim()) return d.contributions[0].answer
    return formatMultiAgentForCopy(t.answer, name)
  }

  async function saveAnswer(
    t: Turn,
    ext: "md" | "html",
    customFilename?: string,
    customContent?: string,
    preview = true,
  ) {
    if (savingId) return
    const saveKey = `${t.id}:${ext}:${customFilename ?? ""}`
    let id = saveIds.current.get(saveKey)
    if (!id) {
      id = crypto.randomUUID()
      saveIds.current.set(saveKey, id)
    }
    const body = customContent ?? stripOuter(answerBodyFor(t), ext)
    const filename = customFilename ?? `answer-${t.id.slice(0, 8)}.${ext}`
    const file = new File([body], filename, {
      type: ext === "html" ? "text/html" : "text/markdown",
    })
    setSavingId(t.id)
    setErr("")
    try {
      const api = await files.client()
      const version = await api.save(file, id, t.id)
      await files.refresh()
      if (preview) {
        setSelected(version.revision)
        setTab("files")
      }
      return version.revision
    } catch (e) {
      setErr(msgOf(e))
    } finally {
      setSavingId("")
    }
  }

  async function call<T>(payload: object): Promise<T> {
    const p = payload as { kind?: string; before?: string }
    const r = await request<T>({ op: "conversation", thread: chat.id, ...payload })
    if (p.kind === "page") {
      const page = r as unknown as Page
      setMore(page.more)
      setCtx(page.context)
      if (p.before) {
        const el = feed.current
        const h = el?.scrollHeight ?? 0
        setTurns((ts) => [...page.turns, ...ts])
        requestAnimationFrame(() => {
          if (el && feed.current === el) el.scrollTop += el.scrollHeight - h
        })
      } else {
        setTurns(page.turns)
      }
    }
    return r
  }

  const inspect = async () => {
    try {
      const r = await request<Inspect>({ op: "conversation", kind: "inspect", thread: chat.id })
      setAgents(mergeMentionAgents(r.agents))
      setModel(r.model)
      setRatio(r.budget > 0 ? Math.min(1, r.used / r.budget) : 0)
      setUsage(`${fmt(r.used, r.unit)} / ${fmt(r.budget, r.unit)}`)
    } catch {}
  }

  const load = async () => {
    setLoading(true)
    setErr("")
    try {
      await call<Page>({ kind: "page" })
    } catch (e) {
      setErr(msgOf(e))
    } finally {
      setLoading(false)
    }
  }

  const init = useEffectEvent(() => {
    void load()
    void inspect()
  })

  const changed = useEffectEvent(() => {
    void reload()
    void call<Page>({ kind: "page" }).catch((e) => setErr(msgOf(e)))
    void inspect()
  })

  useEffect(() => {
    alive.current = true
    let live = true
    queueMicrotask(() => {
      if (live) void init()
    })
    const ch = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("rr6:" + key) : null
    if (ch) {
      chanRef.current = ch
      ch.onmessage = () => changed()
    }
    return () => {
      live = false
      abortRef.current?.abort()
      abortRef.current = null
      alive.current = false
      ch?.close()
      chanRef.current = null
    }
  }, [key])

  useLayoutEffect(() => {
    const el = feed.current
    if (!el) return
    if (first.current && turns.length) {
      first.current = false
      prevTurnCount.current = turns.length
      el.scrollTop = el.scrollHeight
      return
    }
    if (near.current) {
      el.scrollTop = el.scrollHeight
      prevTurnCount.current = turns.length
    } else if (turns.length > prevTurnCount.current) {
      prevTurnCount.current = turns.length
      queueMicrotask(() => setHasUnread(true))
    }
  }, [turns, pending])

  const scrollToBottom = () => {
    const el = feed.current
    if (!el) return
    near.current = true
    setAwayFromBottom(false)
    setHasUnread(false)
    el.scrollTo({ top: el.scrollHeight, behavior: "smooth" })
  }

  const jumpToTurn = (turnId: string) => {
    const el = feed.current?.querySelector<HTMLElement>(`[data-turn-answer="${turnId}"], [data-id="${turnId}"]`)
    if (!el) return
    el.scrollIntoView({ behavior: "smooth", block: "center" })
    setFlashedId(turnId)
    setTimeout(() => setFlashedId((cur) => (cur === turnId ? "" : cur)), 1500)
  }

  const stop = () => {
    const stopped = pending
    seq.current++
    abortRef.current?.abort()
    abortRef.current = null
    setBusy(false)
    setPending(null)
    if (stopped) {
      restoreDraftIfEmpty(
        { text: stopped.text, mentions: stopped.mentions, reply: stopped.reply, id: stopped.id },
        stopped.refs,
      )
    }
  }

  type BackgroundJob = { control: AbortController; draft: Draft; refs: FileRef[] }
  const [job, setJob] = useState<BackgroundJob | null>(null)
  const jobRef = useRef<BackgroundJob | null>(null)
  const [failedJob, setFailedJob] = useState<Pick<BackgroundJob, "draft" | "refs"> | null>(null)

  useEffect(
    () => () => {
      jobRef.current?.control.abort()
    },
    [],
  )

  function moveToBackground() {
    const ac = abortRef.current
    const moving = pending
    if (!moving || !ac || jobRef.current) return
    ++seq.current
    const nextJob: BackgroundJob = { control: ac, draft: moving, refs: [...(moving.refs ?? [])] }
    jobRef.current = nextJob
    setJob(nextJob)
    if (abortRef.current === ac) abortRef.current = null
    setPending(null)
    setBusy(false)
  }

  const send = async (override?: { draft: Draft; refs?: FileRef[] }) => {
    if (busy || files.uploading || abortRef.current) return
    const source = override?.draft ?? draftRef.current
    const text = source.text.trim()
    if (!text) return
    if (IS_MOCK && !postPrompt.active && /founder|shortlist|narrow|revise|keep only|charity|select|trend|focus/i.test(text) &&
        !window.dispatchEvent(new CustomEvent("wo:shortlist",{cancelable:true,detail:text}))) {
      setDraft({text:"",mentions:[]})
      return
    }
    const submittedRefs: FileRef[] = override?.refs ? [...override.refs] : [...files.refs]
    const submittedDraft: Draft = { ...source, text, mentions: [...source.mentions], id: source.id ?? crypto.randomUUID() }
    const replyTarget = submittedDraft.reply ? turns.find((x) => x.id === submittedDraft.reply) : undefined
    const nextPending: PendingDraft = {
      ...submittedDraft,
      replyPreview: replyTarget ? formatMultiAgentForPreview(replyTarget.answer, 100) : undefined,
      refs: submittedRefs.length ? submittedRefs : undefined,
    }
    failedDraftRef.current = null
    setDraft({ text: "", mentions: [] })
    if (RR06_FILES) files.clear()
    setSendErr("")
    setBusy(true)
    setPending(nextPending)
    near.current = true
    setAwayFromBottom(false)
    setHasUnread(false)
    const ac = new AbortController()
    abortRef.current = ac
    const my = ++seq.current
    try {
      const generated=IS_MOCK && postPrompt.active ? await postPrompt.generate({
        orgSlug:org.slug,projectId:chat.project_id??org.projects[0].id,threadId:chat.id,turnId:submittedDraft.id,
        campaignId:brief?.campaignId,campaignName:brief?.campaignName,
        groupTitle:brief ? text.slice(0,54) : chat.title,prompt:text
      },ac.signal) : undefined
      if(generated) setTab("post:"+generated.posts[0].id)
      await request(
        {
          op: "conversation",
          thread: chat.id,
          kind: "send",
          id: submittedDraft.id,
          ...(generated?{postIds:generated.posts.map(p=>p.id),activity:generated.activity}:{}),
          prompt: submittedDraft.text,
          mentions: submittedDraft.mentions,
          ...(submittedRefs.length ? { refs: submittedRefs } : {}),
          reply: submittedDraft.reply,
          mode: "chat",
        },
        ac.signal,
      )
      const activeJob = jobRef.current
      if (activeJob?.control === ac) {
        if (alive.current && !ac.signal.aborted) {
          await call<Page>({ kind: "page" })
          if (alive.current && !ac.signal.aborted) {
            reload()
            inspect()
            files.refresh()
            chanRef.current?.postMessage("sync")
          }
        }
        return
      }
      if (ac.signal.aborted || !alive.current || my !== seq.current) return
      if (RR06_FILES) {
        files.refresh()
      }
      try {
        await call<Page>({ kind: "page" })
      } catch (e) {
        setErr(msgOf(e))
      }
      reload()
      inspect()
      chanRef.current?.postMessage("sync")
    } catch (e) {
      const failed = jobRef.current
      if (failed?.control === ac) {
        if (alive.current) {
          setErr(msgOf(e))
          setFailedJob({ draft: failed.draft, refs: failed.refs })
        }
        return
      }
      if (ac.signal.aborted || !alive.current || my !== seq.current) return
      failedDraftRef.current = { draft: submittedDraft, refs: submittedRefs }
      restoreDraftIfEmpty(submittedDraft, submittedRefs)
      setSendErr(msgOf(e))
    } finally {
      const doneJob = jobRef.current
      if (doneJob?.control === ac) {
        jobRef.current = null
        if (alive.current) setJob((current) => (current?.control === ac ? null : current))
      }
      if (my === seq.current) {
        setBusy(false)
        setPending(null)
        abortRef.current = null
      }
    }
  }

  const act = async (kind: ActionKind, id: string, value: string | boolean) => {
    setPicker("")
    setConfirmId("")
    try {
      await call<unknown>({ kind, id, value })
      chanRef.current?.postMessage({ type: "sync" })
      await call<Page>({ kind: "page" })
    } catch (e) {
      setErr(msgOf(e))
    }
  }

  const refresh = (): void => {
    call<Page>({ kind: "page" }).catch((e) => setErr(msgOf(e)))
    inspect()
  }

  const rename = async () => {
    setEditing(false)
    const t = title.trim()
    if (!t || t === chat.title) {
      setTitle(chat.title)
      return
    }
    try {
      await request({ op: "edit", thread: chat.id, title: t })
      reload()
    } catch (e) {
      setTitle(chat.title)
      setErr(msgOf(e))
    }
  }

  const toggleStar = async () => {
    try {
      await request({ op: "edit", thread: chat.id, starred: !chat.starred })
      reload()
    } catch (e) {
      setErr(msgOf(e))
    }
  }

  const copyText = async (copyId: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopiedKey(copyId)
      setTimeout(() => setCopiedKey((cur) => (cur === copyId ? "" : cur)), 1300)
    } catch {}
  }

  const editTurn = (t: Turn) => {
    setDraft({ text: t.prompt, mentions: t.meta?.mentions ?? [], reply: t.meta?.reply })
    document.getElementById("draft")?.focus()
    near.current = true
    setAwayFromBottom(false)
    feed.current?.scrollTo({ top: feed.current.scrollHeight, behavior: "smooth" })
  }

  const replyTo = (t: Turn) => {
    setDraft({ ...draft, reply: t.id, id: undefined })
    document.getElementById("draft")?.focus()
    near.current = true
    setAwayFromBottom(false)
    feed.current?.scrollTo({ top: feed.current.scrollHeight, behavior: "smooth" })
  }

  const participants: Agent[] = []
  const seenParticipants = new Set<string>()
  for (const turn of turns) {
    const decodedTurn = decodeMultiAgentAnswer(turn.answer)
    for (const c of decodedTurn.contributions) {
      if (!seenParticipants.has(c.id)) {
        seenParticipants.add(c.id)
        participants.push({ id: c.id, name: c.name, role: c.role })
      }
    }
    for (const id of turn.meta?.mentions ?? []) {
      if (!seenParticipants.has(id)) {
        const found = agents.find((a) => a.id === id) ?? findFixedAgent(id)
        if (found) {
          seenParticipants.add(id)
          participants.push({ id: found.id, name: found.name, role: found.role })
        }
      }
    }
  }

  const pendingMentionAgents = pending
    ? (project && !pending.mentions.length && wantsCampaign(pending.text) ? campaignTeam(agents) : pending.mentions)
        .map((id) => agents.find((a) => a.id === id) ?? findFixedAgent(id))
        .filter((a): a is Agent => !!a)
    : []

  const draftReplyTarget = draft.reply ? turns.find((t) => t.id === draft.reply) : undefined
  const draftReplyPreview = draft.reply
    ? (draftReplyTarget ? formatMultiAgentForPreview(draftReplyTarget.answer, 100) : "") ||
      "Previous answer"
    : undefined

  return (
    <div className="rr6">
      <main className="rr6-main">
        <header id="bar" className="rr6-bar">
          <div className="rr6-title-group title">
            <button
              type="button"
              className={`rr6-star-btn${chat.starred ? " is-starred" : ""}`}
              onClick={toggleStar}
              title={chat.starred ? "Unstar thread" : "Star thread"}
              aria-label={chat.starred ? "Unstar thread" : "Star thread"}
              aria-pressed={chat.starred}
            >
              <Star size={16} fill={chat.starred ? "currentColor" : "none"} aria-hidden="true" />
            </button>
            {editing ? (
              <div className="rr6-rename-form">
                <input
                  autoFocus
                  maxLength={100}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void rename()
                    if (e.key === "Escape") {
                      setTitle(chat.title)
                      setEditing(false)
                    }
                  }}
                  aria-label="Thread title"
                />
                <button type="button" className="rr-chat-action-btn" aria-label="Save title" onClick={() => void rename()}>
                  <Check size={15} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="rr-chat-action-btn"
                  aria-label="Cancel rename"
                  onClick={() => {
                    setTitle(chat.title)
                    setEditing(false)
                  }}
                >
                  <X size={15} aria-hidden="true" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="rr6-rename-btn rename"
                onClick={() => {
                  setTitle(chat.title)
                  setEditing(true)
                }}
                title="Rename thread"
              >
                <h1>{chat.title || "Untitled"}</h1>
                <Pencil size={13} className="rr6-rename-pencil" aria-hidden="true" />
              </button>
            )}
            {(() => {
              const ctxName = chat.project_id
                ? (org.projects.find((p) => p.id === chat.project_id)?.name ?? chat.label)
                : null
              if (!ctxName) return null
              return (
                <span
                  data-testid="chat-thread-project-context"
                  title={`Chat context: ${ctxName}`}
                  className="ml-1 inline-flex max-w-[180px] shrink-0 items-center truncate rounded-full border border-border/80 bg-muted/60 px-2 py-0.5 text-[11px] font-medium text-muted-foreground"
                >
                  {ctxName}
                </span>
              )
            })()}
          </div>

          <div className="rr6-tabs tabs">
            {participants.length > 0 && (
              <button
                type="button"
                className={`rr6-roster-btn${tab === "people" ? " is-active" : ""}`}
                aria-label={`Thread participants (${participants.length}): ${participants.map((p) => p.name).join(", ")}. Open People tab`}
                title={`Participants: ${participants.map((p) => p.name).join(", ")} — open People`}
                onClick={() => setTab("people")}
              >
                <span className="rr6-roster-avatars" aria-hidden="true">
                  {participants.slice(0, 4).map((p) => {
                    const fixed = findFixedAgent(p.id)
                    return (
                      <span key={p.id} className="rr6-roster-avatar">
                        {fixed ? (
                          <AgentArt id={fixed.id} size={22} />
                        ) : (
                          <span className="rr6-roster-initial">{p.name.slice(0, 1).toUpperCase()}</span>
                        )}
                      </span>
                    )
                  })}
                </span>
                {participants.length > 4 && (
                  <span className="rr6-roster-more">+{participants.length - 4}</span>
                )}
              </button>
            )}
            <button
              type="button"
              className={`rr6-panel-toggle${tab ? " is-active on" : ""}`}
              aria-label={tab ? "Close workspace panel" : "Open workspace panel"}
              aria-expanded={!!tab}
              title={tab ? "Close panel" : "Open panel (Files, Activity, Memory, People)"}
              onClick={togglePanel}
            >
              {tab ? <PanelRightClose size={17} aria-hidden="true" /> : <PanelRight size={17} aria-hidden="true" />}
              {RR06_FILES && (files.list?.outputs?.length ?? 0) + (files.list?.inputs?.length ?? 0) > 0 && (
                <span className="rr6-panel-toggle-badge">
                  {(files.list?.outputs?.length ?? 0) + (files.list?.inputs?.length ?? 0)}
                </span>
              )}
            </button>
          </div>
        </header>

        <div
          id="feed"
          className="rr6-feed"
          ref={feed}
          onScroll={(e) => {
            const el = e.currentTarget
            const isNear = el.scrollHeight - el.scrollTop - el.clientHeight < 96
            near.current = isNear
            setAwayFromBottom(!isNear)
            if (isNear) setHasUnread(false)
          }}
        >
          <div id="messages" className="rr6-messages">
            {brief && !loading && !turns.length && !pending && (
              <section className="mx-auto w-full max-w-xl space-y-4 px-3 pt-6">
                <p className="text-xs font-medium text-muted-foreground">{brief.campaignName || "WorkOptional.ai"}</p>
                <h2 className="text-xl font-semibold tracking-tight">What should we post?</h2>
                <p className="text-sm text-muted-foreground">Tell me your angle and channels. Add photos from Brand Assets with + or let Ollie choose the artwork.</p>
                <div className="flex flex-wrap gap-2">{starters.map(text=>
                  <button key={text} disabled={busy} className="rounded-full border bg-white px-3 py-2 text-left text-xs font-medium hover:bg-zinc-50"
                    onClick={()=>void send({draft:{text, mentions:[]}})}>{text}</button>
                )}</div>
              </section>
            )}
            {more && !loading && (
              <button
                type="button"
                className="rr6-load-more more"
                onClick={() => {
                  const b = turns[0]?.id
                  if (b) call<Page>({ kind: "page", before: b }).catch((e) => setErr(msgOf(e)))
                }}
              >
                Load earlier messages
              </button>
            )}

            {loading && !turns.length && (
              <LoadingState label="Loading conversation" />
            )}

            {err && (
              <div className="rr6-state rr6-state--error state error" role="alert">
                <span>{err}</span>
                <button type="button" onClick={load}>
                  Retry
                </button>
              </div>
            )}

            {turns.map((t) => {
              const replyTarget = t.meta?.reply ? turns.find((x) => x.id === t.meta?.reply) : undefined
              const replyTargetPreview = replyTarget
                ? formatMultiAgentForPreview(replyTarget.answer, 100) || "Previous answer"
                : "Previous answer"
              const decoded = decodeMultiAgentAnswer(t.answer)
              const hasSpecialists = decoded.contributions.length > 0
              const isDirectSpecialist = decoded.contributions.length === 1 && !decoded.summary.trim()
              const directContribution = isDirectSpecialist ? decoded.contributions[0] : null
              const showMultiAgent = hasSpecialists && !isDirectSpecialist
              const displayAnswer = directContribution ? directContribution.answer : decoded.summary
              const mentionedAgents = (t.meta?.mentions ?? [])
                .map((id) => agents.find((a) => a.id === id) ?? findFixedAgent(id))
                .filter((a): a is Agent => !!a)
              const turnBindings = files.list.bindings.filter((b) => b.message === t.id)
              const savedVersions = (files.list?.outputs ?? []).filter((v) => v.message === t.id && !v.file.startsWith("post-"))
              const proposal = RR06_FILES && project && chat.project_id === project && wantsCampaign(t.prompt)
                ? parseCampaign(displayAnswer) : undefined
              const detectedDoc = RR06_FILES ? extractDocumentArtifact(displayAnswer) : null
              const isExpanded = Boolean(expandedTurns[t.id])
              const primarySaved = savedVersions[0]
              const extraSaved = detectedDoc ? savedVersions.slice(1) : savedVersions

              return (
                <Fragment key={t.id}>
                  <div className="rr-chat-turn rr6-user-turn">
                    {turnBindings.length > 0 && (
                      <div className="rr6-user-files user-files">
                        {turnBindings.flatMap((b) =>
                          (Array.isArray(b.refs) ? b.refs : b.refs ? [b.refs] : []).map((ref) => {
                            const rev = typeof ref === "string" ? ref : ref.revision
                            const v = files.list.versions.find((vv) => vv.revision === rev)
                            return v ? (
                              <button
                                key={v.revision}
                                type="button"
                                className="rr6-user-file-card file-card"
                                onClick={() => {
                                  setSelected(v.revision)
                                  setTab("files")
                                }}
                              >
                                <FileText size={14} aria-hidden="true" />
                                <span className="rr6-user-file-name file-name">{v.name}</span>
                                <span className="rr6-user-file-ver file-ver">v{v.version}</span>
                                {ref.pin && <span className="rr6-user-file-tag file-pin">Pinned</span>}
                                {ref.quote && (
                                  <span className="rr6-user-file-tag file-quote">{ref.quote.text.slice(0, 32)}</span>
                                )}
                              </button>
                            ) : null
                          }),
                        )}
                      </div>
                    )}

                    <article className="rr6-msg-mine msg mine" data-id={t.id}>
                      <div className="rr6-bubble bubble">
                        {t.meta?.reply && (
                          <button
                            type="button"
                            className="rr6-reply-quote reply-summary"
                            disabled={!replyTarget}
                            onClick={() => replyTarget && jumpToTurn(replyTarget.id)}
                            title={replyTarget ? "Jump to referenced message" : "Referenced message is earlier in history"}
                          >
                            <CornerDownRight size={12} aria-hidden="true" />
                            <span>{replyTargetPreview}</span>
                          </button>
                        )}
                        <UserText t={t} agents={agents} />
                      </div>
                    </article>

                    <ChatMessageActions align="end">
                      <button
                        type="button"
                        className="rr-chat-action-btn"
                        aria-label="Copy prompt"
                        title="Copy prompt"
                        onClick={() => void copyText(`u:${t.id}`, t.prompt)}
                      >
                        {copiedKey === `u:${t.id}` ? (
                          <Check size={14} aria-hidden="true" />
                        ) : (
                          <Copy size={14} aria-hidden="true" />
                        )}
                      </button>
                      <button
                        type="button"
                        className="rr-chat-action-btn"
                        aria-label="Edit prompt"
                        title="Edit prompt in composer"
                        onClick={() => editTurn(t)}
                      >
                        <Pencil size={14} aria-hidden="true" />
                      </button>
                    </ChatMessageActions>
                  </div>

                  {showMultiAgent && (
                    <>
                      <ChatSystemJoin
                        agents={decoded.contributions.map((c) => ({ id: c.id, name: c.name }))}
                        text={`+ ${decoded.contributions.map((c) => c.name).join(", ")} joined this turn`}
                      />
                      {decoded.contributions.map((c) => {
                        const specKey = `${t.id}:spec:${c.id}`
                        return (
                          <SpecialistTurn
                            key={specKey}
                            contribution={c}
                            copied={copiedKey === `s:${specKey}`}
                            expanded={Boolean(expandedTurns[specKey])}
                            saving={savingId === t.id}
                            coverUrl={artifactBrand.coverUrl}
                            onCopy={() => void copyText(`s:${specKey}`, c.answer)}
                            onToggleExpand={() =>
                              setExpandedTurns((prev) => ({ ...prev, [specKey]: !prev[specKey] }))
                            }
                            onOpenArtifact={(doc) =>
                              void saveAnswer(t, doc.kind, doc.filename, doc.content)
                            }
                          />
                        )
                      })}
                    </>
                  )}

                  <article
                    className={`rr-chat-turn rr6-msg-assistant msg${isDirectSpecialist ? " rr6-msg-specialist" : ""}${flashedId === t.id ? " rr-flash" : ""}`}
                    data-turn-answer={t.id}
                    data-specialist={directContribution?.id}
                  >
                    <div className="rr6-by by">
                      <AssistantAuthorIdentity
                        contribution={directContribution}
                        avatar={avatar}
                        name={name}
                        onEdit={() => edit(true)}
                      />
                      {t.bookmarked && (
                        <span className="rr6-bookmarked-badge" title="Bookmarked" aria-label="Bookmarked">
                          <Bookmark size={12} fill="currentColor" aria-hidden="true" />
                        </span>
                      )}
                      {!hasSpecialists && mentionedAgents.length > 0 && (
                        <span className="rr6-mentioned-inline" aria-label="Consulted agents">
                          {mentionedAgents.map((a) => (
                            <span key={a.id} className="rr6-mentioned-tag" title={a.role}>
                              @{a.name}
                            </span>
                          ))}
                        </span>
                      )}
                    </div>

                    {t.activity && <AgentSteps {...t.activity} />}
                    <div className="rr6-md-wrap md">
                      <RichText text={detectedDoc && !isExpanded ? detectedDoc.lead : displayAnswer} />
                    </div>

                    {t.postIds && <ThreadPosts org={org} thread={chat.id} turnId={t.id} onOpen={id=>setTab("post:"+id)}/>}
                    {(t.id === "turn-org-posts" || t.id === "turn-book2-posts") &&
                      <ThreadPosts org={org} thread={chat.id} onOpen={id=>setTab("post:"+id)} />}
                    {t.id === "turn-trend-engine" && <TrendRun org={org} onOpen={id=>setTab("post:"+id)} />}
                    {proposal && (
                      <CampaignProposal plan={proposal} turn={t.id}
                        save={async () => savedVersions.find(v => v.name === "campaign-brief.md")?.revision ??
                          saveAnswer(t, "md", "campaign-brief.md", displayAnswer, false)} />
                    )}
                    {detectedDoc && (
                      <div className="rr-chat-artifact-stack">
                        <ChatArtifactCard
                          title={detectedDoc.title}
                          kind={detectedDoc.kind}
                          coverUrl={artifactBrand.coverUrl}
                          version={primarySaved?.version}
                          sizeLabel={formatArtifactBytes(primarySaved?.size ?? detectedDoc.sizeBytes)}
                          opening={savingId === t.id}
                          onOpen={() => {
                            if (primarySaved) {
                              setSelected(primarySaved.revision)
                              setTab("files")
                            } else {
                              void saveAnswer(t, detectedDoc.kind, detectedDoc.filename, detectedDoc.content)
                            }
                          }}
                        />
                        <button
                          type="button"
                          className="rr-chat-artifact-toggle"
                          onClick={() =>
                            setExpandedTurns((prev) => ({ ...prev, [t.id]: !prev[t.id] }))
                          }
                        >
                          {isExpanded ? "Collapse to card" : "Show full text in chat"}
                        </button>
                      </div>
                    )}

                    {extraSaved.length > 0 && (
                      <div className="rr-chat-artifact-stack" aria-label="Saved artifacts">
                        {extraSaved.map((v) => (
                          <ChatArtifactCard
                            key={`${v.name}-${v.revision}`}
                            title={v.name}
                            kind={v.mime === "text/html" || /\.html?$/i.test(v.name) ? "html" : "md"}
                            coverUrl={artifactBrand.coverUrl}
                            version={v.version}
                            sizeLabel={formatArtifactBytes(v.size)}
                            onOpen={() => {
                              setSelected(v.revision)
                              setTab("files")
                            }}
                          />
                        ))}
                      </div>
                    )}

                    {t.reaction && (
                      <ChatReactionBadge
                        emoji={t.reaction}
                        onToggle={() => void act("react", t.id, "")}
                      />
                    )}

                    <ChatMessageActions
                      alwaysVisible={picker === t.id || menuId === t.id || confirmId === t.id}
                      className="actions"
                    >
                      {confirmId === t.id ? (
                        <ChatInlineConfirm
                          label="Remove turn?"
                          confirmLabel="Remove"
                          cancelLabel="Cancel"
                          onConfirm={() => void act("remove", t.id, true)}
                          onCancel={() => setConfirmId("")}
                        />
                      ) : (
                        <>
                          <button
                            type="button"
                            className="rr-chat-action-btn"
                            aria-label="Copy answer"
                            title="Copy answer"
                            onClick={() => void copyText(`a:${t.id}`, formatMultiAgentForCopy(t.answer, name))}
                          >
                            {copiedKey === `a:${t.id}` ? (
                              <Check size={14} aria-hidden="true" />
                            ) : (
                              <Copy size={14} aria-hidden="true" />
                            )}
                          </button>

                          <button
                            type="button"
                            className="rr-chat-action-btn"
                            aria-label="Reply to this answer"
                            title="Reply"
                            onClick={() => replyTo(t)}
                          >
                            <Reply size={14} aria-hidden="true" />
                          </button>

                          <button
                            type="button"
                            ref={(el) => {
                              if (picker === t.id) pickerBtnRef.current = el
                            }}
                            className="rr-chat-action-btn"
                            aria-label="React to answer"
                            title="React"
                            aria-expanded={picker === t.id}
                            data-active={picker === t.id ? "true" : undefined}
                            onClick={(e) => {
                              pickerBtnRef.current = e.currentTarget
                              setPicker(picker === t.id ? "" : t.id)
                            }}
                          >
                            <Smile size={14} aria-hidden="true" />
                          </button>

                          <DropdownMenu
                            open={menuId === t.id}
                            onOpenChange={(open) => setMenuId(open ? t.id : "")}
                          >
                            <DropdownMenuTrigger asChild>
                              <button
                                type="button"
                                className="rr-chat-action-btn"
                                aria-label="More actions"
                                title="More actions"
                                data-active={menuId === t.id ? "true" : undefined}
                              >
                                <MoreHorizontal size={14} aria-hidden="true" />
                              </button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" side="top" sideOffset={6} className="w-44 z-[70]">
                              <DropdownMenuItem onSelect={() => editTurn(t)}>
                                <Pencil size={14} aria-hidden="true" />
                                <span>Edit prompt</span>
                              </DropdownMenuItem>
                              <DropdownMenuItem onSelect={() => void act("bookmark", t.id, !t.bookmarked)}>
                                <Bookmark size={14} fill={t.bookmarked ? "currentColor" : "none"} aria-hidden="true" />
                                <span>{t.bookmarked ? "Remove bookmark" : "Bookmark"}</span>
                              </DropdownMenuItem>
                              {RR06_FILES && (
                                <DropdownMenuItem
                                  disabled={savingId === t.id}
                                  onSelect={() => {
                                    const trimmed = answerBodyFor(t).trim()
                                    const ext = /^```html\b|<html[\s>]/i.test(trimmed) ? "html" : "md"
                                    void saveAnswer(t, ext)
                                  }}
                                >
                                  {savingId === t.id ? (
                                    <LoaderCircle size={14} className="rr-chat-spin" aria-hidden="true" />
                                  ) : (
                                    <FilePlus size={14} aria-hidden="true" />
                                  )}
                                  <span>Save as artifact</span>
                                </DropdownMenuItem>
                              )}
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                variant="destructive"
                                onSelect={() => {
                                  setMenuId("")
                                  setConfirmId(t.id)
                                }}
                              >
                                <Trash2 size={14} aria-hidden="true" />
                                <span>Remove</span>
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </>
                      )}

                      {picker === t.id && (
                        <ChatReactionPicker
                          current={t.reaction}
                          anchorRef={pickerBtnRef}
                          onClose={() => setPicker("")}
                          onSelect={(emoji) => void act("react", t.id, emoji)}
                        />
                      )}
                    </ChatMessageActions>
                  </article>
                </Fragment>
              )
            })}

            {pending && (
              <div className="rr6-pending track busy">
                <div className="rr-chat-turn rr6-user-turn">
                  {pending.refs && pending.refs.length > 0 && (
                    <div className="rr6-user-files user-files">
                      {pending.refs.map((ref) => {
                        const v = files.list.versions.find((vv) => vv.revision === ref.revision)
                        return v ? (
                          <button
                            key={v.revision}
                            type="button"
                            className="rr6-user-file-card file-card"
                            onClick={() => {
                              setSelected(v.revision)
                              setTab("files")
                            }}
                          >
                            <FileText size={14} aria-hidden="true" />
                            <span className="rr6-user-file-name file-name">{v.name}</span>
                            <span className="rr6-user-file-ver file-ver">v{v.version}</span>
                            {ref.pin && <span className="rr6-user-file-tag file-pin">Pinned</span>}
                            {ref.quote && (
                              <span className="rr6-user-file-tag file-quote">{ref.quote.text.slice(0, 32)}</span>
                            )}
                          </button>
                        ) : null
                      })}
                    </div>
                  )}
                  <article className="rr6-msg-mine msg mine">
                    <div className="rr6-bubble bubble">
                      {pending.reply && (
                        <button
                          type="button"
                          className="rr6-reply-quote reply-summary"
                          disabled={!turns.some((x) => x.id === pending.reply)}
                          onClick={() => pending.reply && jumpToTurn(pending.reply)}
                        >
                          <CornerDownRight size={12} aria-hidden="true" />
                          <span>{pending.replyPreview || "Previous answer"}</span>
                        </button>
                      )}
                      <UserText
                        t={{
                          id: pending.id ?? "pending",
                          prompt: pending.text,
                          answer: "",
                          sent: "",
                          bookmarked: false,
                          meta: { mentions: pending.mentions, reply: pending.reply },
                        }}
                        agents={agents}
                      />
                    </div>
                  </article>
                </div>
                {pendingMentionAgents.length > 1 && (
                  <ChatSystemJoin
                    agents={pendingMentionAgents.map((a) => ({ id: a.id, name: a.name }))}
                    text={`+ ${pendingMentionAgents.map((a) => a.name).join(", ")} joined this turn`}
                  />
                )}
                <PendingAssistantTurn
                  agentSteps={postPrompt.thinking}
                  mentionAgents={pendingMentionAgents}
                  avatar={avatar}
                  name={name}
                  onEdit={() => edit(true)}
                  showBackgroundMove={!job}
                  backgroundMoveDisabled={!pending || !busy}
                  onMoveToBackground={moveToBackground}
                />
              </div>
            )}

            {project && !busy && !draft.text && !job && turns.length > 0 &&
              !wantsCampaign(turns.at(-1)!.prompt) &&
              turns.slice(-3).some(t => /chiến dịch|campaign|đăng ký|signups?/i.test(t.prompt)) && (
              <button type="button" className="my-3 rounded-full border px-4 py-2 text-sm hover:bg-muted"
                onClick={() => setDraft({ ...draft, text: "Draft a campaign based on our plan. Write a post for each chosen channel, use [link] for missing URLs and wait for my approval." })}>
                Draft campaign with Inky &amp; Ollie
              </button>
            )}

            {sendErr && (
              <div className="rr6-state rr6-state--error state error" role="alert">
                <span>{sendErr}</span>
                <button
                  type="button"
                  onClick={() => void send(draft.text.trim() ? undefined : (failedDraftRef.current ?? undefined))}
                >
                  Retry
                </button>
              </div>
            )}
          </div>
        </div>

        <div id="bottom" className="rr6-bottom">
          <div className="rr6-bottom-inner">
            <ChatScrollToBottom visible={awayFromBottom} hasUnread={hasUnread} onClick={scrollToBottom} />

            {job ? (
              <ChatBackgroundJobBar
                status="running"
                label={`Running in background: “${job.draft.text.trim().slice(0, 80)}${
                  job.draft.text.trim().length > 80 ? "…" : ""
                }”${job.refs.length ? ` · ${job.refs.length} file${job.refs.length === 1 ? "" : "s"}` : ""}`}
                actionLabel="Stop"
                actionDisabled={job.control.signal.aborted}
                onAction={() => job.control.abort()}
              />
            ) : failedJob ? (
              <ChatBackgroundJobBar
                status="error"
                label={`Background send failed: “${failedJob.draft.text.trim().slice(0, 80)}${
                  failedJob.draft.text.trim().length > 80 ? "…" : ""
                }”${
                  failedJob.refs.length
                    ? ` · ${failedJob.refs.length} file${failedJob.refs.length === 1 ? "" : "s"}`
                    : ""
                }`}
                actionLabel="Restore draft"
                actionDisabled={!!draft.text.trim() || draft.mentions.length > 0 || files.refs.length > 0}
                onAction={() => {
                  if (draft.text.trim() || draft.mentions.length || files.refs.length) return
                  failedJob.refs.forEach(files.attach)
                  setDraft(failedJob.draft)
                  setFailedJob(null)
                  setSendErr("")
                }}
                onDismiss={() => setFailedJob(null)}
              />
            ) : null}

            <Composer
              name={name}
              attachments={IS_MOCK ? postPrompt.picker : RR06_FILES && files.controls}
              attachmentsTray={<>{IS_MOCK && postPrompt.tray}{RR06_FILES && files.tray}</>}
              alerts={RR06_FILES ? files.alerts : undefined}
              onFilesDrop={RR06_FILES ? files.uploadMany : undefined}
              onFilesPaste={RR06_FILES ? files.uploadMany : undefined}
              draft={draft}
              setDraft={setDraft}
              agents={agents}
              send={send}
              stop={stop}
              busy={busy}
              uploading={files.uploading}
              reply={draftReplyPreview}
              inspect={() => setTab("context")}
              contextOpen={tab === "context"}
              usage={`${usage} + ${draftBytes} B draft estimate (files not counted)`}
              ratio={ratio + draftBytes / 24000}
              model={model}
            />
          </div>
        </div>
      </main>

      {tab && (
        <ChatPanel
          files={
            tab==="post:new" ? (
              <section className="h-full overflow-auto bg-zinc-100/75 p-4">
                <h2 className="mb-3 text-sm font-semibold">Post review</h2>
                <BrandPostPreviewCard title="" mediaUrl={null} platform={brief?.platform || "linkedin"}
                  copy={postPrompt.progress || draft.text || "Automate work. Amplify life."}
                  mediaUrls={postPrompt.assets.length ? postPrompt.assets : ["/demo/workoptional/book2-moonlit-launch.jpg"]}
                  className="bg-white shadow-sm [overflow-wrap:anywhere]"/>
              </section>
            ) : tab.startsWith("post:") ? (
              <TrendArtifact targetDate={brief?.date} orgSlug={org.slug} onSelect={id=>setTab("post:"+id)} id={tab.slice(5)} onFiles={()=>{setSelected(""); setTab("files")}}/>
            ) : RR06_FILES ? (
              <FileShelf files={files} selected={selected} onSelect={setSelected} brand={artifactBrand} />
            ) : undefined
          }
          onFilesTabClick={() => setSelected("")}
          key={ctx.revision}
          tab={tab.startsWith("post:") ? "files" : tab}
          setTab={setTab}
          turns={turns}
          agents={agents}
          context={ctx}
          call={call}
          refresh={refresh}
          scope={scope}
          thread={chat.title}
        />
      )}
    </div>
  )
}

export function UserText({ t, agents }: { t: Turn; agents: Agent[] }) {
  const segments = splitMentionSegments(t.prompt, agents, t.meta?.mentions ?? [])
  return (
    <div className="rr-user-text">
      {segments.map((seg, i) =>
        seg.agent ? <ChatMentionPill key={i} agent={seg.agent} text={seg.text} /> : <span key={i}>{seg.text}</span>,
      )}
    </div>
  )
}

function FileShelf({
  files,
  selected,
  onSelect,
  brand,
}: {
  files: ReturnType<typeof useFiles>
  selected: string
  onSelect: (revision: string) => void
  brand?: ArtifactBrandContext
}) {
  const [api, setApi] = useState<ReturnType<typeof assistantFiles> | null>(null)
  const [error, setError] = useState("")

  useEffect(() => {
    let live = true
    files
      .client()
      .then((client) => {
        if (live) setApi(client)
      })
      .catch((e) => {
        if (live) setError(msgOf(e))
      })
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (error) {
    return (
      <p className="rr6-file-error" role="alert">
        {error}
      </p>
    )
  }
  if (!api) {
    return (
      <LoadingState label="Loading files" size="compact" />
    )
  }
  return (
    <Artifacts
      api={api}
      files={files.list}
      select={files.attach}
      selected={selected}
      onSelectRevision={onSelect}
      refresh={files.refresh}
      brand={brand}
    />
  )
}
