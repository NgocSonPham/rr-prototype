"use client"

import * as React from "react"
import {
  AlertTriangleIcon,
  BellIcon,
  CalendarClockIcon,
  FolderLockIcon,
  HistoryIcon,
  PlayIcon,
  RotateCcwIcon,
  UsersIcon,
  ZapIcon,
} from "lucide-react"
import type {
  WorkflowDefinition,
  WorkflowFollower,
  WorkflowNotifyOn,
  WorkflowOutputAssetScope,
  WorkflowTriggerBinding,
} from "../../lib/workflows/index"
import { cn } from "../../lib/utils"
import { ConnectorBrandIcon } from "../connectors/connector-brand-icon"
import {
  connectorDisplayName,
  formatShortTimestamp,
  normalizeConnectorIconKey,
  TEAM_FOLLOWER_DIRECTORY,
} from "./workflows-helpers"

export function WorkflowTriggersFollowers({
  workflow,
  canEdit,
  onUpdateTrigger,
  onUpdateFollowers,
  onUpdateOutputScope,
  onRollbackVersion,
}: {
  workflow: WorkflowDefinition
  canEdit: boolean
  onUpdateTrigger: (triggerId: string, patch: Partial<WorkflowTriggerBinding>) => void
  onUpdateFollowers: (followers: WorkflowFollower[], notifyOn?: Partial<WorkflowNotifyOn>) => void
  onUpdateOutputScope: (scope: WorkflowOutputAssetScope) => void
  onRollbackVersion: (version: number) => void
}) {
  const followerIds = React.useMemo(
    () => new Set(workflow.followers.map((f) => f.id)),
    [workflow.followers],
  )

  const toggleFollower = (candidate: (typeof TEAM_FOLLOWER_DIRECTORY)[number]) => {
    if (!canEdit) return
    const next = followerIds.has(candidate.id)
      ? workflow.followers.filter((f) => f.id !== candidate.id)
      : [...workflow.followers, { id: candidate.id, name: candidate.name, role: candidate.role }]
    onUpdateFollowers(next)
  }

  return (
    <div
      data-testid="workflow-triggers-followers"
      className="flex-1 overflow-y-auto overscroll-contain p-5"
    >
      <div className="mx-auto max-w-4xl space-y-5">
        {/* Trigger Bindings Card */}
        <section className="overflow-hidden rounded-xl border border-border-strong/75 bg-card shadow-xs">
          <div className="border-b border-border/80 px-5 py-3.5">
            <div className="flex items-center gap-2">
              <ZapIcon className="size-4 text-foreground/65" strokeWidth={1.75} aria-hidden="true" />
              <h2 className="text-[14px] font-semibold text-foreground">
                Trigger Bindings ({workflow.triggers.length})
              </h2>
            </div>
            <p className="mt-0.5 text-[12px] text-muted-foreground">
              Decoupled triggers pinned to a specific published workflow version with idempotent deduplication keys.
            </p>
          </div>

          <ul className="divide-y divide-border/75">
            {workflow.triggers.map((trigger) => {
              const versionOutOfSync = trigger.pinnedVersion !== workflow.currentVersion
              return (
                <li
                  key={trigger.id}
                  data-testid={`trigger-binding-${trigger.id}`}
                  className="space-y-2.5 px-5 py-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex min-w-0 items-start gap-3">
                      {trigger.kind === "connector_event" && trigger.connectorId ? (
                        <ConnectorBrandIcon
                          provider={normalizeConnectorIconKey(trigger.connectorId)}
                          size={34}
                        />
                      ) : (
                        <span className="grid size-8.5 shrink-0 place-items-center rounded-lg border border-border-strong/75 bg-muted/40 text-foreground/75">
                          {trigger.kind === "schedule" ? (
                            <CalendarClockIcon className="size-4" aria-hidden="true" />
                          ) : (
                            <PlayIcon className="size-4" aria-hidden="true" />
                          )}
                        </span>
                      )}

                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[13.5px] font-semibold text-foreground">{trigger.label}</span>
                          <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10.5px] font-medium text-muted-foreground">
                            v{trigger.pinnedVersion} pinned
                          </span>
                          {versionOutOfSync && (
                            <span className="inline-flex items-center gap-1 rounded bg-amber-500/10 px-1.5 py-0.5 text-[10.5px] font-medium text-amber-700 dark:text-amber-400">
                              <AlertTriangleIcon className="size-3" aria-hidden="true" />
                              Behind current v{workflow.currentVersion}
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-[12px] text-muted-foreground">
                          {trigger.kind === "schedule" && trigger.cronExpr
                            ? `Cron ${trigger.cronExpr} (${trigger.timezone ?? "UTC"})`
                            : trigger.kind === "connector_event"
                              ? `${connectorDisplayName(trigger.connectorId ?? "connector")} · ${trigger.eventType ?? "event"}`
                              : "Manual invocation"}
                          {" · "}
                          Dedupe key: <span className="font-mono text-[11px]">{trigger.dedupeKeyTemplate}</span>
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {canEdit && versionOutOfSync && (
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateTrigger(trigger.id, { pinnedVersion: workflow.currentVersion })
                          }
                          className="h-7.5 cursor-pointer rounded-md border border-border-strong/80 bg-card px-2.5 text-[11.5px] font-medium text-foreground hover:bg-muted"
                        >
                          Sync to v{workflow.currentVersion}
                        </button>
                      )}
                      <button
                        type="button"
                        role="switch"
                        aria-checked={trigger.enabled}
                        aria-label={`Toggle ${trigger.label}`}
                        disabled={!canEdit}
                        onClick={() => onUpdateTrigger(trigger.id, { enabled: !trigger.enabled })}
                        className={cn(
                          "relative inline-flex h-5.5 w-9.5 shrink-0 cursor-pointer items-center rounded-full border transition-colors",
                          trigger.enabled
                            ? "border-foreground bg-foreground"
                            : "border-border-strong bg-border-strong/75",
                          !canEdit && "cursor-not-allowed opacity-50",
                        )}
                      >
                        <span
                          className={cn(
                            "block size-4 rounded-full bg-background shadow-2xs transition-transform",
                            trigger.enabled ? "translate-x-4.5" : "translate-x-0.5",
                          )}
                        />
                      </button>
                    </div>
                  </div>

                  {Object.keys(trigger.samplePayload).length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 pl-[46px] text-[11px]">
                      <span className="text-muted-foreground">Pinned sample:</span>
                      {Object.entries(trigger.samplePayload).map(([k, v]) => (
                        <span
                          key={k}
                          className="rounded border border-border/80 bg-muted/30 px-1.5 py-0.5 font-mono text-foreground/85"
                        >
                          {k}={v}
                        </span>
                      ))}
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        </section>

        {/* Owner & Followers + Notification Rules */}
        <section className="rounded-xl border border-border-strong/75 bg-card p-5 shadow-xs">
          <div className="flex items-center gap-2">
            <UsersIcon className="size-4 text-foreground/65" strokeWidth={1.75} aria-hidden="true" />
            <h2 className="text-[14px] font-semibold text-foreground">Owner &amp; Followers</h2>
          </div>
          <p className="mt-0.5 text-[12px] text-muted-foreground">
            Owner: <strong className="font-semibold text-foreground">{workflow.ownerName}</strong>. Delivered via Notification Bell and each follower&apos;s My Account -&gt; Notifications rules.
          </p>

          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
            {/* Followers checklist */}
            <div className="space-y-2">
              <div className="text-[12px] font-semibold text-foreground">Subscribed followers</div>
              <ul className="divide-y divide-border/75 rounded-lg border border-border-strong/70">
                {TEAM_FOLLOWER_DIRECTORY.map((person) => {
                  const checked = followerIds.has(person.id)
                  return (
                    <li key={person.id} className="flex items-center justify-between gap-2 px-3 py-2.5">
                      <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5">
                        <input
                          type="checkbox"
                          data-testid={`follower-checkbox-${person.id}`}
                          checked={checked}
                          disabled={!canEdit}
                          onChange={() => toggleFollower(person)}
                          className="size-4 accent-foreground"
                        />
                        <span className="truncate text-[12.5px] font-medium text-foreground">
                          {person.name}
                        </span>
                      </label>
                      <span className="rounded bg-muted px-1.5 py-0.5 text-[10.5px] text-muted-foreground">
                        {person.role === "org_admin" ? "Org Admin" : "Member"}
                      </span>
                    </li>
                  )
                })}
              </ul>
            </div>

            {/* Notification triggers */}
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-[12px] font-semibold text-foreground">
                <BellIcon className="size-3.5 text-muted-foreground" aria-hidden="true" />
                Notification events
              </div>
              <div className="space-y-2 rounded-lg border border-border-strong/70 p-3">
                {(
                  [
                    {
                      key: "completed",
                      label: "Send Run Summary on completion",
                      desc: "Executive KPI summary + deliverable link.",
                    },
                    {
                      key: "waitingGo",
                      label: "Alert immediately on Waiting Human GO",
                      desc: "Direct link to approve or reject in Approvals & Tasks.",
                    },
                    {
                      key: "failed",
                      label: "Alert on failure / expired connector",
                      desc: "Immediate reconnect alert when a required token expires.",
                    },
                  ] as const
                ).map((item) => (
                  <label
                    key={item.key}
                    className="flex cursor-pointer items-start justify-between gap-3 py-1"
                  >
                    <div className="min-w-0">
                      <div className="text-[12.5px] font-medium text-foreground">{item.label}</div>
                      <div className="text-[11px] text-muted-foreground">{item.desc}</div>
                    </div>
                    <input
                      type="checkbox"
                      data-testid={`notify-switch-${item.key}`}
                      checked={workflow.notifyOn[item.key]}
                      disabled={!canEdit}
                      onChange={(e) =>
                        onUpdateFollowers(workflow.followers, { [item.key]: e.target.checked })
                      }
                      className="mt-0.5 size-4 accent-foreground"
                    />
                  </label>
                ))}
              </div>
            </div>
          </div>

          {/* Output Asset Scope */}
          <div className="mt-5 border-t border-border/75 pt-4">
            <div className="flex items-center gap-2">
              <FolderLockIcon className="size-4 text-foreground/65" strokeWidth={1.75} aria-hidden="true" />
              <h3 className="text-[13px] font-semibold text-foreground">Output Asset Scope</h3>
            </div>
            <p className="mt-0.5 text-[12px] text-muted-foreground">
              Strict scope isolation: project-scoped outputs never fall back silently to Company Assets.
            </p>
            <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {(
                [
                  {
                    value: "company",
                    label: "Company Assets (Shared)",
                    desc: "Saved to shared company library with workflow deliverable lineage.",
                  },
                  {
                    value: "project",
                    label: "Project Assets (Isolated)",
                    desc: "Requires explicit project ID; isolated to assigned project members.",
                  },
                ] as const
              ).map((opt) => {
                const active = workflow.outputAssetScope === opt.value
                return (
                  <button
                    key={opt.value}
                    type="button"
                    data-testid={`output-scope-${opt.value}`}
                    disabled={!canEdit}
                    onClick={() => onUpdateOutputScope(opt.value)}
                    className={cn(
                      "cursor-pointer rounded-xl border p-3 text-left transition-colors",
                      active
                        ? "border-foreground bg-muted/45"
                        : "border-border-strong/75 bg-card hover:bg-muted/25",
                      !canEdit && "cursor-not-allowed opacity-60",
                    )}
                  >
                    <div className="text-[12.5px] font-semibold text-foreground">{opt.label}</div>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">{opt.desc}</p>
                  </button>
                )
              })}
            </div>
          </div>
        </section>

        {/* Version History & Rollback */}
        <section className="overflow-hidden rounded-xl border border-border-strong/75 bg-card shadow-xs">
          <div className="border-b border-border/80 px-5 py-3.5">
            <div className="flex items-center gap-2">
              <HistoryIcon className="size-4 text-foreground/65" strokeWidth={1.75} aria-hidden="true" />
              <h2 className="text-[14px] font-semibold text-foreground">
                Version History ({workflow.versions.length})
              </h2>
            </div>
          </div>
          <ul className="divide-y divide-border/75">
            {[...workflow.versions].reverse().map((snap) => {
              const isCurrent = snap.version === workflow.currentVersion
              return (
                <li
                  key={snap.version}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-3"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[12.5px] font-semibold text-foreground">
                        v{snap.version}
                      </span>
                      {isCurrent && (
                        <span className="rounded bg-emerald-500/10 px-1.5 py-0.5 text-[10.5px] font-semibold text-emerald-700 dark:text-emerald-400">
                          Current
                        </span>
                      )}
                      <span className="text-[12.5px] text-foreground/85">{snap.summary}</span>
                    </div>
                    <p className="mt-0.5 text-[11.5px] text-muted-foreground">
                      Published {formatShortTimestamp(snap.publishedAt)} · {snap.steps.length} steps
                    </p>
                  </div>

                  {canEdit && !isCurrent && (
                    <button
                      type="button"
                      onClick={() => onRollbackVersion(snap.version)}
                      className="inline-flex h-7.5 cursor-pointer items-center gap-1 rounded-md border border-border-strong/80 bg-card px-2.5 text-[11.5px] font-medium text-foreground hover:bg-muted"
                    >
                      <RotateCcwIcon className="size-3" aria-hidden="true" />
                      Rollback
                    </button>
                  )}
                </li>
              )
            })}
          </ul>
        </section>
      </div>
    </div>
  )
}
