"use client"

// Leads (project level): people who left their email in a website chat (added
// automatically), were added by hand or imported from a CSV. A table with
// search, filters and sort run on the server, loading more as it scrolls; a
// row opens the lead's profile (`#leads:<id>`).

import * as React from "react"
import { ArrowUpDownIcon, ChevronRightIcon, PlusIcon, SearchIcon, Trash2Icon, UploadIcon } from "lucide-react"
import { cn } from "@/lib/utils"
import { formatDate } from "@/lib/time"
import { IS_MOCK } from "@/lib/data/client"
import { IS_RELEASE } from "@/lib/release"
import { clearPinScreenContext, publishPinScreenContext } from "@/lib/pin-widget"
import { deriveLeadSmartIntel } from "@/lib/project-os"
import { isUuid } from "@/lib/widget-core"
import {
  LeadConsentBadge,
  LeadIcpBadge,
  LeadSourceChannelIcon,
} from "@/components/project-os/lead-smart-intel-card"
import {
  ALL_LEADS, assistantLabel, LEAD_SOURCES, LEAD_STAGE_LABEL, LEAD_STAGES, NO_ASSISTANT,
  type LeadQuery, type LeadSort, type LeadStage, type ProjectDirectory, type ProjectLead,
} from "@/lib/data/project-crm"
import { activeFilterCount, FilterChips, FilterPopover, type FilterSection } from "@/components/ui/filter-popover"
import { LoadMore } from "@/components/ui/load-more"
import { Checkbox } from "@/components/ui/checkbox"
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { useCanOperate } from "../website-agents/conversations/conversations"
import { useWebsiteHash } from "../website-agents/routes"
import { SkeletonList } from "../website-agents/shell/skeleton"
import { Btn } from "../website-agents/ui"
import { useActiveProjectId, useProjectDirectory } from "../conversations/use-project"
import { AddLeadDialog, ImportLeadsDialog } from "./lead-dialogs"
import { LeadProfile } from "./lead-profile"
import { goTo, sourceLabel, StageChip } from "./lead-ui"
import { removeLeads, removeMatchingLeads, useProjectLead, useProjectLeads } from "./use-leads"

