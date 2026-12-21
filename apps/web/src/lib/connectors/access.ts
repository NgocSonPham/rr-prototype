import type {
  CompanyConnectorGrant,
  ConnectorAccessInput,
  ConnectorAccessResult,
  ConnectorRecord,
  ConnectorAccessRequest,
  OneTimeConnectorGrant,
  OneTimeGrantConsumeResult,
  OneTimeGrantFailureReason,
} from "./types"

function toMs(value: Date | number | string): number {
  if (value instanceof Date) return value.getTime()
  if (typeof value === "number") return value
  const parsed = Date.parse(value)
  return Number.isFinite(parsed) ? parsed : Date.now()
}

function toIso(value: Date | number | string): string {
  return new Date(toMs(value)).toISOString()
}

export class ConnectorGrantError extends Error {
  constructor(
    readonly code:
      | "invalid_connector"
      | "owner_mismatch"
      | "invalid_agent"
      | "invalid_run"
      | "invalid_ttl",
    message: string,
  ) {
    super(message)
    this.name = "ConnectorGrantError"
  }
}

export type IssueOneTimeConnectorGrantInput = {
  connector: Pick<ConnectorRecord, "id" | "scope" | "ownerUserId">
  ownerUserId: string
  grantedToAgentId: string
  runId: string
  ttlMs?: number
  now?: Date | number | string
  id?: string
}

/**
 * ONLY the personal connector's owner can issue a one-time grant,
 * scoped to one agent and one exact run. Grants expire automatically.
 */
export function issueOneTimeConnectorGrant(input: IssueOneTimeConnectorGrantInput): OneTimeConnectorGrant {
  const { connector, ownerUserId, grantedToAgentId, runId } = input
  if (connector.scope !== "personal" || !connector.ownerUserId) {
    throw new ConnectorGrantError(
      "invalid_connector",
      "One-time grants are only valid for personal connectors.",
    )
  }
  if (connector.ownerUserId !== ownerUserId) {
    throw new ConnectorGrantError(
      "owner_mismatch",
      "Only the personal connector owner can issue a one-time grant.",
    )
  }
  if (!grantedToAgentId.trim()) {
    throw new ConnectorGrantError("invalid_agent", "A target agent is required.")
  }
  if (!runId.trim()) {
    throw new ConnectorGrantError("invalid_run", "A single run id is required.")
  }
  const ttlMs = input.ttlMs ?? 5 * 60_000
  if (!Number.isFinite(ttlMs) || ttlMs <= 0) {
    throw new ConnectorGrantError("invalid_ttl", "Grant ttlMs must be a positive number.")
  }
  const now = input.now ?? new Date()
  const nowMs = toMs(now)
  const grant: OneTimeConnectorGrant = {
    id: input.id ?? `otg-${connector.id}-${runId}-${grantedToAgentId}`,
    connectorId: connector.id,
    ownerUserId,
    grantedToAgentId,
    runId,
    singleUse: true,
    createdAt: toIso(nowMs),
    expiresAt: toIso(nowMs + ttlMs),
  }
  return grant
}

function validateGrant(
  grant: OneTimeConnectorGrant,
  expected: { connectorId: string; ownerUserId: string; agentId: string; runId: string },
  nowMs: number,
): OneTimeGrantFailureReason | null {
  if (grant.connectorId !== expected.connectorId) return "connector_mismatch"
  if (grant.ownerUserId !== expected.ownerUserId) return "owner_mismatch"
  if (grant.grantedToAgentId !== expected.agentId) return "agent_mismatch"
  if (grant.runId !== expected.runId) return "run_mismatch"
  if (grant.singleUse !== true) return "not_single_use"
  if (grant.consumedAt) return "already_consumed"
  if (grant.revokedAt) return "revoked"
  if (toMs(grant.expiresAt) <= nowMs) return "expired"
  return null
}

/**
 * Validate and consume a one-time grant. A consumed grant is auto-revoked
 * (consumedAt + revokedAt) and can never be used again.
 */
