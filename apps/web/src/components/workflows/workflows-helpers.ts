"use client"

import type { Company } from "../../lib/entry-path"
import type { AgentId } from "../../lib/mock"
import type { ConnectorStoreSnapshot } from "../../lib/connectors"
import { getOrgSignalBus } from "../../lib/realtime-bus"
import type {
  WorkflowCategory,
  WorkflowDefinition,
  WorkflowDryRunResult,
  WorkflowDryRunStepStatus,
  WorkflowStatus,
  WorkflowStep,
  WorkflowStepKind,
} from "../../lib/workflows/index"
import { FIXED_AGENT_TEAM } from "../shell/agent-team"

export const WORKFLOWS_PAGE_SIZE = 10
export const RUNS_HISTORY_PAGE_SIZE = 8

export const WORKFLOW_CATEGORY_META: Record<
  WorkflowCategory,
  { label: string; shortLabel: string }
> = {
  strategy_audit: { label: "Strategy & Audit", shortLabel: "Strategy & Audit" },
  content_video: { label: "Content & Video", shortLabel: "Content & Video" },
  channel_ops: { label: "Channel Ops", shortLabel: "Channel Ops" },
  lead_sales: { label: "Lead & Sales", shortLabel: "Lead & Sales" },
}

export const TEAM_FOLLOWER_DIRECTORY = [
  { id: "usr-sonny", name: "Sonny", role: "org_admin" as const },
  { id: "usr-linh", name: "Linh Pham", role: "member" as const },
  { id: "usr-san", name: "San Eng", role: "org_admin" as const },
  { id: "usr-alex", name: "Alex Chen", role: "member" as const },
] as const

export const CONNECTOR_OPTIONS = [
  { id: "facebook-page", label: "Facebook Page", iconKey: "facebook_page" },
  { id: "linkedin", label: "LinkedIn", iconKey: "linkedin" },
  { id: "gmail", label: "Gmail", iconKey: "gmail" },
  { id: "slack", label: "Slack", iconKey: "slack" },
  { id: "instagram", label: "Instagram", iconKey: "instagram" },
  { id: "telegram", label: "Telegram", iconKey: "telegram" },
  { id: "coco-website", label: "Website Chat (Coco)", iconKey: "coco-website" },
] as const

export function normalizeWorkflowAgentIdToArtId(agentId: string): AgentId {
  const clean = agentId.trim().toLowerCase()
  if (clean === "cleo") return "closer"
  if (clean === "milo" || clean === "ikigai") return "chief"
  if (clean === "vero") return "bea"
  const found = FIXED_AGENT_TEAM.find((a) => a.id === clean)
  return found ? found.id : "chief"
}

export function resolveWorkflowAgentMeta(agentId: string): {
  id: string
  artId: AgentId
  name: string
  role: string
} {
  const clean = agentId.trim().toLowerCase()
  if (clean === "milo" || clean === "ikigai") {
    return { id: agentId, artId: "chief", name: "Ikigai", role: "Visual Art Director" }
  }
  if (clean === "vero") {
    return { id: agentId, artId: "bea", name: "Vero", role: "Brand QA Guardian" }
  }
  const artId = normalizeWorkflowAgentIdToArtId(agentId)
  const found = FIXED_AGENT_TEAM.find((a) => a.id === artId)
  if (found) {
    return { id: agentId, artId: found.id, name: found.name, role: found.role }
  }
  return { id: agentId, artId: "chief", name: agentId, role: "Specialist" }
}

export function normalizeConnectorIconKey(connectorId: string): string {
  const clean = connectorId.trim().toLowerCase()
  if (clean === "facebook-page" || clean === "facebook_page" || clean === "conn-fb-page") {
    return "facebook_page"
  }
  if (clean === "conn-linkedin-company") return "linkedin"
  if (clean === "conn-website") return "coco-website"
  if (clean === "google-calendar" || clean === "google_calendar") return "google_calendar"
  if (clean === "google-drive" || clean === "google_drive") return "google_drive"
  if (clean === "zalo-oa" || clean === "zalo_oa") return "zalo_oa"
  return clean
}

export function connectorDisplayName(connectorId: string): string {
  const normalized = normalizeConnectorIconKey(connectorId)
  const match = CONNECTOR_OPTIONS.find(
    (c) => c.id === connectorId || c.iconKey === normalized,
  )
  if (match) return match.label
  return connectorId
    .replace(/^conn[-_]/i, "")
    .replace(/[-_]+/g, " ")
    .replace(/\b\w/g, (ch) => ch.toUpperCase())
}

