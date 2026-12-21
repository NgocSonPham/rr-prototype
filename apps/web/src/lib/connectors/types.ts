export const CONNECTOR_SCOPES = ["company", "personal"] as const
export type ConnectorScope = (typeof CONNECTOR_SCOPES)[number]

export const CONNECTOR_ADAPTERS = ["composio_oauth", "bot_token", "smtp", "zalo_oa", "custom_mcp"] as const
export type ConnectorAdapter = (typeof CONNECTOR_ADAPTERS)[number]

export const CONNECTOR_HEALTH_STATES = ["connected", "expiring_soon", "token_expired", "error"] as const
export type ConnectorHealth = (typeof CONNECTOR_HEALTH_STATES)[number]

export type ConnectorUsageRef = {
  kind: "agent_tool" | "agent_channel" | "workflow" | "notification" | "chat"
  id: string
  label: string
}

export type ToolRisk = "read" | "write" | "publish"

export type ToolAccessPolicy = "allow" | "ask" | "deny"

export type DiscoveredTool = {
  name: string
  risk: ToolRisk
  description: string
  /** Optional server-side policy; custom MCP tools are default-Deny. */
  policy?: ToolAccessPolicy
}

export type McpAuthKind = "oauth" | "api_key" | "bearer" | "none"

export type ConnectorRecord = {
  id: string
  scope: ConnectorScope
  providerId: string
  code: string
  name: string
  category: string
  adapter: ConnectorAdapter
  accountLabel: string
  status: ConnectorHealth
  statusReason?: string
  capabilities: string[]
  actionsCount: number
  usedBy: ConnectorUsageRef[]
  updatedAt: string
  /** Owner for personal connectors (company connectors are org-owned). */
  ownerUserId?: string
  mcpEndpoint?: string
  discoveredTools?: DiscoveredTool[]
}

export type ConnectorDirectoryItem = {
  providerId: string
  code: string
  name: string
  category: string
  description: string
  adapter: ConnectorAdapter
  capabilities: string[]
  actionsCount: number
}

export type McpServerRecord = {
  id: string
  scope: ConnectorScope
  name: string
  endpointUrl: string
  authKind: McpAuthKind
  status: ConnectorHealth
  adapter: "custom_mcp"
  /** Default-Deny: newly registered MCP servers never auto-allow discovered tools. */
  toolPolicy: ToolAccessPolicy
  discoveredTools: Array<DiscoveredTool & { policy: ToolAccessPolicy }>
  createdAt: string
  updatedAt: string
  ownerUserId?: string
}

export type ConnectorPickerItem = {
  id: string
  scope: ConnectorScope
  providerId: string
  name: string
  category: string
  adapter: ConnectorAdapter
  accountLabel: string
  status: ConnectorHealth
  capabilities: string[]
  actionsCount: number
  source: "connector" | "custom_mcp"
  mcpEndpoint?: string
}

export type ConnectorStoreSnapshot = {
  company: readonly ConnectorRecord[]
  personal: readonly ConnectorRecord[]
  customMcp: readonly McpServerRecord[]
}

export type DisconnectConnectorResult =
  | { ok: true; connector: ConnectorRecord }
  | { ok: false; blockedBy: ConnectorUsageRef[]; reason?: "in_use" | "not_found" }

export type RegisterMcpServerInput = {
  name: string
  endpointUrl: string
  authKind: McpAuthKind
  discoveredTools?: readonly DiscoveredTool[]
}

