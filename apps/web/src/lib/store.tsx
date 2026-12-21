"use client"

import * as React from "react"
import { IS_MOCK } from "./data/client"
import { landingView, redirectHiddenHash, releaseView } from "./release"
import { campaignRouteTab, resolveCampaignTab, type CampaignPane, type CampaignSheet, type CampaignTab, type PlanMode } from "./campaign-tabs"
import { AgentId, agent, COMMENTS, Comment, CrewTask, INTERVIEW, LANE, LaneItem, POSTS, Post, PostStatus, TASKS, TaskState } from "./mock"

export type View =
  | "home"
  | "workspace"
  | "chats"
  | "campaigns"
  | "campaign"
  | "inbox"
  | "schedule"
  | "leads"
  | "conversations"
  | "agents"
  | "workflows"
  | "connections"
  | "attached-assets"
  | "overview"
  | "assets"
  | "company-assets"
  | "brand"
  | "knowledge"
  | "widget"
  | "browser"
  | "website-agents"
  | "account"
  | "project-settings"

export { CAMPAIGN_TABS } from "./campaign-tabs"
export type { CampaignPane, CampaignSheet, CampaignTab, PlanMode } from "./campaign-tabs"
export type ThreadMsg = { id: string; from: AgentId | "you"; text: string; at: string }
export type RightPanel = "activity" | "tasks" | "budget" | "log" | null
export type Phase = "idle" | "interview" | "research" | "planned" | "running"
export type CanvasTab = "brief" | "personas" | "plan" | "calendar" | "browser"

export type ChatItem =
  | { id: string; type: "user"; text: string; files?: string[]; replyTo?: string }
  | { id: string; type: "chief"; text: string }
  | { id: string; type: "question"; index: number }
  | { id: string; type: "research" }
  | { id: string; type: "artifact"; tab: CanvasTab; title: string; meta: string }
  | { id: string; type: "plan" }
  | { id: string; type: "running" }
  | { id: string; type: "agent"; from: AgentId; text: string }
  | { id: string; type: "joined"; agent: AgentId }

export type LaneMsg = LaneItem & { id: string; answered?: string }

type Store = {
  view: View
  setView: (v: View) => void
  navOpen: boolean
  setNavOpen: (b: boolean) => void
  rightPanel: RightPanel
  setRightPanel: (p: RightPanel) => void
  cmdOpen: boolean
  setCmdOpen: (b: boolean) => void

  phase: Phase
  chat: ChatItem[]
  answers: Record<string, string[]>
  startCampaign: (text: string, files?: string[]) => void
  answer: (qid: string, values: string[]) => void
  runPlan: () => void
  sendChat: (text: string, replyTo?: string) => void
  resetDemo: () => void
  skipToRunning: () => void

  canvasOpen: boolean
  setCanvasOpen: (b: boolean) => void
  canvasTab: CanvasTab
  /** Bumps on every openCanvas, so a narrow screen can switch to the canvas even when it was already open. */
  canvasRequest: number
  openCanvas: (t: CanvasTab) => void
  chatMode: "chief" | "lane"
  setChatMode: (m: "chief" | "lane") => void

  tick: number
  lane: LaneMsg[]
  laneSend: (text: string, replyTo?: string) => void
  reactions: Record<string, string[]>
  toggleReaction: (id: string, emoji: string) => void
  deleted: Record<string, boolean>
  setDeleted: (id: string, on: boolean) => void
  laneAnswer: (id: string, value: string) => void
  agentState: Record<AgentId, "idle" | "working" | "waiting">
  cost: number

  posts: Post[]
  postsReady: boolean
  setPostStatus: (id: string, s: PostStatus) => void
  updatePost: (id: string, text: string) => void
  comments: Comment[]
  setCommentStatus: (id: string, s: Comment["status"]) => void

  selectedAgent: AgentId
  setSelectedAgent: (a: AgentId) => void
  agentSheet: AgentId | null
  setAgentSheet: (a: AgentId | null) => void
  dmSend: (to: AgentId, text: string, replyTo?: string) => void
  /** The campaign tab in the tab row (old ids passed to setCampaignTab are mapped, see campaign-tabs.ts). */
  campaignTab: CampaignPane
  setCampaignTab: (t: CampaignTab) => void
  /** The Plan tab's Strategy | Tasks switch; null = pick from the campaign's state. */
  planMode: PlanMode | null
  setPlanMode: (m: PlanMode) => void
  /** The activity drawer or the settings sheet, open over the campaign page. */
  campaignSheet: CampaignSheet | null
  setCampaignSheet: (s: CampaignSheet | null) => void
  openTask: string | null
  setOpenTask: (id: string | null) => void
  participants: AgentId[]
  addParticipant: (a: AgentId) => void
  threads: Record<string, ThreadMsg[]>
  rounds: Record<string, number>
  taskSend: (taskId: string, text: string) => void
  paused: boolean
  setPaused: (b: boolean) => void
  channelsOff: string[]
  toggleChannel: (id: string) => void
  planChange: "pending" | "approved" | "rejected"
  setPlanChange: (s: "pending" | "approved" | "rejected") => void
  taskState: (t: CrewTask) => TaskState
}

