"use client"

import { IS_MOCK } from "@/lib/data/client"
import { navigateWorkspaceClient } from "../loading-overlay"
import { startPostThread } from "@/lib/mock/demo-assistant"
import { getProjectCampaignsState } from "@/lib/project-os/project-campaigns-store"
import * as React from "react"
import { createPortal } from "react-dom"
import { CalendarIcon, SparklesIcon, XIcon } from "lucide-react"
import { cn } from "../../lib/utils"
import { DatePicker, TimePicker } from "../ui/date-time-picker"
import { RichSelect } from "../ui/rich-select"
import {
  ALL_SCHEDULE_PLATFORMS,
  PlatformIcon,
  PLATFORM_META,
} from "../schedule/platform-badge"
import {
  DEMO_BRAND_ASSETS,
  campaignIdFor,
  createManualPosts,
  publishContentItemNow,
  scheduleContentItem,
  updateContentItem,
  type ContentItem,
  type ContentOriginType,
  type ContentPlatform,
  type ContentScopeContext,
} from "../../lib/content-os"
import {
  AssetImg,
  BrandPostPreviewCard,
  polishCopy,
} from "./shared"

export type PostComposerModalProps = {
  open?: boolean
  orgSlug: string
  orgName?: string
  scope: ContentScopeContext
  projects: Array<{ id: string; name: string }>
  defaultProjectId?: string
  defaultProjectName?: string
  initialCampaignId?:string
  groupItem?: ContentItem
  editItem?: ContentItem | null
  prefillDate?: string | null
  prefillPlatform?: ContentPlatform | null
  prefillPlatforms?: ContentPlatform[]
  prefillTitle?: string
  prefillCopy?: string
  prefillMedia?: string | null
  originType?: ContentOriginType
  originLabel?: string
  originHref?: string | null
  onSaved?: (saved: ContentItem | ContentItem[], message: string) => void
  onClose?: () => void
}

const CAMPAIGN_PRESETS = [
  "Book 2 V5.1 Launch",
  "Academy Enrollment Sprint",
  "Studio Field Notes",
]

const FIELD_CLASS =
  "h-9 w-full rounded-lg border border-border-strong/75 bg-card px-3 text-[12.5px] text-foreground outline-none placeholder:text-muted-foreground focus:border-primary/60"

export function PostComposerModal(props:PostComposerModalProps) {
  if (props.open === false) return null
  if (IS_MOCK && !props.editItem && typeof document !== "undefined") return <StartPostChat {...props}/>
  return <ManualComposer {...props}/>
}

function StartPostChat(props: PostComposerModalProps) {
  const launched = React.useRef(false)
  React.useEffect(() => {
    if (launched.current) return
    launched.current = true
    const project = props.defaultProjectId || props.scope.activeProjectId || props.projects[0]?.id || "workoptional-book-2"
    const campaignId = props.initialCampaignId ?? props.groupItem?.campaignId
    const campaign = getProjectCampaignsState(props.orgSlug, project).campaigns.find(c => c.id === campaignId)
    const id = startPostThread(project, {
      campaignId, campaignName: campaign?.name ?? props.groupItem?.campaignName ?? undefined,
      media: props.prefillMedia, date: props.prefillDate,
      text: props.prefillCopy || props.prefillTitle,
      platform: props.prefillPlatform ?? props.prefillPlatforms?.[0],
    })
    props.onClose?.()
    navigateWorkspaceClient("/" + props.orgSlug + "?thread=" + id)
  }, [props])
  return null
}