export const CONNECTOR_DIRECTORY: readonly ConnectorDirectoryItem[] = [
  {
    providerId: "instagram",
    code: "IG",
    name: "Instagram",
    category: "Social",
    description: "Publish posts and carousels, answer comments, and read reach.",
    adapter: "composio_oauth",
    capabilities: ["publish_post", "read_comments", "read_insights"],
    actionsCount: 4,
  },
  {
    providerId: "linkedin",
    code: "LI",
    name: "LinkedIn",
    category: "Social",
    description: "Publish posts to your profile or company page and track engagement.",
    adapter: "composio_oauth",
    capabilities: ["publish_post", "read_insights"],
    actionsCount: 3,
  },
  {
    providerId: "zalo_oa",
    code: "ZO",
    name: "Zalo OA",
    category: "Messaging",
    description: "Send official account broadcasts and reply to customer messages.",
    adapter: "zalo_oa",
    capabilities: ["send_message", "read_messages", "broadcast"],
    actionsCount: 4,
  },
  {
    providerId: "slack",
    code: "SL",
    name: "Slack",
    category: "Messaging",
    description: "Post updates to channels and notify your team on approvals.",
    adapter: "composio_oauth",
    capabilities: ["send_message", "read_channels"],
    actionsCount: 3,
  },
  {
    providerId: "notion",
    code: "NO",
    name: "Notion",
    category: "Productivity",
    description: "Read and write pages and databases for briefs and content plans.",
    adapter: "composio_oauth",
    capabilities: ["read_pages", "write_pages", "query_database"],
    actionsCount: 5,
  },
  {
    providerId: "google_calendar",
    code: "GC",
    name: "Google Calendar",
    category: "Productivity",
    description: "Create events and check availability for schedules and follow-ups.",
    adapter: "composio_oauth",
    capabilities: ["read_events", "create_event"],
    actionsCount: 3,
  },
  {
    providerId: "github",
    code: "GH",
    name: "GitHub",
    category: "Developer",
    description: "Read repositories, issues, and pull requests for engineering workflows.",
    adapter: "composio_oauth",
    capabilities: ["read_repo", "create_issue", "comment"],
    actionsCount: 5,
  },
  {
    providerId: "gmail",
    code: "GM",
    name: "Gmail",
    category: "Email",
    description: "Read threads, draft replies, and send approved emails.",
    adapter: "composio_oauth",
    capabilities: ["read_email", "draft_email", "send_email"],
    actionsCount: 4,
  },
  {
    providerId: "telegram",
    code: "TG",
    name: "Telegram",
    category: "Messaging",
    description: "Connect a bot token for notifications and approved chat replies.",
    adapter: "bot_token",
    capabilities: ["send_message", "read_updates"],
    actionsCount: 2,
  },
  {
    providerId: "facebook_page",
    code: "FB",
    name: "Facebook Page",
    category: "Social",
    description: "Publish Page posts, reply to comments and Messenger, and read insights.",
    adapter: "composio_oauth",
    capabilities: ["publish_post", "read_comments", "send_messenger", "read_insights"],
    actionsCount: 4,
  },
] as const

export function findConnectorDirectoryItem(providerId: string): ConnectorDirectoryItem | undefined {
  return CONNECTOR_DIRECTORY.find((item) => item.providerId === providerId)
}

/* -------------------------------------------------------------------------- */
/* Zero-Trust Connector Access Matrix                                         */
/* -------------------------------------------------------------------------- */

export type ConnectorAccessCaller =
  | { kind: "personal_assistant"; userId: string; agentId?: string }
  | { kind: "company_agent"; agentId: string; invokedByUserId: string }

export type ConnectorAccessDecision =
  | "allow"
  | "require_admin_approval"
  | "require_owner_one_time_grant"
  | "deny"

export type ConnectorAccessReason =
  | "personal_connector_owner"
  | "personal_connector_other_user_denied"
  | "company_connector_admin_granted"
  | "company_connector_needs_admin_approval"
  | "company_connector_agent_allowed"
  | "company_connector_agent_tool_policy_deny"
  | "company_connector_agent_tool_policy_ask"
  | "personal_connector_owner_grant_valid"
  | "personal_connector_needs_owner_one_time_grant"
  | "personal_connector_other_user_grant_denied"

export type ConnectorAccessRequest = {
  kind: "connector_access_request"
  connectorId: string
  connectorName?: string
  requesterUserId: string
  requesterKind: "personal_assistant"
  agentId?: string
  reason: "company_connector_requires_admin_approval"
  status: "pending"
  createdAt: string
}

export type CompanyConnectorGrant = {
  id?: string
  userId: string
  connectorId: string
  status: "active" | "pending" | "revoked" | "expired"
  expiresAt?: string
}

export type OneTimeConnectorGrant = {
  id: string
  connectorId: string
  ownerUserId: string
  grantedToAgentId: string
  runId: string
  singleUse: true
  createdAt: string
  expiresAt: string
  consumedAt?: string
  revokedAt?: string
}

export type ConnectorAccessInput = {
  caller: ConnectorAccessCaller
  connector: Pick<ConnectorRecord, "id" | "scope"> &
    Partial<Pick<ConnectorRecord, "ownerUserId" | "name" | "status">>
  runId?: string
  companyGrants?: readonly CompanyConnectorGrant[]
  oneTimeGrants?: readonly OneTimeConnectorGrant[]
  now?: Date | number | string
  /** Optional Agent Tool policy applied to company agents (Deny > Ask > Allow). */
  agentToolPolicy?: ToolAccessPolicy
}

export type ConnectorAccessResult = {
  decision: ConnectorAccessDecision
  reason: ConnectorAccessReason
  accessRequest?: ConnectorAccessRequest
  grantId?: string
}

export type OneTimeGrantFailureReason =
  | "connector_mismatch"
  | "owner_mismatch"
  | "agent_mismatch"
  | "run_mismatch"
  | "not_single_use"
  | "revoked"
  | "expired"
  | "already_consumed"

export type OneTimeGrantConsumeResult =
  | { ok: true; grant: OneTimeConnectorGrant }
  | { ok: false; reason: OneTimeGrantFailureReason }