export function computeExpiredWorkflowConnectorIds(snapshot: ConnectorStoreSnapshot): string[] {
  const ids = new Set<string>()
  for (const conn of snapshot.company) {
    if (conn.status === "token_expired" || conn.status === "error") {
      ids.add(conn.providerId)
      ids.add(conn.providerId.replace(/_/g, "-"))
      ids.add(conn.providerId.replace(/-/g, "_"))
    }
  }
  return [...ids]
}

export function getEffectiveWorkflowSteps(workflow: WorkflowDefinition): WorkflowStep[] {
  return workflow.hasDraft && workflow.draftSteps ? workflow.draftSteps : workflow.publishedSteps
}

export function getEffectiveWorkflowDescription(workflow: WorkflowDefinition): string {
  return workflow.hasDraft && workflow.draftDescription !== undefined
    ? workflow.draftDescription
    : workflow.description
}

export function getParticipatingAgents(workflow: WorkflowDefinition): Array<{
  id: string
  artId: AgentId
  name: string
  role: string
}> {
  const steps = getEffectiveWorkflowSteps(workflow)
  const seen = new Set<string>()
  const list: Array<{ id: string; artId: AgentId; name: string; role: string }> = []
  for (const step of steps) {
    const rawId =
      step.kind === "agent"
        ? step.agentId
        : step.kind === "quality_gate"
          ? step.reviewerAgentId
          : null
    if (!rawId) continue
    const meta = resolveWorkflowAgentMeta(rawId)
    if (seen.has(meta.artId)) continue
    seen.add(meta.artId)
    list.push(meta)
  }
  return list
}

export function workflowStatusMeta(status: WorkflowStatus): {
  label: string
  dot: string
  badge: string
} {
  if (status === "active") {
    return {
      label: "Active",
      dot: "bg-emerald-500",
      badge: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
    }
  }
  if (status === "paused") {
    return {
      label: "Paused",
      dot: "bg-amber-500",
      badge: "bg-amber-500/10 text-amber-700 dark:text-amber-400",
    }
  }
  return {
    label: "Draft",
    dot: "bg-muted-foreground",
    badge: "bg-muted text-muted-foreground",
  }
}

export function dryRunOverallMeta(status: WorkflowDryRunResult["overallStatus"]): {
  label: string
  dot: string
  badge: string
} {
  if (status === "completed") {
    return {
      label: "Completed",
      dot: "bg-emerald-500",
      badge: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
    }
  }
  if (status === "waiting_go") {
    return {
      label: "Waiting GO",
      dot: "bg-amber-500",
      badge: "bg-amber-500/10 text-amber-700 dark:text-amber-400",
    }
  }
  return {
    label: "Blocked",
    dot: "bg-destructive",
    badge: "bg-danger-soft text-destructive",
  }
}

export function dryRunStepStatusMeta(status: WorkflowDryRunStepStatus): {
  label: string
  badge: string
} {
  switch (status) {
    case "passed":
      return {
        label: "Passed",
        badge: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
      }
    case "rework_passed":
      return {
        label: "Rework -> Passed",
        badge: "bg-amber-500/15 text-amber-800 dark:text-amber-300",
      }
    case "waiting_go":
      return {
        label: "Waiting GO",
        badge: "bg-amber-500/10 text-amber-700 dark:text-amber-400",
      }
    case "blocked":
      return {
        label: "Blocked",
        badge: "bg-danger-soft text-destructive",
      }
    case "simulated_skipped":
      return {
        label: "Skipped (Dry-run)",
        badge: "bg-muted text-muted-foreground",
      }
  }
}

export function formatDurationMs(ms: number): string {
  if (ms < 1000) return `${ms}ms`
  return `${(ms / 1000).toFixed(1)}s`
}