const Ctx = React.createContext<Store | null>(null)
export const TICK_MS = 1100
const VIEWS: View[] = ["home", "workspace", "chats", "campaigns", "campaign", "inbox", "schedule", "leads", "conversations", "agents", "workflows", "connections", "overview", "assets", "attached-assets", "company-assets", "brand", "knowledge", "widget", "browser", "website-agents", "account", "project-settings"]

const AGENT_JOIN: Partial<Record<AgentId, string>> = {
  scout: "Joined. I can research readers, competitors and channels while you talk to Chief. Ask me anything with @Scout.",
  ollie: "Joined. I'll read workoptional.ai and the Daily to draft a voice guide you can review.",
  inky: "Joined. I can sketch sample posts or a landing page so you see the direction before we commit.",
  bea: "Joined. I'll suggest posting times once we know the audience and regions.",
  zip: "Joined. I'll check which channels are connected and ready to publish.",
  coco: "Joined. I can draft reply templates for the comments we expect.",
}
const AGENT_ANSWER: Partial<Record<AgentId, string>> = {
  scout: "From a first pass: young professionals in Ho Chi Minh City and Hanoi ask for rules, not stock tips; Singapore founders follow AI money across East and West. I'll turn this into 3 personas for the plan.",
  ollie: "Draft voice: calm, expert, East/West framing. No return promises. I'll attach it to the plan as voice guide v0.",
  inky: "Here's the direction: rule cards on Facebook, carousels on Instagram, one landing page with the free chapter.",
  bea: "Best windows so far: 07:30, 12:15 and 20:30 Vietnam time, max 3 posts per day per channel.",
  zip: "Facebook Page and Instagram are connected. X and LinkedIn are not, so I'll leave them out.",
  coco: "I'll prepare templates for: where to get the free chapter, Vietnamese edition, and stock-tip questions (those go to you).",
  chief: "Noted. I'll fold that into the plan.",
}
const ownerReply = (a: AgentId, round: number) =>
  a === "chief" ? "Got it. I'll update the plan and tell the crew." : `On it. Opening revision round ${round} on this task; I'll post the new version here and send it back through review.`

