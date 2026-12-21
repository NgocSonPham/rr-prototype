"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import {
  AlertTriangleIcon,
  ArrowUpRightIcon,
  BrainIcon,
  CheckCircle2Icon,
  CheckIcon,
  EyeIcon,
  FileTextIcon,
  FolderLockIcon,
  LayersIcon,
  Maximize2Icon,
  PinIcon,
  PlusIcon,
  RefreshCwIcon,
  RotateCcwIcon,
  SearchIcon,
  ShieldAlertIcon,
  ShieldCheckIcon,
  SparklesIcon,
  XIcon,
} from "lucide-react"
import type { Company } from "../../lib/entry-path"
import {
  approveDocRevision,
  approveProposal,
  canApproveDocRevision,
  dismissProposal,
  estimateBrainTokenBudget,
  previewCompanyBrainCompact,
  setDocConnectorRevoked,
  toggleCompanyBrainItem,
  togglePinCompanyBrainItem,
  undoCompanyBrainCompact,
  type CompanyBrainDoc,
} from "../../lib/company-brain"
import { BrainCompactTriggerButton } from "./brain-capacity-gauge"
import { clearPinScreenContext, publishPinScreenContext } from "../../lib/pin-widget"
import { cn } from "../../lib/utils"
import { AgentArt } from "../agent-art"
import { MultiFilterPopover, type MultiFilterGroup } from "../content-os/multi-filter-popover"
import { ListPaginationBar, ListSearchInput, ListSortPopover } from "../shell/list-controls"
import { PageHeader, type PageHeaderTabItem } from "../shell/page-header"
import { ResizableSplitPane } from "../shell/resizable-split-pane"
import {
  buildCompanyBrainGraph,
  useLiveCompanyBrain,
  type BrainGraphFilter,
  type BrainGraphNode,
} from "./company-brain-graph"
import {
  CompanyBrainCompactModal,
  CompanyBrainImportModal,
  CompanyBrainRecallModal,
  DocExpandModal,
  type ImportModalInitial,
} from "./company-brain-modals"

const CompanyBrain3DCanvas = dynamic(() => import("./company-brain-3d-canvas"), {
  ssr: false,
  loading: () => (
    <div
      data-testid="company-brain-3d-loading"
      className="flex h-[460px] w-full items-center justify-center rounded-2xl border border-border/70 bg-[#0b1120] text-[13px] text-slate-300 lg:h-full lg:min-h-[520px]"
    >
      Loading Neural Map…
    </div>
  ),
})

export type CompanyBrainViewMode = "map" | "list"
export type BrainListSubTab = "docs" | "rules" | "proposals" | "activity"

const LIST_PAGE_SIZE = 6

const VISIBILITY_OPTIONS = [
  { value: "public", label: "Public" },
  { value: "channel", label: "Channel" },
  { value: "internal", label: "Internal" },
] as const

const CHANNEL_OPTIONS = [
  { value: "website", label: "Website" },
  { value: "email", label: "Email" },
  { value: "telegram", label: "Telegram" },
] as const

const DOC_TYPE_OPTIONS = [
  { value: "reference", label: "Reference" },
  { value: "listing", label: "Listing" },
  { value: "brand_guide", label: "Brand guide" },
  { value: "faq_sheet", label: "FAQ sheet" },
] as const

const CATEGORY_OPTIONS = [
  { value: "fact", label: "Fact" },
  { value: "product", label: "Product" },
  { value: "policy", label: "Policy" },
  { value: "faq", label: "FAQ" },
  { value: "brand", label: "Brand" },
] as const

const SORT_OPTIONS = [
  { value: "updated", label: "Recent" },
  { value: "name", label: "Name A-Z" },
  { value: "hits", label: "Most recalled" },
] as const

function formatShortTime(iso: string): string {
  const ms = Date.parse(iso)
  if (Number.isNaN(ms)) return iso
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
  }).format(new Date(ms))
}

function ingestionBadge(status: CompanyBrainDoc["ingestionStatus"]): string {
  if (status === "indexed") return "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
  if (status === "failed") return "bg-danger-soft text-destructive"
  return "bg-amber-500/10 text-amber-700 dark:text-amber-400"
}

function approvalBadge(status: CompanyBrainDoc["approvalStatus"]): string {
  if (status === "live") return "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
  if (status === "in_review") return "bg-amber-500/10 text-amber-700 dark:text-amber-400"
  return "bg-muted text-muted-foreground"
}