function ManualComposer({
  open = true,
  orgSlug,
  orgName = "WorkOptional.ai",
  scope,
  projects,
  defaultProjectId,
  defaultProjectName,
  editItem = null,
  prefillDate,
  prefillPlatform,
  prefillPlatforms,
  prefillTitle,
  prefillCopy,
  prefillMedia,
  originType,
  originLabel,
  originHref,
  onSaved,
  onClose,
}: PostComposerModalProps) {
  const permittedProjects = (() => {
    const base = scope.canSeeAllProjects
      ? projects
      : projects.filter((project) => scope.allowedProjectIds.includes(project.id))
    const list = [...base]
    if (editItem?.projectId && !list.some((project) => project.id === editItem.projectId)) {
      list.push({ id: editItem.projectId, name: editItem.projectName })
    }
    if (
      defaultProjectId &&
      !list.some((project) => project.id === defaultProjectId) &&
      (scope.canSeeAllProjects || scope.allowedProjectIds.includes(defaultProjectId))
    ) {
      list.push({ id: defaultProjectId, name: defaultProjectName ?? defaultProjectId })
    }
    return list
  })()

  const initialProjectId = (() => {
    if (editItem) return editItem.projectId
    if (
      scope.activeProjectId &&
      (scope.canSeeAllProjects || scope.allowedProjectIds.includes(scope.activeProjectId))
    ) {
      return scope.activeProjectId
    }
    if (
      defaultProjectId &&
      (scope.canSeeAllProjects || scope.allowedProjectIds.includes(defaultProjectId))
    ) {
      return defaultProjectId
    }
    return permittedProjects[0]?.id ?? null
  })()

  const [selectedPlatforms, setSelectedPlatforms] = React.useState<ContentPlatform[]>(() => {
    if (editItem) return [editItem.platform]
    if (prefillPlatforms && prefillPlatforms.length > 0) return [...new Set(prefillPlatforms)]
    if (prefillPlatform) return [prefillPlatform]
    return ["linkedin"]
  })
  const [previewPlatformState, setPreviewPlatformState] = React.useState<ContentPlatform>(
    () => selectedPlatforms[0] ?? "linkedin",
  )
  const [projectId, setProjectId] = React.useState<string | null>(initialProjectId)
  const [campaign, setCampaign] = React.useState<string>(() => editItem?.campaignName ?? "")
  const [title, setTitle] = React.useState<string>(
    () => editItem?.title ?? prefillTitle ?? "",
  )
  const [copy, setCopy] = React.useState<string>(
    () => editItem?.copy ?? prefillCopy ?? "",
  )
  const [mediaUrl, setMediaUrl] = React.useState<string | null>(
    () => editItem?.mediaUrl ?? prefillMedia ?? null,
  )
  const [scheduleDate, setScheduleDate] = React.useState<string>(
    () => prefillDate ?? editItem?.scheduledDate ?? "",
  )
  const [scheduleTime, setScheduleTime] = React.useState<string>(
    () => editItem?.scheduledTime ?? "09:30",
  )

  const previewPlatform = selectedPlatforms.includes(previewPlatformState)
    ? previewPlatformState
    : (selectedPlatforms[0] ?? "linkedin")

  const campaignOptions = (() => {
    const set = new Set(CAMPAIGN_PRESETS)
    if (editItem?.campaignName) set.add(editItem.campaignName)
    return Array.from(set)
  })()

  const canSubmit =
    title.trim().length > 0 && copy.trim().length > 0 && selectedPlatforms.length > 0

  if (!open) return null

  const togglePlatform = (platform: ContentPlatform) => {
    if (editItem) {
      setSelectedPlatforms([platform])
      setPreviewPlatformState(platform)
      return
    }
    setSelectedPlatforms((prev) =>
      prev.includes(platform) ? prev.filter((entry) => entry !== platform) : [...prev, platform],
    )
  }

  const resolveProject = () => {
    if (projectId === null) return { projectId: null, projectName: "Company" }
    const option = permittedProjects.find((project) => project.id === projectId)
    return {
      projectId,
      projectName: option?.name ?? defaultProjectName ?? projectId,
    }
  }

  const handlePrimaryAction = (mode: "draft" | "approval" | "schedule" | "publish") => {
    if (!canSubmit) return
    const resolved = resolveProject()
    const campaignName = campaign.trim() ? campaign.trim() : null
    const date = scheduleDate || "2026-12-22"
    const time = scheduleTime || "09:30"

    if (editItem) {
      const nextPlatform = selectedPlatforms[0] ?? editItem.platform
      const basePatch = {
        projectId: resolved.projectId,
        projectName: resolved.projectName,
        campaignId: campaignIdFor(campaignName),
        campaignName,
        platform: nextPlatform,
        format: editItem.format,
        title: title.trim(),
        copy: copy.trim(),
        mediaUrl,
      }
      let finalItem: ContentItem | null = null
      let message = "Post saved."

      if (mode === "draft") {
        finalItem = updateContentItem(orgSlug, editItem.id, {
          ...basePatch,
          approvalStatus: "draft",
          releaseStatus: "unscheduled",
          scheduledDate: null,
          scheduledTime: null,
          liveUrl: null,
          metrics: null,
        })
        message = "Draft saved."
      } else if (mode === "approval") {
        finalItem = updateContentItem(orgSlug, editItem.id, {
          ...basePatch,
          approvalStatus: "waiting_go",
          releaseStatus: "unscheduled",
          scheduledDate: null,
          scheduledTime: null,
          reviewerNote: null,
        })
        message = "Sent for GO."
      } else if (mode === "schedule") {
        updateContentItem(orgSlug, editItem.id, basePatch)
        finalItem = scheduleContentItem(orgSlug, editItem.id, date, time)
        message = "Post scheduled."
      } else {
        updateContentItem(orgSlug, editItem.id, basePatch)
        finalItem = publishContentItemNow(orgSlug, editItem.id)
        message = "Post published."
      }

      if (finalItem) onSaved?.(finalItem, message)
      onClose?.()
      return
    }

    const created = createManualPosts(orgSlug, {
      platforms: selectedPlatforms,
      projectId: resolved.projectId,
      projectName: resolved.projectName,
      campaignName,
      title: title.trim(),
      copy: copy.trim(),
      mediaUrl,
      scheduledDate: mode === "schedule" || mode === "publish" ? date : null,
      scheduledTime: mode === "schedule" || mode === "publish" ? time : null,
      mode,
      originType: originType ?? "manual",
      originLabel: originLabel ?? "Manual Composer",
      originHref: originHref ?? null,
      author: "Sonny",
    })
    const message =
      mode === "draft"
        ? created.length > 1
          ? `Saved ${created.length} drafts.`
          : "Draft saved."
        : mode === "approval"
          ? created.length > 1
            ? `Sent ${created.length} posts for GO.`
            : "Sent for GO."
          : mode === "schedule"
            ? created.length > 1
              ? `Scheduled ${created.length} posts.`
              : "Post scheduled."
            : created.length > 1
              ? `Published ${created.length} posts.`
              : "Post published."
    const saved = created.length === 1 ? created[0]! : created
    onSaved?.(saved, message)
    onClose?.()
  }

  const modal = (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-5"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose?.()
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={editItem ? "Edit post" : "New post"}
        data-testid="post-composer-modal"
        className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-border-strong/75 bg-card shadow-2xl"
      >
        <div className="flex h-12 shrink-0 items-center justify-between border-b border-border/80 px-4">
          <div className="flex items-center gap-2">
            <CalendarIcon className="size-4 text-primary" strokeWidth={1.8} aria-hidden="true" />
            <h2 className="text-[14px] font-semibold text-foreground">
              {editItem ? "Edit Post" : "New Post"}
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close composer"
            data-testid="composer-close-btn"
            onClick={() => onClose?.()}
            className="grid size-7 cursor-pointer place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <XIcon className="size-4" strokeWidth={1.8} aria-hidden="true" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="grid grid-cols-1 gap-5 p-4 lg:grid-cols-[1.15fr_0.85fr]">
            {/* Left column: composer fields */}
            <div className="space-y-4">
              <div>
                <div className="mb-1.5 text-[11.5px] font-semibold text-foreground">Channels</div>
                <div className="flex flex-wrap gap-1.5" data-testid="composer-channels">
                  {ALL_SCHEDULE_PLATFORMS.map((platform) => {
                    const active = selectedPlatforms.includes(platform)
                    return (
                      <button
                        key={platform}
                        type="button"
                        data-testid={`composer-channel-${platform}`}
                        aria-pressed={active}
                        onClick={() => togglePlatform(platform)}
                        className={cn(
                          "inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-[12px] font-medium transition-colors",
                          active
                            ? "border-foreground bg-foreground text-background"
                            : "border-border-strong/70 bg-card text-foreground/85 hover:bg-muted",
                        )}
                      >
                        <PlatformIcon platform={platform} size={13} inverted={active} />
                        <span>{PLATFORM_META[platform].shortLabel}</span>
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="block">
                  <span className="mb-1 block text-[11.5px] font-semibold text-foreground">Project</span>
                  <RichSelect
                    ariaLabel="Project"
                    testId="composer-project-select"
                    size="sm"
                    value={projectId ?? "__company__"}
                    onChange={(value) => {
                      setProjectId(value === "__company__" ? null : value)
                    }}
                    options={[
                      ...(scope.canSeeAllProjects
                        ? [{ value: "__company__", label: "Company", description: "Shared org scope" }]
                        : []),
                      ...permittedProjects.map((project) => ({
                        value: project.id,
                        label: project.name,
                        description: "Project scope",
                      })),
                    ]}
                  />
                </div>
                <div className="block">
                  <span className="mb-1 block text-[11.5px] font-semibold text-foreground">Campaign</span>
                  <RichSelect
                    ariaLabel="Campaign"
                    testId="composer-campaign-select"
                    size="sm"
                    align="right"
                    value={campaign}
                    onChange={(value) => setCampaign(value)}
                    options={[
                      { value: "", label: "No campaign", description: "Standalone post" },
                      ...campaignOptions.map((name) => ({
                        value: name,
                        label: name,
                      })),
                    ]}
                  />
                </div>
              </div>

              <label className="block">
                <span className="mb-1 block text-[11.5px] font-semibold text-foreground">Title</span>
                <input
                  type="text"
                  data-testid="composer-title-input"
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  placeholder="Write a clear title"
                  className={FIELD_CLASS}
                />
              </label>

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <span className="text-[11.5px] font-semibold text-foreground">Copy</span>
                  <button
                    type="button"
                    data-testid="composer-ai-assist-btn"
                    onClick={() => setCopy(polishCopy(copy, title))}
                    className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border border-border-strong/70 bg-background px-2 text-[11px] font-medium text-foreground hover:bg-muted"
                  >
                    <SparklesIcon className="size-3" strokeWidth={1.8} aria-hidden="true" />
                    AI Assist
                  </button>
                </div>
                <textarea
                  data-testid="composer-copy-input"
                  value={copy}
                  onChange={(event) => setCopy(event.target.value)}
                  rows={5}
                  placeholder="Write the post copy"
                  className="w-full rounded-lg border border-border-strong/75 bg-card px-3 py-2 text-[12.5px] leading-relaxed text-foreground outline-none placeholder:text-muted-foreground focus:border-primary/60"
                />
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="text-[11.5px] font-semibold text-foreground">Media</span>
                  {mediaUrl ? (
                    <button
                      type="button"
                      data-testid="composer-clear-media"
                      onClick={() => setMediaUrl(null)}
                      className="cursor-pointer text-[11px] font-medium text-muted-foreground hover:text-foreground"
                    >
                      Clear
                    </button>
                  ) : null}
                </div>
                <div
                  data-testid="composer-media-grid"
                  className="grid max-h-52 grid-cols-4 gap-1.5 overflow-y-auto rounded-lg border border-border/70 bg-muted/20 p-1.5"
                >
                  {DEMO_BRAND_ASSETS.map((asset) => {
                    const selected = mediaUrl === asset.url
                    return (
                      <button
                        key={asset.id}
                        type="button"
                        data-testid={`composer-media-${asset.id}`}
                        title={asset.name}
                        aria-pressed={selected}
                        onClick={() => setMediaUrl(selected ? null : asset.url)}
                        className={cn(
                          "relative aspect-[4/3] cursor-pointer overflow-hidden rounded-md border-2 bg-muted transition-all",
                          selected ? "border-primary" : "border-transparent hover:border-border-strong",
                        )}
                      >
                        <AssetImg src={asset.url} alt={asset.name} className="size-full object-cover" />
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="block">
                  <span className="mb-1 block text-[11.5px] font-semibold text-foreground">
                    Schedule date
                  </span>
                  <DatePicker
                    value={scheduleDate}
                    onChange={setScheduleDate}
                    placeholder="Select date"
                    ariaLabel="Schedule date"
                    allowClear
                    testId="composer-date-input"
                    size="md"
                    className="w-full"
                  />
                </div>
                <div className="block">
                  <span className="mb-1 block text-[11.5px] font-semibold text-foreground">Time</span>
                  <TimePicker
                    value={scheduleTime}
                    onChange={setScheduleTime}
                    placeholder="Select time"
                    ariaLabel="Schedule time"
                    testId="composer-time-input"
                    size="md"
                    className="w-full"
                  />
                </div>
              </div>
            </div>

            {/* Right column: preview */}
            <div className="flex min-w-0 flex-col gap-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[11.5px] font-semibold text-foreground">Preview</span>
                {selectedPlatforms.length > 1 ? (
                  <div className="flex items-center gap-1" role="tablist" aria-label="Preview channel">
                    {selectedPlatforms.map((platform) => {
                      const active = previewPlatform === platform
                      return (
                        <button
                          key={platform}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          data-testid={`composer-preview-tab-${platform}`}
                          onClick={() => setPreviewPlatformState(platform)}
                          className={cn(
                            "inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border px-2 text-[11px] font-medium transition-colors",
                            active
                              ? "border-foreground/50 bg-foreground/[0.06] text-foreground"
                              : "border-transparent text-muted-foreground hover:bg-muted",
                          )}
                        >
                          <PlatformIcon platform={platform} size={12} />
                          <span>{PLATFORM_META[platform].shortLabel}</span>
                        </button>
                      )
                    })}
                  </div>
                ) : null}
              </div>
              <BrandPostPreviewCard
                platform={previewPlatform}
                orgName={orgName}
                title={title}
                copy={copy}
                mediaUrl={mediaUrl}
                testId="composer-preview"
              />
            </div>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-border/80 px-4 py-3">
          <button
            type="button"
            data-testid="composer-cancel-btn"
            onClick={() => onClose?.()}
            className="inline-flex h-8 cursor-pointer items-center rounded-lg px-3 text-[12.5px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            Cancel
          </button>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="composer-save-draft-btn"
              disabled={!canSubmit}
              onClick={() => handlePrimaryAction("draft")}
              className="inline-flex h-8 cursor-pointer items-center rounded-lg border border-border-strong/80 bg-card px-3 text-[12.5px] font-medium text-foreground hover:bg-muted disabled:cursor-not-allowed disabled:opacity-45"
            >
              Save Draft
            </button>
            <button
              type="button"
              data-testid="composer-request-go-btn"
              disabled={!canSubmit}
              onClick={() => handlePrimaryAction("approval")}
              className="inline-flex h-8 cursor-pointer items-center rounded-lg border border-border-strong/80 bg-card px-3 text-[12.5px] font-medium text-foreground hover:bg-muted disabled:cursor-not-allowed disabled:opacity-45"
            >
              Request GO
            </button>
            <button
              type="button"
              data-testid="composer-schedule-btn"
              disabled={!canSubmit}
              onClick={() => handlePrimaryAction("schedule")}
              className="inline-flex h-8 cursor-pointer items-center rounded-lg border border-foreground/25 bg-background px-3 text-[12.5px] font-semibold text-foreground hover:bg-muted disabled:cursor-not-allowed disabled:opacity-45"
            >
              Schedule
            </button>
            <button
              type="button"
              data-testid="composer-publish-btn"
              disabled={!canSubmit}
              onClick={() => handlePrimaryAction("publish")}
              className="inline-flex h-8 cursor-pointer items-center rounded-lg bg-primary px-3.5 text-[12.5px] font-semibold text-primary-foreground hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-45"
            >
              Publish
            </button>
          </div>
        </div>
      </div>
    </div>
  )

  return typeof document !== "undefined" ? createPortal(modal, document.body) : modal
}