export function formatShortTimestamp(iso?: string): string {
  if (!iso) return "Never run"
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

export function createDefaultStep(
  kind: WorkflowStepKind,
  existingSteps: readonly WorkflowStep[],
): WorkflowStep {
  const id = `step-${kind}-${Date.now().toString(36)}-${existingSteps.length + 1}`
  const lastAgent = [...existingSteps].reverse().find((s) => s.kind === "agent")

  switch (kind) {
    case "agent":
      return {
        id,
        kind: "agent",
        name: "Specialist Execution Step",
        agentId: "inky",
        agentVersion: 1,
        promptTemplate:
          "Use {{brand.kit}} and {{prev.output}} to produce the next structured deliverable for {{trigger.payload}}.",
        readOnlyPublicBrain: false,
      }
    case "quality_gate":
      return {
        id,
        kind: "quality_gate",
        name: "Ollie Brand & Fact Quality Gate",
        reviewerAgentId: "ollie",
        reviewerVersion: 1,
        checks: [
          "Matches WorkOptional calm editorial voice",
          "Zero unverified claims or hype guarantees",
          "Consistent with Company Brand Kit",
        ],
        reworkTargetStepId: lastAgent?.id,
        maxReworkAttempts: 2,
      }
    case "condition":
      return {
        id,
        kind: "condition",
        name: "Intent & Priority Router",
        expressionLabel: "Route based on lead intent and confidence",
        branches: [
          {
            id: `${id}-br-1`,
            label: "Standard path",
            condition: "confidence >= 0.85 && low_risk",
            targetSummary: "Continue automated workflow",
            routeType: "continue",
          },
          {
            id: `${id}-br-2`,
            label: "Human review",
            condition: "high_value || sensitive_topic",
            targetSummary: "Escalate to Org Admin",
            routeType: "escalate",
          },
        ],
      }
    case "human_go":
      return {
        id,
        kind: "human_go",
        name: "Human GO Approval Gate",
        approverRole: "org_admin",
        artifactTitle: "Workflow Deliverable Package",
        checkpointKey: `cp_${existingSteps.length + 1}`,
        expiryHours: 24,
        reason: "Requires explicit human GO approval before any external action or publish.",
      }
    case "connector_action":
      return {
        id,
        kind: "connector_action",
        name: "Send Channel Update",
        connectorId: "slack",
        actionName: "slack.post_message",
        requiresGo: true,
        description: "Post approved summary to #launch-ops once GO gate passes.",
      }
  }
}

export function emitWorkflowDryRunSignal(
  org: Company,
  workflow: WorkflowDefinition,
  result: WorkflowDryRunResult,
): void {
  try {
    const bus = getOrgSignalBus(org.slug)
    const isWaitingGo = result.overallStatus === "waiting_go"
    const isBlocked = result.overallStatus === "blocked_connector"
    bus.emit({
      eventId: `evt-wf-${result.runId}`,
      orgId: org.slug,
      projectId: null,
      topic: isWaitingGo ? "approvals" : "workflows",
      type: isWaitingGo
        ? "workflow.waiting_go"
        : isBlocked
          ? "workflow.blocked_connector"
          : "workflow.dry_run_completed",
      level: isBlocked ? "critical" : isWaitingGo ? "action_required" : "info",
      title: isWaitingGo
        ? `Workflow waiting GO: ${workflow.name}`
        : isBlocked
          ? `Workflow blocked (expired connector): ${workflow.name}`
          : `Dry-run report ready: ${workflow.name}`,
      body: isWaitingGo
        ? `Dry-run ${result.runId} paused at human GO gate (external side effects blocked).`
        : isBlocked
          ? `Dry-run ${result.runId} blocked by expired connector: ${result.blockedConnectorIds.join(", ")}.`
          : `Dry-run ${result.runId} completed safely. Notified ${result.notifiedFollowers.join(", ") || workflow.ownerName}.`,
      source: {
        kind: "workflow",
        id: workflow.id,
      },
      entityRef: {
        kind: isWaitingGo ? "approval" : "run",
        id: result.approvalId ?? result.runId,
        href: isWaitingGo
          ? `/${org.slug}?tasks=mine`
          : `/${org.slug}?section=workflows&workflow=${workflow.id}`,
      },
      dedupeKey: `wf-dry-${result.runId}`,
      createdAt: result.finishedAt,
    })
  } catch {
    /* keep UI resilient if signal bus is unavailable */
  }
}

export function targetSectionToHref(
  orgSlug: string,
  targetSection: "brain" | "agents" | "connectors" | "tasks" | "schedule" | "workflows",
): string {
  if (targetSection === "tasks") return `/${orgSlug}?tasks=mine`
  return `/${orgSlug}?section=${targetSection}`
}