export function consumeOneTimeConnectorGrant(
  grant: OneTimeConnectorGrant,
  expected: { connectorId: string; ownerUserId: string; agentId: string; runId: string },
  now: Date | number | string = new Date(),
): OneTimeGrantConsumeResult {
  const nowMs = toMs(now)
  const failure = validateGrant(grant, expected, nowMs)
  if (failure) return { ok: false, reason: failure }
  const iso = toIso(nowMs)
  return {
    ok: true,
    grant: {
      ...grant,
      singleUse: true,
      consumedAt: iso,
      revokedAt: iso,
    },
  }
}

function hasActiveCompanyGrant(
  connectorId: string,
  userId: string,
  grants: readonly CompanyConnectorGrant[] | undefined,
  nowMs: number,
): CompanyConnectorGrant | undefined {
  return (grants ?? []).find((grant) => {
    if (grant.connectorId !== connectorId || grant.userId !== userId) return false
    if (grant.status !== "active") return false
    if (grant.expiresAt && toMs(grant.expiresAt) <= nowMs) return false
    return true
  })
}

function buildAccessRequest(
  connector: ConnectorAccessInput["connector"],
  caller: Extract<ConnectorAccessInput["caller"], { kind: "personal_assistant" }>,
  nowIso: string,
): ConnectorAccessRequest {
  return {
    kind: "connector_access_request",
    connectorId: connector.id,
    connectorName: connector.name,
    requesterUserId: caller.userId,
    requesterKind: "personal_assistant",
    agentId: caller.agentId,
    reason: "company_connector_requires_admin_approval",
    status: "pending",
    createdAt: nowIso,
  }
}

/**
 * Pure Zero-Trust Connector Access Matrix:
 * - Personal assistant (e.g. Pin): own personal = allow; company = admin approval
 *   unless an active admin grant exists.
 * - Company agent: company = allow (subject to Agent Tool policy); personal = only
 *   with a valid single-use grant for this exact run from the connector's owner,
 *   otherwise blocked; another user's personal connector is always denied.
 */
export function evaluateConnectorAccess(input: ConnectorAccessInput): ConnectorAccessResult {
  const { caller, connector } = input
  const now = input.now ?? new Date()
  const nowMs = toMs(now)
  const nowIso = toIso(nowMs)

  if (!connector || !connector.id) {
    return { decision: "deny", reason: "personal_connector_other_user_denied" }
  }

  if (caller.kind === "personal_assistant") {
    if (connector.scope === "personal") {
      if (connector.ownerUserId && connector.ownerUserId === caller.userId) {
        return { decision: "allow", reason: "personal_connector_owner" }
      }
      return { decision: "deny", reason: "personal_connector_other_user_denied" }
    }

    const grant = hasActiveCompanyGrant(connector.id, caller.userId, input.companyGrants, nowMs)
    if (grant) {
      return { decision: "allow", reason: "company_connector_admin_granted", grantId: grant.id }
    }
    return {
      decision: "require_admin_approval",
      reason: "company_connector_needs_admin_approval",
      accessRequest: buildAccessRequest(connector, caller, nowIso),
    }
  }

  // caller.kind === "company_agent"
  if (connector.scope === "company") {
    if (input.agentToolPolicy === "deny") {
      return { decision: "deny", reason: "company_connector_agent_tool_policy_deny" }
    }
    if (input.agentToolPolicy === "ask") {
      return { decision: "require_admin_approval", reason: "company_connector_agent_tool_policy_ask" }
    }
    return { decision: "allow", reason: "company_connector_agent_allowed" }
  }

  // Personal connector used by a company agent.
  if (!connector.ownerUserId || connector.ownerUserId !== caller.invokedByUserId) {
    return { decision: "deny", reason: "personal_connector_other_user_grant_denied" }
  }

  const runId = input.runId?.trim()
  if (runId) {
    const expected = {
      connectorId: connector.id,
      ownerUserId: connector.ownerUserId,
      agentId: caller.agentId,
      runId,
    }
    for (const grant of input.oneTimeGrants ?? []) {
      if (validateGrant(grant, expected, nowMs) === null) {
        return {
          decision: "allow",
          reason: "personal_connector_owner_grant_valid",
          grantId: grant.id,
        }
      }
    }
  }

  return {
    decision: "require_owner_one_time_grant",
    reason: "personal_connector_needs_owner_one_time_grant",
  }
}