export function CompanyBrainView({
  org,
  scopeSwitch,
  onNavigateCompany,
  initialMode = "map",
  initialSelectedNodeId = "company_core",
  initialListTab = "docs",
}: {
  org: Company
  scopeSwitch?: React.ReactNode
  onNavigateCompany?: (href: string) => void
  initialMode?: CompanyBrainViewMode
  initialSelectedNodeId?: string
  initialListTab?: BrainListSubTab
}) {
  const isAdmin = org.canCreate
  const state = useLiveCompanyBrain(org.slug)
  const graph = React.useMemo(() => buildCompanyBrainGraph(org, state), [org, state])

  const [mode, setMode] = React.useState<CompanyBrainViewMode>(initialMode)
  const [selectedNodeId, setSelectedNodeId] = React.useState<string>(initialSelectedNodeId)
  const [graphFilter, setGraphFilter] = React.useState<BrainGraphFilter>("all")
  const [graphSearch, setGraphSearch] = React.useState("")

  // Structured List controls
  const [listTab, setListTab] = React.useState<BrainListSubTab>(initialListTab)
  const [visFilters, setVisFilters] = React.useState<string[]>([])
  const [typeFilters, setTypeFilters] = React.useState<string[]>([])
  const [channelFilters, setChannelFilters] = React.useState<string[]>([])
  const [listSort, setListSort] = React.useState("updated")
  const [listQuery, setListQuery] = React.useState("")
  const [listLimit, setListLimit] = React.useState(LIST_PAGE_SIZE)

  // Modals
  const [importModal, setImportModal] = React.useState<ImportModalInitial | null>(null)
  const [compactOpen, setCompactOpen] = React.useState(false)
  const [recallOpen, setRecallOpen] = React.useState(false)
  const [expandedDoc, setExpandedDoc] = React.useState<CompanyBrainDoc | null>(null)
  const [notice, setNotice] = React.useState<string | null>(null)

  const selectedNode: BrainGraphNode = React.useMemo(() => {
    return graph.nodes.find((n) => n.id === selectedNodeId) ?? graph.nodes[0]!
  }, [graph.nodes, selectedNodeId])

  const companyBudget = React.useMemo(() => {
    const plan = previewCompanyBrainCompact(state)
    return estimateBrainTokenBudget({
      items: state.items,
      docs: state.docs,
      snapshots: state.snapshots,
      activity: state.activity,
      duplicateCount: plan.mergeableCount,
      staleCount: plan.staleCount,
    })
  }, [state])

  const liveDocsCount = state.docs.filter(
    (d) => d.approvalStatus === "live" && !d.connectorRevoked,
  ).length

  React.useEffect(() => {
    publishPinScreenContext({
      section: "Company Brain",
      tab: mode === "map" ? "Neural Map (3D)" : `Structured List · ${listTab}`,
      entityId: selectedNode?.id,
      entityTitle: selectedNode?.label,
      summary: selectedNode?.summary || `${liveDocsCount} live documents, ${state.items.length} rules, ${state.proposals.length} pending proposals.`,
      highlights: [
        ...(selectedNode ? [selectedNode.kind] : []),
        ...(selectedNode?.visibility ? [selectedNode.visibility] : []),
        `${state.proposals.length} proposals`,
      ],
    })
    return () => clearPinScreenContext()
  }, [mode, listTab, selectedNode, liveDocsCount, state.items.length, state.proposals.length])

  const filteredDocs = React.useMemo(() => {
    const q = listQuery.trim().toLowerCase()
    const list = state.docs.filter((d) => {
      if (visFilters.length > 0 && !visFilters.includes(d.visibility)) return false
      if (typeFilters.length > 0 && !typeFilters.includes(d.kind)) return false
      if (
        channelFilters.length > 0 &&
        (!d.channelTarget || !channelFilters.includes(d.channelTarget))
      ) {
        return false
      }
      if (q && !`${d.title} ${d.summary} ${d.sourceKind}`.toLowerCase().includes(q)) return false
      return true
    })
    return [...list].sort((a, b) =>
      listSort === "name" ? a.title.localeCompare(b.title) : b.updatedAt.localeCompare(a.updatedAt),
    )
  }, [state.docs, visFilters, typeFilters, channelFilters, listQuery, listSort])

  const filteredRules = React.useMemo(() => {
    const q = listQuery.trim().toLowerCase()
    const list = state.items.filter((i) => {
      if (visFilters.length > 0 && !visFilters.includes(i.visibility)) return false
      if (typeFilters.length > 0 && !typeFilters.includes(i.category)) return false
      if (
        channelFilters.length > 0 &&
        (!i.channelTarget || !channelFilters.includes(i.channelTarget))
      ) {
        return false
      }
      if (q && !`${i.title} ${i.content} ${i.category}`.toLowerCase().includes(q)) return false
      return true
    })
    return [...list].sort((a, b) => {
      if (listSort === "name") return a.title.localeCompare(b.title)
      if (listSort === "hits") return b.hits - a.hits
      return b.updatedAt.localeCompare(a.updatedAt)
    })
  }, [state.items, visFilters, typeFilters, channelFilters, listQuery, listSort])

  const filteredProposals = React.useMemo(() => {
    const q = listQuery.trim().toLowerCase()
    return state.proposals.filter((p) => {
      if (visFilters.length > 0 && !visFilters.includes(p.visibility)) return false
      if (typeFilters.length > 0 && !typeFilters.includes(p.category)) return false
      if (q && !`${p.title} ${p.content} ${p.proposedBy}`.toLowerCase().includes(q)) return false
      return true
    })
  }, [state.proposals, visFilters, typeFilters, listQuery])

  const clearAllFilters = React.useCallback(() => {
    setVisFilters([])
    setTypeFilters([])
    setChannelFilters([])
    setListLimit(LIST_PAGE_SIZE)
  }, [])

  const filterGroups = React.useMemo<MultiFilterGroup[]>(() => {
    const typeOptions = listTab === "docs" ? DOC_TYPE_OPTIONS : CATEGORY_OPTIONS
    const typeCount = (value: string) => {
      if (listTab === "docs") return state.docs.filter((d) => d.kind === value).length
      if (listTab === "rules") return state.items.filter((i) => i.category === value).length
      return state.proposals.filter((prop) => prop.category === value).length
    }
    const visCount = (value: string) => {
      if (listTab === "docs") return state.docs.filter((d) => d.visibility === value).length
      if (listTab === "rules") return state.items.filter((i) => i.visibility === value).length
      return state.proposals.filter((prop) => prop.visibility === value).length
    }
    const channelCount = (value: string) => {
      if (listTab === "docs") return state.docs.filter((d) => d.channelTarget === value).length
      if (listTab === "rules") return state.items.filter((i) => i.channelTarget === value).length
      return 0
    }
    return [
      {
        id: "type",
        label: "Type",
        values: typeFilters,
        options: typeOptions.map((option) => ({
          value: option.value,
          label: option.label,
          count: typeCount(option.value),
        })),
      },
      {
        id: "visibility",
        label: "Visibility",
        values: visFilters,
        options: VISIBILITY_OPTIONS.map((option) => ({
          value: option.value,
          label: option.label,
          count: visCount(option.value),
        })),
      },
      {
        id: "channel",
        label: "Channel",
        values: channelFilters,
        options: CHANNEL_OPTIONS.map((option) => ({
          value: option.value,
          label: option.label,
          count: channelCount(option.value),
        })),
      },
    ]
  }, [channelFilters, listTab, state.docs, state.items, state.proposals, typeFilters, visFilters])

  const activeFilterSummary = React.useMemo<string[]>(() => {
    const summary: string[] = []
    const typeOptions = listTab === "docs" ? DOC_TYPE_OPTIONS : CATEGORY_OPTIONS
    for (const value of typeFilters) {
      const option = typeOptions.find((item) => item.value === value)
      summary.push(`Type: ${option?.label ?? value}`)
    }
    for (const value of visFilters) {
      const option = VISIBILITY_OPTIONS.find((item) => item.value === value)
      summary.push(`Visibility: ${option?.label ?? value}`)
    }
    for (const value of channelFilters) {
      const option = CHANNEL_OPTIONS.find((item) => item.value === value)
      summary.push(`Channel: ${option?.label ?? value}`)
    }
    return summary
  }, [channelFilters, listTab, typeFilters, visFilters])

  const activeFilterCount = activeFilterSummary.length

  const brainTabs = React.useMemo<PageHeaderTabItem[]>(
    () => [
      {
        id: "docs",
        label: "Knowledge",
        count: state.docs.length,
        testId: "brain-list-tab-docs",
        ariaLabel: "Knowledge Sources",
      },
      {
        id: "rules",
        label: "Memory & Graph",
        count: state.items.length,
        testId: "brain-list-tab-rules",
        ariaLabel: "Memory & Rules",
      },
      {
        id: "proposals",
        label: "Pending",
        count: state.proposals.length,
        testId: "brain-list-tab-proposals",
        ariaLabel: "Pending Review",
      },
      {
        id: "activity",
        label: "Activity",
        count: state.activity.length,
        testId: "brain-list-tab-activity",
        ariaLabel: "Activity & Compact",
      },
    ],
    [state.activity.length, state.docs.length, state.items.length, state.proposals.length],
  )

  const navigateHref = (href: string) => {
    if (onNavigateCompany) onNavigateCompany(href)
  }

  /* ── Type-Aware Right Inspector (6 Distinct Node Kinds) ── */
  const renderInspector = () => {
    const node = selectedNode

    // 1. company_core
    if (node.kind === "company_core") {
      return (
        <div data-testid="inspector-node-company-core" className="flex min-h-0 flex-1 flex-col">
          <div className="shrink-0 border-b border-border/80 px-5 py-4">
            <div className="flex items-center gap-2">
              <span className="size-2 rounded-full bg-[#e11d48]" aria-hidden="true" />
              <span className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                Company Core
              </span>
            </div>
            <h2 className="mt-1 text-[16px] font-semibold text-foreground">{node.label}</h2>
            <p className="mt-1 text-[12.5px] leading-relaxed text-muted-foreground">{node.summary}</p>
          </div>

          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-lg border border-border bg-muted/25 p-3">
                <div className="text-[11px] font-semibold text-muted-foreground uppercase">Live Sources</div>
                <div className="mt-1 text-[20px] font-semibold tabular-nums text-foreground">{liveDocsCount}</div>
              </div>
              <div className="rounded-lg border border-border bg-muted/25 p-3">
                <div className="text-[11px] font-semibold text-muted-foreground uppercase">Verified Rules</div>
                <div className="mt-1 text-[20px] font-semibold tabular-nums text-foreground">{state.items.length}</div>
              </div>
              <div className="rounded-lg border border-border bg-muted/25 p-3">
                <div className="text-[11px] font-semibold text-muted-foreground uppercase">Pending Review</div>
                <div className="mt-1 text-[20px] font-semibold tabular-nums text-foreground">
                  {state.proposals.length}
                </div>
              </div>
              <div className="rounded-lg border border-border bg-muted/25 p-3">
                <div className="text-[11px] font-semibold text-muted-foreground uppercase">Snapshots</div>
                <div className="mt-1 text-[20px] font-semibold tabular-nums text-foreground">
                  {state.snapshots.length}
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                Quick actions
              </div>
              <div className="flex flex-col gap-2">
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => setImportModal({ mode: "add" })}
                    className="inline-flex h-8.5 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-primary px-3 text-[12.5px] font-semibold text-primary-foreground hover:bg-primary-hover"
                  >
                    <PlusIcon className="size-3.5" strokeWidth={2} aria-hidden="true" />
                    Add / Import Knowledge
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setRecallOpen(true)}
                  className="inline-flex h-8.5 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-border-strong/80 bg-card px-3 text-[12.5px] font-medium text-foreground hover:bg-muted"
                >
                  <SearchIcon className="size-3.5 text-foreground/65" strokeWidth={1.75} aria-hidden="true" />
                  Test Recall
                </button>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => setCompactOpen(true)}
                    className="inline-flex h-8.5 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-border-strong/80 bg-card px-3 text-[12.5px] font-medium text-foreground hover:bg-muted"
                  >
                    <LayersIcon className="size-3.5 text-foreground/65" strokeWidth={1.75} aria-hidden="true" />
                    Compact Brain
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )
    }

    // 2. knowledge_doc
    if (node.kind === "knowledge_doc" && node.doc) {
      const doc = node.doc
      const approvable = canApproveDocRevision(doc)
      return (
        <div data-testid="inspector-node-knowledge-doc" className="flex min-h-0 flex-1 flex-col">
          <div className="shrink-0 border-b border-border/80 px-5 py-4">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className={cn("rounded px-2 py-0.5 text-[11px] font-medium", ingestionBadge(doc.ingestionStatus))}>
                Ingestion: {doc.ingestionStatus}
              </span>
              <span className={cn("rounded px-2 py-0.5 text-[11px] font-medium", approvalBadge(doc.approvalStatus))}>
                Approval: {doc.approvalStatus}
              </span>
            </div>
            <h2 className="mt-2 text-[15.5px] font-semibold text-foreground">{doc.title}</h2>
          </div>

          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
            {doc.connectorRevoked && (
              <div
                role="alert"
                data-testid="doc-revoked-alert"
                className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-danger-soft/60 px-3 py-2.5 text-[12px] font-medium text-destructive"
              >
                <ShieldAlertIcon className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span>Source connector revoked. Live recall is disabled until reconnected and re-approved.</span>
              </div>
            )}

            {/* Source Fingerprint Card */}
            <dl className="grid grid-cols-2 gap-2.5 rounded-lg border border-border bg-muted/25 p-3.5 text-[12px]">
              <div>
                <dt className="text-[10.5px] font-semibold text-muted-foreground uppercase">Source</dt>
                <dd className="mt-0.5 font-medium text-foreground capitalize">{doc.sourceKind}</dd>
              </div>
              <div>
                <dt className="text-[10.5px] font-semibold text-muted-foreground uppercase">Revision</dt>
                <dd className="mt-0.5 font-mono font-medium text-foreground">v{doc.revision}</dd>
              </div>
              <div>
                <dt className="text-[10.5px] font-semibold text-muted-foreground uppercase">SHA-256</dt>
                <dd className="mt-0.5 truncate font-mono text-[11.5px] text-foreground">{doc.contentHash}</dd>
              </div>
              <div>
                <dt className="text-[10.5px] font-semibold text-muted-foreground uppercase">Visibility</dt>
                <dd className="mt-0.5 font-medium text-foreground capitalize">
                  {doc.visibility}
                  {doc.channelTarget ? ` · ${doc.channelTarget}` : ""}
                </dd>
              </div>
              <div>
                <dt className="text-[10.5px] font-semibold text-muted-foreground uppercase">Kind</dt>
                <dd className="mt-0.5 font-medium text-foreground">{doc.kind}</dd>
              </div>
              <div>
                <dt className="text-[10.5px] font-semibold text-muted-foreground uppercase">Size</dt>
                <dd className="mt-0.5 text-foreground">{doc.sizeLabel}</dd>
              </div>
            </dl>

            {/* Preview */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                  Document preview
                </span>
                <button
                  type="button"
                  data-testid="expand-doc-preview-btn"
                  onClick={() => setExpandedDoc(doc)}
                  className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border border-border-strong/80 bg-background/70 px-2 text-[11.5px] font-medium text-foreground hover:bg-muted"
                >
                  <Maximize2Icon className="size-3" strokeWidth={1.75} aria-hidden="true" />
                  Expand preview
                </button>
              </div>
              <div className="rounded-lg border border-border bg-background/60 p-3 text-[12.5px] leading-relaxed text-foreground/85">
                {doc.content ?? doc.summary}
              </div>
            </div>
          </div>

          {isAdmin && (
            <div className="shrink-0 space-y-2 border-t border-border/80 bg-card px-5 py-3.5">
              <button
                type="button"
                data-testid="approve-doc-live-btn"
                disabled={!approvable || doc.approvalStatus === "live"}
                onClick={() => {
                  if (approveDocRevision(org.slug, doc.id)) {
                    setNotice(`Approved "${doc.title}" v${doc.revision} for live recall.`)
                  }
                }}
                className="inline-flex h-8.5 w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-primary px-3 text-[12.5px] font-semibold text-primary-foreground hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-45"
              >
                <CheckIcon className="size-3.5" strokeWidth={2} aria-hidden="true" />
                {doc.approvalStatus === "live" ? "Live (Approved)" : "Approve & Publish Live"}
              </button>
              {!approvable && (
                <p className="text-[11.5px] text-destructive">
                  Cannot publish live until connector is active and ingestion status is indexed.
                </p>
              )}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  data-testid="resync-doc-btn"
                  disabled={Boolean(doc.connectorRevoked)}
                  onClick={() => setImportModal({ mode: "resync_doc", doc })}
                  className="inline-flex h-8 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-border-strong/80 bg-card px-2.5 text-[12px] font-medium text-foreground hover:bg-muted disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <RefreshCwIcon className="size-3.5 text-foreground/65" strokeWidth={1.75} aria-hidden="true" />
                  Re-sync source
                </button>
                {doc.sourceKind === "connector" && (
                  <button
                    type="button"
                    data-testid="toggle-doc-revoked-btn"
                    onClick={() => {
                      const next = !doc.connectorRevoked
                      setDocConnectorRevoked(org.slug, doc.id, next)
                      setNotice(
                        next
                          ? `Marked "${doc.title}" connector as revoked.`
                          : `Restored "${doc.title}" connector; re-approval required before live recall.`,
                      )
                    }}
                    className="inline-flex h-8 cursor-pointer items-center rounded-lg border border-border-strong/80 bg-card px-2.5 text-[12px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
                  >
                    {doc.connectorRevoked ? "Restore connector" : "Simulate revoke"}
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )
    }

    // 3. memory_rule
    if (node.kind === "memory_rule" && node.item) {
      const item = node.item
      return (
        <div data-testid="inspector-node-memory-rule" className="flex min-h-0 flex-1 flex-col">
          <div className="shrink-0 border-b border-border/80 px-5 py-4">
            <div className="flex flex-wrap items-center gap-1.5">
              {item.pinned && (
                <span className="inline-flex items-center gap-1 rounded bg-primary-soft px-2 py-0.5 text-[11px] font-medium text-primary">
                  <PinIcon className="size-3" strokeWidth={1.75} aria-hidden="true" />
                  Pinned
                </span>
              )}
              <span className="rounded bg-muted px-2 py-0.5 text-[11px] font-medium text-foreground/85 capitalize">
                {item.visibility}
              </span>
              <span className="rounded bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground capitalize">
                {item.category}
              </span>
            </div>
            <h2 className="mt-2 text-[15.5px] font-semibold text-foreground">{item.title}</h2>
          </div>

          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
            <div className="rounded-lg border border-border bg-background/60 p-3.5 text-[13px] leading-relaxed text-foreground/90">
              {item.content}
            </div>
            <dl className="grid grid-cols-2 gap-2.5 rounded-lg border border-border bg-muted/25 p-3 text-[12px]">
              <div>
                <dt className="text-[10.5px] font-semibold text-muted-foreground uppercase">Recall hits</dt>
                <dd className="mt-0.5 font-mono font-medium text-foreground">{item.hits}×</dd>
              </div>
              <div>
                <dt className="text-[10.5px] font-semibold text-muted-foreground uppercase">Status</dt>
                <dd className="mt-0.5 font-medium text-foreground">{item.enabled ? "Active" : "Disabled"}</dd>
              </div>
              <div className="col-span-2">
                <dt className="text-[10.5px] font-semibold text-muted-foreground uppercase">Source</dt>
                <dd className="mt-0.5 text-foreground/85">{item.source}</dd>
              </div>
            </dl>
          </div>

          {isAdmin && (
            <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-border/80 bg-card px-5 py-3.5">
              <button
                type="button"
                data-testid="toggle-pin-rule-btn"
                onClick={() => {
                  togglePinCompanyBrainItem(org.slug, item.id)
                  setNotice(item.pinned ? `Unpinned "${item.title}".` : `Pinned "${item.title}" (protected from Compact).`)
                }}
                className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-border-strong/80 bg-card px-2.5 text-[12px] font-medium text-foreground hover:bg-muted"
              >
                <PinIcon className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
                {item.pinned ? "Unpin" : "Pin"}
              </button>
              <button
                type="button"
                data-testid="edit-via-preview-btn"
                onClick={() => setImportModal({ mode: "edit_item", item })}
                className="inline-flex h-8 cursor-pointer items-center rounded-lg bg-foreground px-3 text-[12px] font-medium text-background hover:opacity-90"
              >
                Edit via Preview
              </button>
              <button
                type="button"
                onClick={() => {
                  toggleCompanyBrainItem(org.slug, item.id)
                  setNotice(item.enabled ? `Disabled "${item.title}".` : `Enabled "${item.title}".`)
                }}
                className="inline-flex h-8 cursor-pointer items-center rounded-lg border border-border-strong/80 bg-card px-2.5 text-[12px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                {item.enabled ? "Disable" : "Enable"}
              </button>
            </div>
          )}
        </div>
      )
    }

    // 4. in_review (Proposal)
    if (node.kind === "in_review" && node.proposal) {
      const proposal = node.proposal
      const existingTarget = proposal.targetItemId
        ? state.items.find((i) => i.id === proposal.targetItemId)
        : null
      return (
        <div data-testid="inspector-node-proposal" className="flex min-h-0 flex-1 flex-col">
          <div className="shrink-0 border-b border-border/80 px-5 py-4">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="rounded bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-400">
                Pending {proposal.action}
              </span>
              <span className="text-[12px] text-muted-foreground">Proposed by {proposal.proposedBy}</span>
            </div>
            <h2 className="mt-2 text-[15.5px] font-semibold text-foreground">{proposal.title}</h2>
          </div>

          <div className="min-h-0 flex-1 space-y-3.5 overflow-y-auto p-5">
            {proposal.conflictNote && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-2.5 text-[12px] font-medium text-amber-800 dark:text-amber-300"
              >
                <AlertTriangleIcon className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span>{proposal.conflictNote}</span>
              </div>
            )}

            <p className="text-[12.5px] text-muted-foreground">{proposal.reason}</p>

            {existingTarget && (
              <div className="space-y-1">
                <span className="text-[10.5px] font-semibold text-muted-foreground uppercase">Current live wording</span>
                <div className="rounded-lg border border-border bg-muted/30 p-3 text-[12.5px] text-muted-foreground">
                  {existingTarget.content}
                </div>
              </div>
            )}

            <div className="space-y-1">
              <span className="text-[10.5px] font-semibold text-muted-foreground uppercase">Proposed wording</span>
              <div className="rounded-lg border border-border-strong/75 bg-card p-3 text-[12.5px] text-foreground">
                {proposal.content}
              </div>
            </div>
          </div>

          {isAdmin && (
            <div className="flex shrink-0 items-center gap-2 border-t border-border/80 bg-card px-5 py-3.5">
              <button
                type="button"
                data-testid="approve-proposal-btn"
                onClick={() => {
                  const res = approveProposal(org.slug, proposal.id)
                  if (res) {
                    setSelectedNodeId(`rule:${res.item.id}`)
                    setNotice(`Approved and merged "${proposal.title}" into Company Brain.`)
                  }
                }}
                className="inline-flex h-8.5 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-primary px-3 text-[12.5px] font-semibold text-primary-foreground hover:bg-primary-hover"
              >
                <CheckIcon className="size-3.5" strokeWidth={2} aria-hidden="true" />
                Approve &amp; Merge
              </button>
              <button
                type="button"
                data-testid="dismiss-proposal-btn"
                onClick={() => {
                  dismissProposal(org.slug, proposal.id)
                  setSelectedNodeId("company_core")
                  setNotice(`Dismissed proposal "${proposal.title}".`)
                }}
                className="inline-flex h-8.5 cursor-pointer items-center rounded-lg border border-border-strong/80 bg-card px-3 text-[12.5px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                Dismiss
              </button>
            </div>
          )}
        </div>
      )
    }

    // 5. agent_brain (STRICTLY READ-ONLY here!)
    if (node.kind === "agent_brain" && node.agentId) {
      const connectedNodes = (node.connectedSourceIds ?? [])
        .map((id) => graph.nodes.find((n) => n.id === id))
        .filter((n): n is BrainGraphNode => Boolean(n))
      const agentHref = `/${org.slug}?section=agents&agent=${node.agentId}`

      return (
        <div data-testid="inspector-node-agent-brain" className="flex min-h-0 flex-1 flex-col">
          <div className="shrink-0 border-b border-border/80 px-5 py-4">
            <div className="flex items-center gap-3">
              <span className="block size-10 shrink-0 overflow-hidden rounded-full ring-1 ring-border">
                <AgentArt id={node.agentId} size={40} />
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="rounded bg-muted px-1.5 py-0.5 text-[10.5px] font-medium text-muted-foreground">
                    Read-only node
                  </span>
                </div>
                <h2 className="mt-0.5 truncate text-[15.5px] font-semibold text-foreground">{node.label}</h2>
              </div>
            </div>
          </div>

          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
            <p className="text-[12.5px] leading-relaxed text-foreground/85">{node.summary}</p>

            {node.agentId === "coco" && (
              <div
                data-testid="coco-security-notice"
                className="flex items-start gap-2 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3 py-2.5 text-[12px] text-emerald-800 dark:text-emerald-300"
              >
                <ShieldCheckIcon className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span>
                  External channels (Website / Email / Telegram) strictly recall Public &amp; matching Channel sources only. Internal sources are blocked.
                </span>
              </div>
            )}

            <div className="rounded-lg border border-border bg-muted/25 px-3.5 py-2.5 text-[12px] text-muted-foreground">
              Read-only reference node. Edit agent-specific memory inside Agent Team.
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                Connected Company Brain sources ({connectedNodes.length})
              </div>
              <ul className="divide-y divide-border/70 rounded-lg border border-border">
                {connectedNodes.map((src) => (
                  <li key={src.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedNodeId(src.id)}
                      className="flex w-full cursor-pointer items-center justify-between gap-2 px-3 py-2 text-left text-[12px] hover:bg-muted/40"
                    >
                      <span className="truncate font-medium text-foreground">{src.label}</span>
                      <span className="shrink-0 text-[11px] text-muted-foreground capitalize">{src.visibility}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="shrink-0 border-t border-border/80 bg-card px-5 py-3.5">
            <a
              href={agentHref}
              data-testid="open-agent-brain-link"
              onClick={(e) => {
                if (!onNavigateCompany) return
                e.preventDefault()
                navigateHref(agentHref)
              }}
              className="inline-flex h-8.5 w-full items-center justify-center gap-1.5 rounded-lg border border-border-strong/80 bg-background/70 px-3 text-[12.5px] font-medium text-foreground hover:bg-muted"
            >
              Open Agent Brain
              <ArrowUpRightIcon className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
            </a>
          </div>
        </div>
      )
    }

    // 6. project_scope (STRICTLY READ-ONLY here!)
    const projectHref = node.projectSlug ? `/${org.slug}/${node.projectSlug}` : `/${org.slug}`
    const inheritedNodes = (node.connectedSourceIds ?? [])
      .map((id) => graph.nodes.find((n) => n.id === id))
      .filter((n): n is BrainGraphNode => Boolean(n))

    return (
      <div data-testid="inspector-node-project-scope" className="flex min-h-0 flex-1 flex-col">
        <div className="shrink-0 border-b border-border/80 px-5 py-4">
          <div className="flex items-center gap-2">
            <FolderLockIcon className="size-4 text-foreground/65" strokeWidth={1.75} aria-hidden="true" />
            <span className="rounded bg-muted px-1.5 py-0.5 text-[10.5px] font-medium text-muted-foreground">
              Read-only isolated scope
            </span>
          </div>
          <h2 className="mt-1.5 text-[15.5px] font-semibold text-foreground">
            {node.projectName ?? node.label}
          </h2>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
          <div
            data-testid="project-isolation-guard"
            className="flex items-start gap-2 rounded-lg border border-border-strong/75 bg-muted/25 px-3.5 py-3 text-[12.5px] leading-relaxed text-foreground/85"
          >
            <ShieldCheckIcon className="mt-0.5 size-4 shrink-0 text-foreground/65" strokeWidth={1.75} aria-hidden="true" />
            <span>
              Project data stays isolated and never leaks into Company Brain unless explicitly promoted by an Admin.
            </span>
          </div>

          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
              Inherited Company Brain sources ({inheritedNodes.length})
            </div>
            <ul className="divide-y divide-border/70 rounded-lg border border-border">
              {inheritedNodes.map((src) => (
                <li key={src.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedNodeId(src.id)}
                    className="flex w-full cursor-pointer items-center justify-between gap-2 px-3 py-2 text-left text-[12px] hover:bg-muted/40"
                  >
                    <span className="truncate font-medium text-foreground">{src.label}</span>
                    <span className="shrink-0 text-[11px] text-muted-foreground capitalize">{src.visibility}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="shrink-0 border-t border-border/80 bg-card px-5 py-3.5">
          <a
            href={projectHref}
            data-testid="open-project-link"
            className="inline-flex h-8.5 w-full items-center justify-center gap-1.5 rounded-lg border border-border-strong/80 bg-background/70 px-3 text-[12.5px] font-medium text-foreground hover:bg-muted"
          >
            Open Project
            <ArrowUpRightIcon className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
          </a>
        </div>
      </div>
    )
  }

  const inspectorCard = (
    <aside
      data-testid="company-brain-inspector"
      className="flex min-h-[380px] flex-1 flex-col overflow-hidden rounded-xl border border-border-strong/75 bg-card shadow-xs lg:min-h-0"
    >
      {renderInspector()}
    </aside>
  )

  return (
    <section
      aria-labelledby="company-brain-heading"
      data-testid="company-brain"
      className="flex min-h-full w-full flex-col bg-muted/35 lg:h-full lg:min-h-0 lg:overflow-hidden"
    >
      <PageHeader
        testId="company-brain-fixed-header"
        title="Brain"
        titleId="company-brain-heading"
        titleAriaLabel="Company Brain"
        icon={<BrainIcon className="size-4" strokeWidth={1.8} aria-hidden="true" />}
        badge="Company"
        badgeTestId="company-brain-scope-badge"
        actions={
          <>
            <div
              role="group"
              aria-label="Brain view mode"
              className="inline-flex h-8 items-center rounded-lg border border-border-strong/70 bg-muted/40 p-0.5"
            >
              <button
                type="button"
                data-testid="brain-mode-map"
                aria-pressed={mode === "map"}
                onClick={() => setMode("map")}
                className={cn(
                  "inline-flex h-7 cursor-pointer items-center gap-1 rounded-md px-2.5 text-[11.5px] font-medium transition-colors",
                  mode === "map"
                    ? "bg-card text-foreground shadow-2xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                Neural Map (3D)
              </button>
              <button
                type="button"
                data-testid="brain-mode-list"
                aria-pressed={mode === "list"}
                onClick={() => setMode("list")}
                className={cn(
                  "inline-flex h-7 cursor-pointer items-center gap-1 rounded-md px-2.5 text-[11.5px] font-medium transition-colors",
                  mode === "list"
                    ? "bg-card text-foreground shadow-2xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                Structured List
              </button>
            </div>

            <span
              data-testid="brain-role-badge"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border-strong/80 bg-background px-2.5 text-[12px] font-medium text-foreground/85"
            >
              {isAdmin ? (
                <>
                  <ShieldCheckIcon className="size-3.5 text-emerald-600" strokeWidth={1.75} aria-hidden="true" />
                  Org Admin · Can ingest
                </>
              ) : (
                <>
                  <EyeIcon className="size-3.5 text-foreground/60" strokeWidth={1.75} aria-hidden="true" />
                  Member · View only
                </>
              )}
            </span>

            {scopeSwitch}
            <button
              type="button"
              data-testid="brain-test-recall-btn"
              onClick={() => setRecallOpen(true)}
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong/80 bg-card px-3 text-[12.5px] font-medium text-foreground hover:bg-muted"
            >
              <SearchIcon className="size-3.5 text-foreground/65" strokeWidth={1.75} aria-hidden="true" />
              Test Recall
            </button>

            {isAdmin && (
              <>
                <BrainCompactTriggerButton
                  budget={companyBudget}
                  testId="brain-compact-btn"
                  onClick={() => setCompactOpen(true)}
                />
                <button
                  type="button"
                  data-testid="brain-add-import-btn"
                  onClick={() => setImportModal({ mode: "add" })}
                  className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-primary px-3.5 text-[12.5px] font-semibold text-primary-foreground shadow-2xs hover:bg-primary-hover"
                >
                  <PlusIcon className="size-3.5" strokeWidth={2} aria-hidden="true" />
                  Add / Import
                </button>
              </>
            )}
          </>
        }
        tabs={brainTabs}
        activeTab={listTab}
        onTabChange={(id) => {
          setMode("list")
          setListTab(id as BrainListSubTab)
          setListLimit(LIST_PAGE_SIZE)
        }}
        tablistLabel="Company Brain sections"
        controls={
          listTab !== "activity" ? (
            <>
              <ListSearchInput
                ariaLabel="Search Company Brain"
                testId="brain-list-search"
                value={listQuery}
                onChange={(v) => {
                  setListQuery(v)
                  setListLimit(LIST_PAGE_SIZE)
                }}
                placeholder="Search knowledge or rules…"
                className="w-40 min-w-0 sm:w-56"
              />
              <MultiFilterPopover
                testId="brain-filter-popover"
                groups={filterGroups}
                activeCount={activeFilterCount}
                activeSummary={activeFilterSummary}
                align="left"
                onChange={(groupId, nextValues) => {
                  if (groupId === "type") setTypeFilters(nextValues)
                  else if (groupId === "visibility") setVisFilters(nextValues)
                  else if (groupId === "channel") setChannelFilters(nextValues)
                  setListLimit(LIST_PAGE_SIZE)
                }}
                onReset={clearAllFilters}
              />
              <ListSortPopover
                testId="brain-sort-popover"
                value={listSort}
                options={SORT_OPTIONS}
                align="right"
                onChange={(value) => {
                  setListSort(value)
                  setListLimit(LIST_PAGE_SIZE)
                }}
              />
            </>
          ) : undefined
        }
        notice={
          notice ? (
            <div
              role="status"
              data-testid="company-brain-notice"
              className="flex items-center justify-between gap-3 rounded-lg border border-border-strong/75 bg-background px-3.5 py-2 text-[12.5px] text-foreground shadow-2xs"
            >
              <span className="flex items-center gap-2">
                <CheckCircle2Icon className="size-3.5 shrink-0 text-emerald-600" strokeWidth={1.75} aria-hidden="true" />
                {notice}
              </span>
              <button
                type="button"
                aria-label="Dismiss notice"
                onClick={() => setNotice(null)}
                className="cursor-pointer rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <XIcon className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>
          ) : undefined
        }
      />

      {/* Main Split Body */}
      <div className="flex-1 lg:min-h-0 lg:overflow-hidden">
        <div className="mx-auto flex w-full max-w-[1360px] flex-col px-4 py-4 sm:px-6 lg:h-full lg:min-h-0 lg:px-8">
          {mode === "map" ? (
            <ResizableSplitPane
              storageKey="company-brain-3d"
              defaultLeftPercent={64}
              minLeftPx={420}
              minRightPx={320}
              disableInnerScroll
              className="lg:min-h-0 lg:flex-1"
              leftClassName="lg:min-h-0"
              rightClassName="lg:min-h-0"
              left={
                <CompanyBrain3DCanvas
                  graph={graph}
                  selectedNodeId={selectedNode.id}
                  onSelectNode={setSelectedNodeId}
                  filter={graphFilter}
                  onFilterChange={setGraphFilter}
                  searchQuery={graphSearch}
                  onSearchChange={setGraphSearch}
                />
              }
              right={inspectorCard}
            />
          ) : (
            <ResizableSplitPane
              storageKey="company-brain-list"
              defaultLeftPercent={56}
              minLeftPx={380}
              minRightPx={320}
              disableInnerScroll
              className="lg:min-h-0 lg:flex-1"
              leftClassName="lg:min-h-0"
              rightClassName="lg:min-h-0"
              left={
                <div
                  data-testid="company-brain-structured-list"
                  className="flex flex-1 flex-col overflow-hidden rounded-xl border border-border-strong/75 bg-card shadow-xs lg:min-h-0"
                >
                  {/* Scrollable List Body */}
                  <div className="min-h-0 flex-1 lg:overflow-y-auto lg:overscroll-contain">
                    {listTab === "docs" && (
                      <ul className="divide-y divide-border/75">
                        {filteredDocs.slice(0, listLimit).map((doc) => {
                          const nodeId = `doc:${doc.id}`
                          const active = selectedNode.id === nodeId
                          return (
                            <li key={doc.id}>
                              <button
                                type="button"
                                data-testid={`brain-doc-row-${doc.id}`}
                                onClick={() => setSelectedNodeId(nodeId)}
                                className={cn(
                                  "flex w-full cursor-pointer items-start justify-between gap-3 px-4 py-3.5 text-left transition-colors",
                                  active ? "bg-muted/60" : "hover:bg-muted/30",
                                )}
                              >
                                <div className="flex min-w-0 items-start gap-2.5">
                                  <FileTextIcon className="mt-0.5 size-4 shrink-0 text-foreground/60" strokeWidth={1.75} aria-hidden="true" />
                                  <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span className="text-[13.5px] font-semibold text-foreground">{doc.title}</span>
                                      <span className="font-mono text-[11px] text-muted-foreground">v{doc.revision}</span>
                                    </div>
                                    <p className="mt-0.5 line-clamp-2 text-[12px] text-muted-foreground">{doc.summary}</p>
                                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                                      <span className={cn("rounded px-1.5 py-0.5 font-medium", approvalBadge(doc.approvalStatus))}>
                                        {doc.approvalStatus}
                                      </span>
                                      <span className="rounded bg-muted px-1.5 py-0.5 text-muted-foreground capitalize">
                                        {doc.visibility}
                                      </span>
                                      {doc.connectorRevoked && (
                                        <span className="rounded bg-danger-soft px-1.5 py-0.5 font-medium text-destructive">
                                          Connector revoked
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              </button>
                            </li>
                          )
                        })}
                      </ul>
                    )}

                    {listTab === "rules" && (
                      <ul className="divide-y divide-border/75">
                        {filteredRules.slice(0, listLimit).map((item) => {
                          const nodeId = `rule:${item.id}`
                          const active = selectedNode.id === nodeId
                          return (
                            <li key={item.id}>
                              <button
                                type="button"
                                data-testid={`brain-rule-row-${item.id}`}
                                onClick={() => setSelectedNodeId(nodeId)}
                                className={cn(
                                  "flex w-full cursor-pointer items-start justify-between gap-3 px-4 py-3.5 text-left transition-colors",
                                  active ? "bg-muted/60" : "hover:bg-muted/30",
                                )}
                              >
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="text-[13.5px] font-semibold text-foreground">{item.title}</span>
                                    {item.pinned && (
                                      <span className="rounded bg-primary-soft px-1.5 py-0.5 text-[10.5px] font-medium text-primary">
                                        Pinned
                                      </span>
                                    )}
                                    <span className="rounded bg-muted px-1.5 py-0.5 text-[10.5px] text-muted-foreground capitalize">
                                      {item.visibility}
                                    </span>
                                  </div>
                                  <p className="mt-1 line-clamp-2 text-[12px] text-muted-foreground">{item.content}</p>
                                </div>
                                <span className="shrink-0 font-mono text-[11.5px] text-muted-foreground tabular-nums">
                                  {item.hits}×
                                </span>
                              </button>
                            </li>
                          )
                        })}
                      </ul>
                    )}

                    {listTab === "proposals" && (
                      filteredProposals.length === 0 ? (
                        <div className="px-5 py-10 text-center text-[13px] text-muted-foreground">
                          <SparklesIcon className="mx-auto size-5 text-foreground/45" strokeWidth={1.75} aria-hidden="true" />
                          <p className="mt-2 font-medium text-foreground">No pending proposals</p>
                        </div>
                      ) : (
                        <ul className="divide-y divide-border/75">
                          {filteredProposals.slice(0, listLimit).map((prop) => {
                            const nodeId = `proposal:${prop.id}`
                            const active = selectedNode.id === nodeId
                            return (
                              <li key={prop.id}>
                                <button
                                  type="button"
                                  data-testid={`brain-proposal-row-${prop.id}`}
                                  onClick={() => setSelectedNodeId(nodeId)}
                                  className={cn(
                                    "flex w-full cursor-pointer flex-col gap-1 px-4 py-3.5 text-left transition-colors",
                                    active ? "bg-muted/60" : "hover:bg-muted/30",
                                  )}
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-[13.5px] font-semibold text-foreground">{prop.title}</span>
                                    <span className="rounded bg-amber-500/10 px-1.5 py-0.5 text-[10.5px] font-medium text-amber-700 dark:text-amber-400">
                                      by {prop.proposedBy}
                                    </span>
                                  </div>
                                  <p className="text-[12px] text-muted-foreground">{prop.reason}</p>
                                </button>
                              </li>
                            )
                          })}
                        </ul>
                      )
                    )}

                    {listTab === "activity" && (
                      <div className="divide-y divide-border/75">
                        {state.snapshots.length > 0 && isAdmin && (
                          <div className="space-y-2 bg-muted/20 px-4 py-3">
                            <div className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                              Reversible Compact Snapshots ({state.snapshots.length})
                            </div>
                            {state.snapshots.map((snap) => (
                              <div
                                key={snap.id}
                                className="flex items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 py-2 text-[12px]"
                              >
                                <span className="truncate font-medium text-foreground">{snap.label}</span>
                                <button
                                  type="button"
                                  data-testid={`undo-compact-${snap.id}`}
                                  onClick={() => {
                                    if (undoCompanyBrainCompact(org.slug, snap.id)) {
                                      setNotice(`Restored Company Brain from snapshot "${snap.label}".`)
                                    }
                                  }}
                                  className="inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-md border border-border-strong/80 bg-background/70 px-2.5 text-[11.5px] font-medium text-foreground hover:bg-muted"
                                >
                                  <RotateCcwIcon className="size-3" strokeWidth={1.75} aria-hidden="true" />
                                  Undo snapshot
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                        <ul className="divide-y divide-border/75">
                          {state.activity.slice(0, listLimit).map((act) => (
                            <li key={act.id} className="flex items-start justify-between gap-3 px-4 py-3 text-[12.5px]">
                              <div className="min-w-0">
                                <span className="mr-2 rounded bg-muted px-1.5 py-0.5 text-[10.5px] font-medium text-foreground/80 capitalize">
                                  {act.action}
                                </span>
                                <span className="text-foreground/90">{act.detail}</span>
                              </div>
                              <span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">
                                {formatShortTime(act.at)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>

                  {/* Pagination Footer */}
                  <ListPaginationBar
                    total={
                      listTab === "docs"
                        ? filteredDocs.length
                        : listTab === "rules"
                          ? filteredRules.length
                          : listTab === "proposals"
                            ? filteredProposals.length
                            : state.activity.length
                    }
                    shown={listLimit}
                    pageSize={LIST_PAGE_SIZE}
                    itemLabel={listTab === "docs" ? "sources" : listTab === "rules" ? "rules" : "entries"}
                    testId="brain-list-pagination"
                    onLoadMore={() => setListLimit((n) => n + LIST_PAGE_SIZE)}
                  />
                </div>
              }
              right={inspectorCard}
            />
          )}
        </div>
      </div>

      {/* Modals */}
      {isAdmin && importModal && (
        <CompanyBrainImportModal
          orgSlug={org.slug}
          state={state}
          initial={importModal}
          onClose={() => setImportModal(null)}
          onApplied={(msg) => setNotice(msg)}
        />
      )}

      {isAdmin && compactOpen && (
        <CompanyBrainCompactModal
          orgSlug={org.slug}
          state={state}
          onClose={() => setCompactOpen(false)}
          onApplied={(msg) => setNotice(msg)}
        />
      )}

      {recallOpen && <CompanyBrainRecallModal state={state} onClose={() => setRecallOpen(false)} />}

      {expandedDoc && <DocExpandModal doc={expandedDoc} onClose={() => setExpandedDoc(null)} />}
    </section>
  )
}