let uid = 0
const nid = () => `m${++uid}`

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [view, setViewState] = React.useState<View>(landingView())
  const [navOpen, setNavOpenState] = React.useState(true)
  const [rightPanel, setRightPanel] = React.useState<RightPanel>(null)
  const [cmdOpen, setCmdOpen] = React.useState(false)
  const [phase, setPhase] = React.useState<Phase>("idle")
  const [chat, setChat] = React.useState<ChatItem[]>([])
  const [answers, setAnswers] = React.useState<Record<string, string[]>>({})
  const [canvasOpen, setCanvasOpen] = React.useState(false)
  const [canvasTab, setCanvasTab] = React.useState<CanvasTab>("brief")
  const [canvasRequest, setCanvasRequest] = React.useState(0)
  const [chatMode, setChatMode] = React.useState<"chief" | "lane">("chief")
  const [tick, setTick] = React.useState(0)
  const [extraLane, setExtraLane] = React.useState<LaneMsg[]>([])
  const [laneAnswers, setLaneAnswers] = React.useState<Record<string, string>>({})
  const [reactions, setReactions] = React.useState<Record<string, string[]>>({})
  const [deleted, setDeletedMap] = React.useState<Record<string, boolean>>({})
  const toggleReaction = React.useCallback((id: string, emoji: string) => {
    setReactions((r) => { const cur = r[id] ?? []; return { ...r, [id]: cur.includes(emoji) ? cur.filter((e) => e !== emoji) : [...cur, emoji] } })
  }, [])
  const setDeleted = React.useCallback((id: string, on: boolean) => setDeletedMap((d) => ({ ...d, [id]: on })), [])
  const [posts, setPosts] = React.useState<Post[]>(IS_MOCK ? POSTS : [])
  const [comments, setComments] = React.useState<Comment[]>(IS_MOCK ? COMMENTS : [])
  const [selectedAgent, setSelectedAgent] = React.useState<AgentId>("zip")
  const [agentSheet, setAgentSheet] = React.useState<AgentId | null>(null)
  const [campaignTab, setCampaignTabState] = React.useState<CampaignPane>("overview")
  const [planMode, setPlanModeState] = React.useState<PlanMode | null>(null)
  const [campaignSheet, setCampaignSheetState] = React.useState<CampaignSheet | null>(null)
  // Mirrors for the hash writers, so a setter never reads a stale render.
  const routeRef = React.useRef<{ pane: CampaignPane; planMode: PlanMode | null; sheet: CampaignSheet | null }>({ pane: "overview", planMode: null, sheet: null })
  const [openTask, setOpenTask] = React.useState<string | null>(null)
  const [participants, setParticipants] = React.useState<AgentId[]>(["chief"])
  const [threads, setThreads] = React.useState<Record<string, ThreadMsg[]>>({})
  const [rounds, setRounds] = React.useState<Record<string, number>>({})
  const [revising, setRevising] = React.useState<Record<string, number>>({})
  const [paused, setPaused] = React.useState(false)
  const [channelsOff, setChannelsOff] = React.useState<string[]>([])
  const toggleChannel = (id: string) => setChannelsOff((o) => (o.includes(id) ? o.filter((x) => x !== id) : [...o, id]))
  const [planChange, setPlanChange] = React.useState<"pending" | "approved" | "rejected">("pending")

  // Restore view and sidebar from the URL and localStorage after hydration (static export has no window at build time).
  /* eslint-disable react-hooks/set-state-in-effect */
  React.useEffect(() => {
    const parse = () => {
      // Release scope: a link to a hidden view opens Website assistants instead.
      const hidden = redirectHiddenHash(window.location.hash, VIEWS)
      if (hidden) {
        try { window.history.replaceState(null, "", hidden) } catch { window.location.hash = hidden }
      }
      const [v, t] = window.location.hash.replace(/^#campaigns\/.+/, "#campaigns").replace("#", "").split(":") as [View, string | undefined]
      if (VIEWS.includes(v)) setViewState(v)
      const route = v === "campaign" && t ? resolveCampaignTab(t) : null
      if (route) {
        const planMode = route.planMode ?? routeRef.current.planMode
        routeRef.current = { pane: route.pane, planMode, sheet: route.sheet }
        setCampaignTabState(route.pane)
        setPlanModeState(planMode)
        setCampaignSheetState(route.sheet)
      }
    }
    parse()
    const n = window.localStorage.getItem("rr-nav")
    if (n) setNavOpenState(n === "1")
    else if (window.innerWidth < 1280) setNavOpenState(false)
    const onHash = (event: HashChangeEvent) => {
      if (!window.location.hash && new URL(event.oldURL).hash.split(":")[0] === "#website-agents") {
        setViewState(landingView())
      } else {
        parse()
      }
    }
    window.addEventListener("hashchange", onHash)
    return () => window.removeEventListener("hashchange", onHash)
  }, [])
  /* eslint-enable react-hooks/set-state-in-effect */

  const writeHash = (h: string) => {
    try { window.history.replaceState(null, "", `#${h}`) } catch { window.location.hash = h }
  }
  const setView = React.useCallback((requested: View) => {
    const v = releaseView(requested)
    setViewState(v)
    writeHash(v)
  }, [])
  const applyRoute = React.useCallback((pane: CampaignPane, mode: PlanMode | null, sheet: CampaignSheet | null) => {
    if (releaseView("campaign") !== "campaign") return
    routeRef.current = { pane, planMode: mode, sheet }
    setCampaignTabState(pane)
    setPlanModeState(mode)
    setCampaignSheetState(sheet)
    setViewState("campaign")
    writeHash(`campaign:${campaignRouteTab(pane, mode, sheet)}`)
  }, [])
  const setCampaignTab = React.useCallback((t: CampaignTab) => {
    const route = resolveCampaignTab(t) ?? { pane: "overview" as const, sheet: null }
    applyRoute(route.pane, route.planMode ?? routeRef.current.planMode, route.sheet)
  }, [applyRoute])
  const setPlanMode = React.useCallback((m: PlanMode) => applyRoute("plan", m, null), [applyRoute])
  const setCampaignSheet = React.useCallback((s: CampaignSheet | null) => {
    const cur = routeRef.current
    applyRoute(cur.pane, cur.planMode, s)
  }, [applyRoute])
  const setNavOpen = React.useCallback((b: boolean) => {
    setNavOpenState(b)
    window.localStorage.setItem("rr-nav", b ? "1" : "0")
  }, [])

  // Crew lane clock: runs while the campaign is running, pauses on an unanswered question.
  const pendingAsk = LANE.find((l) => l.kind === "ask" && l.t <= tick && !laneAnswers[`lane-${l.t}`])
  React.useEffect(() => {
    const revisingNow = Object.values(revising).some((r) => tick < r + 4)
    if (phase !== "running" || paused || pendingAsk || (tick > 40 && !revisingNow)) return
    const id = window.setTimeout(() => setTick((t) => t + 1), TICK_MS)
    return () => window.clearTimeout(id)
  }, [phase, tick, pendingAsk, paused, revising])

  const lane: LaneMsg[] = React.useMemo(() => {
    const base = LANE.filter((l) => l.t <= tick).map((l) => ({ ...l, id: `lane-${l.t}`, answered: laneAnswers[`lane-${l.t}`] }))
    return [...base, ...extraLane].sort((a, b) => a.t - b.t)
  }, [tick, extraLane, laneAnswers])

  const agentState = React.useMemo(() => {
    const s: Record<AgentId, "idle" | "working" | "waiting"> = { chief: "idle", ollie: "idle", inky: "idle", bea: "idle", zip: "idle", coco: "idle", closer: "idle", scout: "idle" }
    if (phase === "research") s.scout = "working"
    if (phase === "interview" || phase === "planned") s.chief = "waiting"
    if (phase === "running") {
      if (tick < 2) s.chief = "working"
      if (tick >= 2 && tick < 7) s.scout = "working"
      if (tick >= 2 && tick < 5) s.ollie = "working"
      if (tick >= 9 && tick < 14) s.inky = pendingAsk ? "waiting" : "working"
      if (tick >= 14 && tick < 17) s.ollie = "working"
      if (tick >= 17 && tick < 20) s.bea = "working"
      if (tick >= 20 && tick < 26) s.inky = "working"
      if (tick >= 20) s.coco = "working"
      if (tick >= 20) s.bea = "waiting"
    }
    return s
  }, [phase, tick, pendingAsk])

  const cost = phase === "running" ? Math.min(4.2, 0.35 + tick * 0.12) : phase === "planned" || phase === "research" ? 0.35 : 0

  const startCampaign = React.useCallback((text: string, files?: string[]) => {
    setPhase("interview")
    setChat([
      { id: nid(), type: "user", text, files },
      { id: nid(), type: "chief", text: "Got it. I read workoptional.ai and the files you attached. Five quick questions so the crew works toward the same goal. Pick an option or type your own." },
      { id: nid(), type: "question", index: 0 },
    ])
    setView("workspace")
    setChatMode("chief")
  }, [setView])

  const answer = React.useCallback((qid: string, values: string[]) => {
    setAnswers((a) => ({ ...a, [qid]: values }))
    const i = INTERVIEW.findIndex((q) => q.id === qid)
    setChat((c) => {
      const next: ChatItem[] = [...c, { id: nid(), type: "user", text: values.join(", ") }]
      if (i < INTERVIEW.length - 1) {
        next.push({ id: nid(), type: "question", index: i + 1 })
      } else {
        next.push({ id: nid(), type: "chief", text: "That's everything I need. I've written the brief. Scout is researching your readers now." })
        next.push({ id: nid(), type: "artifact", tab: "brief", title: "Campaign brief", meta: "Doc · v1" })
        next.push({ id: nid(), type: "research" })
      }
      return next
    })
    if (i === INTERVIEW.length - 1) {
      setPhase("research")
      setCanvasOpen(true)
      setCanvasTab("brief")
      window.setTimeout(() => {
        setChat((c) => [
          ...c,
          { id: nid(), type: "artifact", tab: "personas", title: "Personas and message matrix", meta: "Table · 3 personas" },
          { id: nid(), type: "chief", text: "Here's the plan. Nothing is posted until you approve it, and every reply that isn't from an approved template comes to you first." },
          { id: nid(), type: "plan" },
        ])
        setPhase("planned")
        setCanvasTab("plan")
      }, 4200)
    }
  }, [])

  const runPlan = React.useCallback(() => {
    setPhase("running")
    setTick(0)
    setChat((c) => [...c, { id: nid(), type: "user", text: "Create campaign" }, { id: nid(), type: "running" }])
    setParticipants(["chief", "scout", "ollie", "inky", "bea", "zip", "coco"])
    setCampaignTab("overview")
  }, [setCampaignTab])

  const addParticipant = React.useCallback((a: AgentId) => {
    setParticipants((p) => (p.includes(a) ? p : [...p, a]))
    setChat((c) => [...c, { id: nid(), type: "joined", agent: a }, { id: nid(), type: "agent", from: a, text: AGENT_JOIN[a] ?? "Joined." }])
  }, [])

  const taskSend = React.useCallback((taskId: string, text: string) => {
    const t = TASKS.find((x) => x.id === taskId)
    if (!t) return
    const m = text.match(/@(\w+)/)
    const target = (m && (["chief", "ollie", "inky", "bea", "zip", "coco", "scout"] as AgentId[]).find((a) => a.startsWith(m[1].toLowerCase()) || (a === "chief" && /chief/i.test(m[1])))) || t.agent
    const round = (rounds[taskId] ?? 1) + (target === t.agent ? 1 : 0)
    if (target === t.agent) { setRounds((r) => ({ ...r, [taskId]: round })); setRevising((r) => ({ ...r, [taskId]: tick })) }
    const at = `Day ${Math.max(1, Math.round(tick / 3))}`
    setThreads((th) => ({ ...th, [taskId]: [...(th[taskId] ?? []), { id: nid(), from: "you", text, at }, { id: nid(), from: target, text: ownerReply(target, round), at }] }))
  }, [rounds, tick])

  const sendChat = React.useCallback((text: string, replyTo?: string) => {
    const ids = (["scout", "ollie", "inky", "bea", "zip", "coco"] as AgentId[]).filter((a) => new RegExp(`@${a}\\b`, "i").test(text))
    const task = text.match(/#(T\d)/)
    const extra: ChatItem[] = []
    for (const a of ids) {
      if (!participants.includes(a)) extra.push({ id: nid(), type: "joined", agent: a })
      extra.push({ id: nid(), type: "agent", from: a, text: AGENT_ANSWER[a] ?? "On it." })
    }
    if (ids.length) setParticipants((p) => [...p, ...ids.filter((a) => !p.includes(a))])
    if (task) {
      const tid = task[1]
      const t = TASKS.find((x) => x.id === tid)
      if (t) setThreads((th) => ({ ...th, [tid]: [...(th[tid] ?? []), { id: nid(), from: "you", text, at: "from chat" }] }))
      extra.push({ id: nid(), type: "chief", text: t ? `Updated ${tid} (${t.title}) and posted your note in its thread so ${agent(t.agent).name} sees it.` : `I couldn't find ${tid}.` })
    } else if (!ids.length) {
      extra.push({ id: nid(), type: "chief", text: phase === "running" ? "Noted. I've passed this to the crew and updated the plan." : "Noted. I'll include that in the brief." })
    }
    setChat((c) => [...c, { id: nid(), type: "user", text, replyTo }, ...extra])
  }, [phase, participants])

  const laneSend = React.useCallback((text: string, replyTo?: string) => {
    setExtraLane((l) => [...l, { id: nid(), t: tick + 0.5, from: "you", text, replyTo }, { id: nid(), t: tick + 0.6, from: "chief", text: "Thanks. I've added that to the blackboard so every agent follows it from now on." }])
  }, [tick])

  const laneAnswer = React.useCallback((id: string, value: string) => {
    setLaneAnswers((a) => ({ ...a, [id]: value }))
  }, [])

  const dmSend = React.useCallback((to: AgentId, text: string, replyTo?: string) => {
    const reply = to === "chief" ? "Got it. I'll fold that into the plan and tell the crew." : "Got it. I'll apply that on my current task and tell Chief."
    setExtraLane((l) => [...l, { id: nid(), t: tick + 0.5, from: "you", to: [to], text, replyTo }, { id: nid(), t: tick + 0.6, from: to, to: ["you"], text: reply }])
  }, [tick])

  const taskState = React.useCallback((t: CrewTask): TaskState => {
    if (phase === "running" && revising[t.id] !== undefined && tick < revising[t.id] + 4) return "working"
    if (phase === "running" && tick >= t.end) return "completed"
    if (phase === "running" && tick >= t.start) {
      if (t.askAt && tick >= t.askAt && !laneAnswers[`lane-${t.askAt}`]) return "input-required"
      return "working"
    }
    const depsDone = t.deps.every((d) => { const x = TASKS.find((y) => y.id === d)!; return phase === "running" && tick >= x.end })
    return depsDone ? "submitted" : "blocked"
  }, [phase, tick, laneAnswers, revising])

  const resetDemo = React.useCallback(() => {
    setPhase("idle")
    setChat([])
    setAnswers({})
    setTick(0)
    setExtraLane([])
    setLaneAnswers({})
    setReactions({})
    setDeletedMap({})
    setParticipants(["chief"])
    setThreads({})
    setRounds({})
    setRevising({})
    setPaused(false)
    setPlanChange("pending")
    setOpenTask(null)
    setCanvasOpen(false)
    setPosts(IS_MOCK ? POSTS : [])
    setComments(IS_MOCK ? COMMENTS : [])
    setView("home")
  }, [setView])

  const skipToRunning = React.useCallback(() => {
    setAnswers({ goal: [INTERVIEW[0].options[0]] })
    setChat([
      { id: nid(), type: "user", text: "Plan the launch of our new book and get 2,000 sign-ups before launch day" },
      { id: nid(), type: "chief", text: "Brief and plan are ready (sample data)." },
      { id: nid(), type: "artifact", tab: "brief", title: "Campaign brief", meta: "Doc · v1" },
      { id: nid(), type: "artifact", tab: "personas", title: "Personas and message matrix", meta: "Table · 3 personas" },
      { id: nid(), type: "plan" },
      { id: nid(), type: "user", text: "Create campaign" },
      { id: nid(), type: "running" },
    ])
    setParticipants(["chief", "scout", "ollie", "inky", "bea", "zip", "coco"])
    setPhase("running")
    setLaneAnswers({ "lane-11": "Organic posts only" })
    setTick(22)
    setCanvasOpen(true)
    setCanvasTab("plan")
    setCampaignTab("overview")
  }, [setCampaignTab])

  const openCanvas = React.useCallback((t: CanvasTab) => {
    setCanvasTab(t)
    setCanvasOpen(true)
    setCanvasRequest((n) => n + 1)
  }, [])

  const setPostStatus = React.useCallback((id: string, s: PostStatus) => setPosts((p) => p.map((x) => (x.id === id ? { ...x, status: s } : x))), [])
  const updatePost = React.useCallback((id: string, text: string) => setPosts((p) => p.map((x) => (x.id === id ? { ...x, text } : x))), [])
  const setCommentStatus = React.useCallback((id: string, s: Comment["status"]) => setComments((p) => p.map((x) => (x.id === id ? { ...x, status: s } : x))), [])

  const value: Store = {
    view, setView, navOpen, setNavOpen, rightPanel, setRightPanel, cmdOpen, setCmdOpen,
    phase, chat, answers, startCampaign, answer, runPlan, sendChat, resetDemo, skipToRunning,
    canvasOpen, setCanvasOpen, canvasTab, canvasRequest, openCanvas, chatMode, setChatMode,
    tick, lane, laneSend, laneAnswer, agentState, cost, reactions, toggleReaction, deleted, setDeleted,
    posts, postsReady: phase === "running" && tick >= 20, setPostStatus, updatePost, comments, setCommentStatus,
    selectedAgent, setSelectedAgent, agentSheet, setAgentSheet, dmSend, taskState,
    campaignTab, setCampaignTab, planMode, setPlanMode, campaignSheet, setCampaignSheet, openTask, setOpenTask, participants, addParticipant, threads, rounds, taskSend, paused, setPaused, channelsOff, toggleChannel, planChange, setPlanChange,
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useStore() {
  const s = React.useContext(Ctx)
  if (!s) throw new Error("useStore outside StoreProvider")
  return s
}