const SORTS: { id: LeadSort; label: string }[] = [
  { id: "newest", label: "Newest first" },
  { id: "oldest", label: "Oldest first" },
  { id: "email", label: "Email A–Z" },
]
export function LeadsView({ projectId }: { projectId?: string } = {}) {
  const hash = useWebsiteHash()
  const active = useActiveProjectId()
  const workspaceId = projectId ?? active ?? (IS_MOCK ? "mock" : undefined)
  const directory = useProjectDirectory(IS_MOCK ? undefined : workspaceId)
  const [query, setQuery] = React.useState<LeadQuery>(ALL_LEADS)
  const data = useProjectLeads(workspaceId, query)
  const operate = useCanOperate(IS_MOCK ? undefined : workspaceId)
  const canWrite = IS_MOCK || operate === true
  const [, leadId] = hash.replace(/^#/, "").split(":")
  const profileId = leadId && (isUuid(leadId) || IS_MOCK) ? leadId : undefined
  const [revision, bump] = React.useReducer((value: number) => value + 1, 0)
  const fetched = useProjectLead(workspaceId, profileId, revision)
  const listed = profileId ? data.leads.find((lead) => lead.id === profileId) : undefined

  return (
    <>
      {profileId && (
        <LeadProfile
          lead={fetched.lead ?? (fetched.loading ? listed : undefined)}
          loading={fetched.loading && !listed}
          workspaceId={workspaceId}
          directory={directory}
          canWrite={canWrite}
          onChanged={() => { bump(); data.reload() }}
        />
      )}
      {/* The list stays mounted under a profile, so going back keeps its pages and scroll position. */}
      <div hidden={Boolean(profileId)} className="h-full min-h-0">
        <LeadsTable data={data} query={query} onQuery={setQuery} workspaceId={workspaceId} directory={directory} canWrite={canWrite} hidden={Boolean(profileId)} />
      </div>
    </>
  )
}

function LeadsTable({ data, query, onQuery, workspaceId, directory, canWrite, hidden }: {
  data: ReturnType<typeof useProjectLeads>
  query: LeadQuery
  onQuery: (next: LeadQuery) => void
  workspaceId?: string
  directory: ProjectDirectory
  canWrite: boolean
  /** A profile is open on top: the list keeps its pages, and its scroll position comes back after. */
  hidden: boolean
}) {
  const scroller = React.useRef<HTMLDivElement>(null)
  const scrollTop = React.useRef(0)
  React.useLayoutEffect(() => {
    if (!hidden && scroller.current) scroller.current.scrollTop = scrollTop.current
  }, [hidden])
  const [search, setSearch] = React.useState(query.search)
  const [picked, setPicked] = React.useState<Set<string>>(new Set())
  /** "Select all N matching": the delete runs on the server for the whole query. */
  const [allMatching, setAllMatching] = React.useState(false)
  const [confirmDelete, setConfirmDelete] = React.useState(false)
  const [dialog, setDialog] = React.useState<"add" | "import" | null>(null)
  const [error, setError] = React.useState<string>()
  const rows = data.leads
  const matching = data.matching ?? 0
  const allPicked = rows.length > 0 && rows.every((lead) => picked.has(lead.id))
  const selected = allMatching ? matching : picked.size
  const open = (lead: ProjectLead) => goTo(`#leads:${lead.id}`)

  React.useEffect(() => {
    if (IS_RELEASE || hidden) return
    const highIntentCount = rows.filter((lead) => {
      const intel = deriveLeadSmartIntel({
        email: lead.email,
        name: lead.name,
        source: lead.source,
        note: lead.tags.join(" "),
        createdAt: lead.createdAt,
      })
      return intel.icpScore >= 70
    }).length
    publishPinScreenContext({
      section: "Project Leads CRM",
      summary: `${matching} matching leads (${highIntentCount} high-intent ICP >= 70).`,
      highlights: [`${matching} leads`, `${highIntentCount} high-intent`],
    })
    return () => clearPinScreenContext()
  }, [hidden, matching, rows])

  // Typing waits for a pause before it asks the server.
  React.useEffect(() => {
    if (search === query.search) return
    const timer = window.setTimeout(() => change({ search }), 250)
    return () => window.clearTimeout(timer)
  })

  function change(patch: Partial<LeadQuery>) {
    onQuery({ ...query, ...patch })
    clearPicks()
  }

  function clearPicks() {
    setPicked(new Set())
    setAllMatching(false)
    setConfirmDelete(false)
  }

  function togglePick(id: string, on: boolean) {
    setPicked((set) => { const next = new Set(set); if (on) next.add(id); else next.delete(id); return next })
    setAllMatching(false)
    setConfirmDelete(false)
  }

  async function deletePicked() {
    if (!confirmDelete) { setConfirmDelete(true); return }
    setError(undefined)
    try {
      if (allMatching && workspaceId) await removeMatchingLeads(workspaceId, query)
      else await removeLeads([...picked])
      clearPicks()
      data.reload()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The leads could not be deleted.")
    } finally {
      setConfirmDelete(false)
    }
  }

  const sections = sectionsFor(query, change, data, directory)
  const filtered = query.search.trim() !== "" || activeFilterCount(sections) > 0

  const titleRow = (
    <>
      <div className="min-w-0 flex-1">
        <h1 className={cn("m-0 flex items-center gap-2 font-semibold", IS_RELEASE ? "text-[20px]" : "text-[18px] tracking-tight text-foreground")}>
          Leads
          <span className="rounded-full bg-muted px-2 py-0.5 text-[12.5px] font-medium text-muted-foreground tabular-nums" aria-label={`${data.counts?.project ?? "–"} leads`}>
            {data.counts ? data.counts.project.toLocaleString("en-US") : "–"}
          </span>
        </h1>
      </div>
      {canWrite && workspaceId && (
        <div className="flex shrink-0 gap-2">
          <Btn variant="secondary" onClick={() => setDialog("import")} className="h-9"><UploadIcon className="size-4" aria-hidden />Import CSV</Btn>
          <Btn onClick={() => setDialog("add")} className="h-9"><PlusIcon className="size-4" aria-hidden />Add lead</Btn>
        </div>
      )}
    </>
  )

  const controlsContent = (
    <>
      <label className="flex h-9 min-w-0 flex-1 basis-56 items-center gap-2 rounded-[10px] border bg-card px-2.5 text-faint focus-within:border-primary sm:max-w-sm">
        <SearchIcon className="size-4 shrink-0" aria-hidden />
        <input type="search" value={search} onChange={(event) => setSearch(event.target.value)}
          placeholder="Search by email, name or tag" aria-label="Search leads"
          className="min-w-0 flex-1 bg-transparent text-[13.5px] text-foreground outline-none placeholder:text-faint" />
      </label>
      <FilterPopover sections={sections} onClear={() => change({ stage: "", source: "", assistant: "", tags: [] })} label="Filter leads" summary="Showing every lead" align="start" />
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Btn variant="secondary" className="h-9" aria-label={`Sort: ${SORTS.find((s) => s.id === query.sort)?.label}`}>
            <ArrowUpDownIcon className="size-4" aria-hidden />{SORTS.find((s) => s.id === query.sort)?.label}
          </Btn>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          <DropdownMenuRadioGroup value={query.sort} onValueChange={(value) => change({ sort: value as LeadSort })}>
            {SORTS.map((s) => <DropdownMenuRadioItem key={s.id} value={s.id}>{s.label}</DropdownMenuRadioItem>)}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      {canWrite && selected > 0 && (
        <Btn variant="secondary" onClick={() => void deletePicked()} className={cn("h-9", confirmDelete && "border-destructive text-destructive")}>
          <Trash2Icon className="size-4" aria-hidden />
          {confirmDelete ? `Delete ${allMatching ? "all " : ""}${selected.toLocaleString("en-US")}? Click to confirm` : `Delete ${selected.toLocaleString("en-US")}`}
        </Btn>
      )}
      <span className="ml-auto text-[12.5px] text-muted-foreground tabular-nums" role="status">
        {data.loading || data.matching === undefined ? "" : filtered
          ? `${matching.toLocaleString("en-US")} matching`
          : `${matching.toLocaleString("en-US")} ${matching === 1 ? "lead" : "leads"}`}
      </span>
    </>
  )

  return (
    <div className="flex h-full min-h-0 flex-col bg-background" data-testid="leads">
      {IS_RELEASE ? (
        <>
          <header className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b bg-card px-4 py-2 md:px-6">
            {titleRow}
          </header>
          <div className="flex shrink-0 flex-wrap items-center gap-2 px-4 pt-3 md:px-6">
            {controlsContent}
          </div>
          <div className="shrink-0 px-4 pt-2 empty:hidden md:px-6">
            <FilterChips sections={sections} />
          </div>
        </>
      ) : (
        <header className="flex w-full shrink-0 flex-col gap-2 border-b border-border bg-card px-4 sm:px-6 py-3">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">{titleRow}</div>
          <div className="flex flex-wrap items-center gap-2">{controlsContent}</div>
        </header>
      )}
      {canWrite && allPicked && matching > rows.length && (
        <p className="m-0 mx-4 mt-2 flex shrink-0 flex-wrap items-center gap-x-2 rounded-lg bg-primary-soft px-3 py-1.5 text-[13px] md:mx-6" role="status">
          {allMatching
            ? <>All {matching.toLocaleString("en-US")} matching leads are selected.<button type="button" className="font-medium text-primary hover:underline" onClick={clearPicks}>Clear selection</button></>
            : <>The {rows.length.toLocaleString("en-US")} loaded leads are selected.<button type="button" className="font-medium text-primary hover:underline" onClick={() => { setAllMatching(true); setConfirmDelete(false) }}>Select all {matching.toLocaleString("en-US")} matching</button></>}
        </p>
      )}
      {(data.error || error) && <p role="alert" className="m-0 shrink-0 px-4 pt-2 text-[13px] text-destructive md:px-6">{error ?? data.error}</p>}

      <div ref={scroller} onScroll={(event) => { if (!hidden) scrollTop.current = event.currentTarget.scrollTop }}
        className="min-h-0 flex-1 overflow-y-auto px-4 py-3 [scrollbar-width:thin] md:px-6">
        <div className="overflow-hidden rounded-xl border bg-card">
          {data.loading ? (
            <SkeletonList rows={8} rowHeight={52} className="px-4" />
          ) : rows.length === 0 ? (
            <div className="flex min-h-48 flex-col items-center justify-center gap-1 p-6 text-center">
              <p className="m-0 text-[14px] font-medium">{filtered ? "No leads match" : "No leads yet"}</p>
              <p className="m-0 max-w-sm text-[13px] text-muted-foreground">
                {filtered ? "Try another email, name or tag, or clear the filters." : "When a visitor leaves their email in a website chat, they show up here. You can also add a lead or import a CSV."}
              </p>
            </div>
          ) : (
            <>
              {/* Phones: one card per lead. */}
              <ul className="divide-y md:hidden" aria-label="Leads">
                {rows.map((lead) => {
                  const smart = !IS_RELEASE
                    ? deriveLeadSmartIntel({
                        email: lead.email,
                        name: lead.name,
                        source: sourceLabel(lead, directory),
                        note: lead.tags.join(" "),
                        createdAt: lead.createdAt,
                      })
                    : null
                  return (
                    <li key={lead.id}>
                      <button type="button" onClick={() => open(lead)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-accent/60">
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[13.5px] font-medium">{lead.email}</span>
                          <span className="block truncate text-[12.5px] text-muted-foreground">
                            {[lead.name, sourceLabel(lead, directory), formatDate(lead.createdAt)].filter(Boolean).join(" · ")}
                          </span>
                          {smart && (
                            <span className="mt-1 flex flex-wrap items-center gap-1.5">
                              <LeadIcpBadge intel={smart} compact />
                              <LeadConsentBadge consentAt={smart.consentAt} />
                            </span>
                          )}
                        </span>
                        <StageChip stage={lead.stage} />
                        <ChevronRightIcon className="size-4 shrink-0 text-faint" aria-hidden />
                      </button>
                    </li>
                  )
                })}
              </ul>
              <table className="hidden w-full table-fixed text-[13.5px] md:table">
                <thead className="border-b bg-muted/50 text-left text-[12px] text-muted-foreground">
                  <tr>
                    {canWrite && (
                      <th className="w-10 px-3 py-2.5 font-medium">
                        <Checkbox aria-label="Select all loaded leads" checked={allPicked}
                          onCheckedChange={(on) => { rows.forEach((lead) => togglePick(lead.id, on === true)) }} />
                      </th>
                    )}
                    <th className="px-3 py-2.5 font-medium">Email</th>
                    <th className="w-[14%] px-3 py-2.5 font-medium">Name</th>
                    <th className="w-[96px] px-3 py-2.5 font-medium">Status</th>
                    {!IS_RELEASE && (
                      <th className="w-[22%] px-3 py-2.5 font-medium">Cleo ICP &amp; Consent</th>
                    )}
                    <th className="w-[18%] px-3 py-2.5 font-medium">Source</th>
                    <th className="hidden w-[13%] px-3 py-2.5 font-medium lg:table-cell">Assistant</th>
                    <th className="w-[104px] px-3 py-2.5 font-medium">Added on</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((lead) => {
                    const assistant = lead.agentId || lead.source === "Website chat" ? assistantLabel({ agentId: lead.agentId }, directory.assistants) : undefined
                    const sourceText = sourceLabel(lead, directory)
                    const smart = !IS_RELEASE
                      ? deriveLeadSmartIntel({
                          email: lead.email,
                          name: lead.name,
                          source: sourceText,
                          note: lead.tags.join(" "),
                          createdAt: lead.createdAt,
                        })
                      : null
                    return (
                      <tr key={lead.id} onClick={() => open(lead)} className="cursor-pointer border-b last:border-b-0 hover:bg-accent/50">
                        {canWrite && (
                          <td className="px-3 py-2.5" onClick={(event) => event.stopPropagation()}>
                            <Checkbox aria-label={`Select ${lead.email}`} checked={allMatching || picked.has(lead.id)} onCheckedChange={(on) => togglePick(lead.id, on === true)} />
                          </td>
                        )}
                        <td className="truncate px-3 py-2.5 font-medium">
                          <a href={`#leads:${lead.id}`} onClick={(event) => event.stopPropagation()} className="hover:underline focus-visible:outline-2 focus-visible:outline-primary">{lead.email}</a>
                        </td>
                        <td className="truncate px-3 py-2.5 text-muted-foreground">{lead.name || "—"}</td>
                        <td className="px-3 py-2.5"><StageChip stage={lead.stage} /></td>
                        {smart && (
                          <td className="px-3 py-2.5">
                            <div className="flex flex-wrap items-center gap-1">
                              <LeadIcpBadge intel={smart} compact />
                              <LeadConsentBadge consentAt={smart.consentAt} />
                            </div>
                          </td>
                        )}
                        <td className="truncate px-3 py-2.5 text-muted-foreground" title={sourceText}>
                          <span className="inline-flex min-w-0 items-center gap-1.5">
                            {smart && <LeadSourceChannelIcon channel={smart.sourceChannel} size={16} />}
                            <span className="truncate">{sourceText}</span>
                          </span>
                        </td>
                        <td className={cn("hidden truncate px-3 py-2.5 lg:table-cell", assistant?.deleted ? "text-faint italic" : "text-muted-foreground")}>{assistant?.name ?? "—"}</td>
                        <td className="px-3 py-2.5 text-muted-foreground tabular-nums">{formatDate(lead.createdAt)}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
              <LoadMore list={data.control} noun="leads" className="border-t" />
            </>
          )}
        </div>
      </div>

      {dialog === "add" && workspaceId && (
        <AddLeadDialog open onOpenChange={(next) => { if (!next) setDialog(null) }} workspaceId={workspaceId}
          onAdded={() => { setSearch(""); onQuery(ALL_LEADS); clearPicks(); data.reload() }} />
      )}
      {dialog === "import" && workspaceId && (
        <ImportLeadsDialog open onOpenChange={(next) => { if (!next) setDialog(null) }} workspaceId={workspaceId} onImported={data.reload} />
      )}
    </div>
  )
}

/** The Leads filters as sections of the shared filter popover: Status (with counts), Source, Assistant and Tag. */
function sectionsFor(query: LeadQuery, change: (patch: Partial<LeadQuery>) => void, data: ReturnType<typeof useProjectLeads>, directory: ProjectDirectory): FilterSection[] {
  const stages = data.counts?.stages
  return [
    {
      id: "stage", type: "single", label: "Status", value: query.stage, onChange: (stage) => change({ stage: stage as LeadStage | "" }),
      options: [
        { value: "", label: "All", count: data.counts?.anyStage ?? "–" },
        ...LEAD_STAGES.map((stage) => ({ value: stage, label: LEAD_STAGE_LABEL[stage], count: stages?.[stage] ?? "–" })),
      ],
    },
    { id: "source", type: "select", label: "Source", allLabel: "All sources", value: query.source, onChange: (source) => change({ source }),
      options: LEAD_SOURCES.map((source) => ({ value: source, label: source })) },
    { id: "assistant", type: "select", label: "Assistant", allLabel: "All assistants", value: query.assistant, onChange: (assistant) => change({ assistant }),
      options: [...directory.assistants.map((a) => ({ value: a.id, label: a.name })), { value: NO_ASSISTANT, label: "No assistant" }] },
    { id: "tags", type: "multi", label: "Tag", value: query.tags, onChange: (tags) => change({ tags }), emptyLabel: "No lead has a tag yet.",
      options: data.tags.map((tag) => ({ value: tag.tag, label: tag.tag, count: tag.leads })) },
  ]
}
