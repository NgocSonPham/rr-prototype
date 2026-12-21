import { afterEach, describe, expect, it, vi } from "vitest"
import {
  ConnectorGrantError,
  consumeOneTimeConnectorGrant,
  evaluateConnectorAccess,
  issueOneTimeConnectorGrant,
} from "./access"
import {
  CONNECTOR_DIRECTORY,
  CONNECTOR_STORAGE_PREFIX,
  ConnectorValidationError,
  connectFromDirectory,
  disconnectConnector,
  evaluateMcpToolAccess,
  getAvailableConnectorsForPicker,
  getConnectorStoreSnapshot,
  getServerConnectorSnapshot,
  isValidMcpEndpointUrl,
  reconnectConnector,
  registerMcpServer,
  resetConnectorStore,
  subscribeConnectorStore,
  type ConnectorRecord,
  type OneTimeConnectorGrant,
} from "."
import { getOrgSignalBus, resetOrgSignalBuses } from "../realtime-bus/signal-bus"

const NOW = new Date("2026-12-17T10:00:00.000Z")

afterEach(() => {
  vi.unstubAllGlobals()
  resetOrgSignalBuses()
})

describe("connector store scoping and persistence", () => {
  it("lists the 10 canonical directory providers", () => {
    expect(CONNECTOR_DIRECTORY.map((item) => item.name)).toEqual([
      "Instagram",
      "LinkedIn",
      "Zalo OA",
      "Slack",
      "Notion",
      "Google Calendar",
      "GitHub",
      "Gmail",
      "Telegram",
      "Facebook Page",
    ])
  })

  it("separates company and personal connectors per org", () => {
    resetConnectorStore("acme")
    resetConnectorStore("other")

    const companyIg = connectFromDirectory("acme", "company", "instagram", "Acme Brand")
    const personalGmail = connectFromDirectory("acme", "personal", "gmail", "me@example.com", {
      ownerUserId: "user-a",
    })
    connectFromDirectory("other", "company", "linkedin", "Other Org")

    expect(companyIg.scope).toBe("company")
    expect(companyIg.ownerUserId).toBeUndefined()
    expect(personalGmail.scope).toBe("personal")
    expect(personalGmail.ownerUserId).toBe("user-a")
    expect(personalGmail.id).not.toBe(companyIg.id)

    const acme = getConnectorStoreSnapshot("acme")
    expect(acme.company.map((item) => item.providerId)).toContain("instagram")
    expect(acme.company.map((item) => item.providerId)).not.toContain("gmail")
    expect(acme.personal.map((item) => item.providerId)).toEqual(["gmail"])

    const other = getConnectorStoreSnapshot("other")
    expect(other.company.map((item) => item.providerId)).toContain("linkedin")
    expect(other.company.map((item) => item.providerId)).not.toContain("instagram")
    expect(other.personal).toEqual([])

    // Connecting the same provider in both scopes keeps both records distinct.
    const companyGmail = connectFromDirectory("acme", "company", "gmail", "support@acme.test")
    const refreshed = getConnectorStoreSnapshot("acme")
    expect(companyGmail.id).toBe("company-gmail")
    expect(refreshed.company.find((item) => item.id === "company-gmail")?.scope).toBe("company")
    expect(refreshed.personal.find((item) => item.id === personalGmail.id)?.scope).toBe("personal")
  })

  it("rejects unknown providers and notifies subscribers on mutation", () => {
    resetConnectorStore("acme")
    expect(() => connectFromDirectory("acme", "company", "myspace", "legacy")).toThrow(
      /Unknown connector provider/,
    )

    const listener = vi.fn()
    const unsubscribe = subscribeConnectorStore("acme", listener)
    connectFromDirectory("acme", "company", "instagram", "Brand")
    expect(listener).toHaveBeenCalledTimes(1)
    unsubscribe()
    connectFromDirectory("acme", "company", "linkedin", "Brand")
    expect(listener).toHaveBeenCalledTimes(1)
  })

  it("persists per-org state through localStorage when available", () => {
    const storage = new Map<string, string>()
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (key: string) => storage.get(key) ?? null,
        setItem: (key: string, value: string) => void storage.set(key, value),
        removeItem: (key: string) => void storage.delete(key),
      },
    })
    resetConnectorStore("local-org")

    const record = connectFromDirectory("local-org", "company", "telegram", "Acme Bot")
    const key = `${CONNECTOR_STORAGE_PREFIX}local-org`
    expect(storage.has(key)).toBe(true)
    const parsed = JSON.parse(storage.get(key)!) as { company: ConnectorRecord[] }
    expect(parsed.company.map((item) => item.id)).toContain(record.id)

    // A pre-seeded storage payload is read back for a new org slug.
    const seeded = {
      company: [
        {
          id: "company-notion",
          scope: "company",
          providerId: "notion",
          code: "NO",
          name: "Notion",
          category: "Productivity",
          adapter: "composio_oauth",
          accountLabel: "Workspace",
          status: "connected",
          capabilities: ["read_pages"],
          actionsCount: 1,
          usedBy: [],
          updatedAt: "2026-12-17T09:00:00.000Z",
        },
      ],
      personal: [],
      customMcp: [],
    }
    storage.set(`${CONNECTOR_STORAGE_PREFIX}preloaded`, JSON.stringify(seeded))
    expect(getConnectorStoreSnapshot("preloaded").company.map((item) => item.id)).toEqual([
      "company-notion",
    ])
  })

  it("returns an SSR-safe empty snapshot and supports snapshot subscription", () => {
    expect(getServerConnectorSnapshot()).toEqual({ company: [], personal: [], customMcp: [] })
    resetConnectorStore("acme")
    const before = getConnectorStoreSnapshot("acme")
    expect(getConnectorStoreSnapshot("acme")).toBe(before)
  })
})

describe("safe disconnect and reconnect", () => {
  it("blocks disconnect of an in-use connector with blockedBy unless forced", () => {
    resetConnectorStore("acme")
    const seeded = getConnectorStoreSnapshot("acme")
    const facebook = seeded.company.find((item) => item.id === "conn-facebook-page")!
    expect(facebook.usedBy.length).toBeGreaterThan(0)

    const blocked = disconnectConnector("acme", facebook.id)
    expect(blocked.ok).toBe(false)
    if (!blocked.ok) {
      expect(blocked.reason).toBe("in_use")
      expect(blocked.blockedBy).toEqual(facebook.usedBy)
      expect(blocked.blockedBy.map((ref) => ref.kind)).toContain("agent_channel")
    }
    expect(getConnectorStoreSnapshot("acme").company.some((item) => item.id === facebook.id)).toBe(true)

    const forced = disconnectConnector("acme", facebook.id, { force: true })
    expect(forced.ok).toBe(true)
    if (forced.ok) expect(forced.connector.id).toBe(facebook.id)
    expect(getConnectorStoreSnapshot("acme").company.some((item) => item.id === facebook.id)).toBe(false)
    expect(disconnectConnector("acme", "missing")).toEqual({
      ok: false,
      blockedBy: [],
      reason: "not_found",
    })
  })

  it("disconnects an unused connector cleanly", () => {
    resetConnectorStore("acme")
    const ig = connectFromDirectory("acme", "company", "instagram", "Acme IG")
    const result = disconnectConnector("acme", ig.id)
    expect(result.ok).toBe(true)
    expect(getConnectorStoreSnapshot("acme").company.some((item) => item.id === ig.id)).toBe(false)
  })

  it("reconnects an expired connector, restores health, and emits a recovery signal", () => {
    resetConnectorStore("acme")
    const reconnected = reconnectConnector("acme", "conn-facebook-page", { now: NOW })
    expect(reconnected).not.toBeNull()
    expect(reconnected?.status).toBe("connected")
    expect(reconnected?.statusReason).toBeUndefined()
    expect(reconnected?.updatedAt).toBe(NOW.toISOString())
    expect(
      getConnectorStoreSnapshot("acme").company.find((item) => item.id === "conn-facebook-page")?.status,
    ).toBe("connected")

    const bus = getOrgSignalBus("acme")
    const recovery = bus.getItems().find((item) => item.type === "connector.reconnected")
    expect(recovery).toBeTruthy()
    expect(recovery?.topic).toBe("connectors")
    expect(recovery?.level).toBe("info")
    expect(recovery?.title).toContain("Facebook Page reconnected")

    expect(reconnectConnector("acme", "missing")).toBeNull()
  })
})

describe("custom MCP registry and default-Deny metadata", () => {
  it("validates endpoint URLs", () => {
    expect(isValidMcpEndpointUrl("https://mcp.example.com/sse")).toBe(true)
    expect(isValidMcpEndpointUrl("https://mcp.example.com:8443/mcp")).toBe(true)
    expect(isValidMcpEndpointUrl("http://localhost:8787/mcp")).toBe(true)
    expect(isValidMcpEndpointUrl("http://localhost")).toBe(true)
    expect(isValidMcpEndpointUrl("http://example.com/mcp")).toBe(false)
    expect(isValidMcpEndpointUrl("ftp://mcp.example.com")).toBe(false)
    expect(isValidMcpEndpointUrl("javascript:alert(1)")).toBe(false)
    expect(isValidMcpEndpointUrl("https://user:pass@mcp.example.com")).toBe(false)
    expect(isValidMcpEndpointUrl("not a url")).toBe(false)
    expect(isValidMcpEndpointUrl("")).toBe(false)
  })

  it("registers a custom MCP server with default-Deny tool discovery metadata", () => {
    resetConnectorStore("acme")
    const server = registerMcpServer(
      "acme",
      "company",
      {
        name: "Internal Docs MCP",
        endpointUrl: "https://mcp.acme.test/sse",
        authKind: "bearer",
        discoveredTools: [
          {
            name: "docs.search",
            risk: "read",
            description: "Search internal docs",
            policy: "allow",
          },
          { name: "docs.publish", risk: "publish", description: "Publish a doc" },
        ],
      },
      { now: NOW },
    )

    expect(server.scope).toBe("company")
    expect(server.adapter).toBe("custom_mcp")
    expect(server.status).toBe("connected")
    expect(server.toolPolicy).toBe("deny")
    expect(server.discoveredTools.map((tool) => [tool.name, tool.policy])).toEqual([
      ["docs.search", "deny"],
      ["docs.publish", "deny"],
    ])
    expect(evaluateMcpToolAccess(server, "docs.search")).toBe("deny")
    expect(evaluateMcpToolAccess(server, "docs.publish")).toBe("deny")
    expect(evaluateMcpToolAccess(server, "unknown.tool")).toBe("deny")

    const stored = getConnectorStoreSnapshot("acme").customMcp
    expect(stored.map((item) => item.id)).toContain(server.id)

    // Registering the same endpoint upserts instead of duplicating.
    const again = registerMcpServer("acme", "company", {
      name: "Internal Docs MCP",
      endpointUrl: "https://mcp.acme.test/sse",
      authKind: "bearer",
    })
    expect(again.id).toBe(server.id)
    expect(getConnectorStoreSnapshot("acme").customMcp).toHaveLength(1)

    // Personal MCP servers are kept separate.
    const personal = registerMcpServer(
      "acme",
      "personal",
      { name: "Local Tools", endpointUrl: "http://localhost:3333/mcp", authKind: "none" },
      { ownerUserId: "user-a" },
    )
    expect(personal.scope).toBe("personal")
    expect(personal.ownerUserId).toBe("user-a")
    expect(getConnectorStoreSnapshot("acme").customMcp).toHaveLength(2)
  })

  it("rejects invalid MCP registration input", () => {
    resetConnectorStore("acme")
    expect(() =>
      registerMcpServer("acme", "company", {
        name: "Bad URL",
        endpointUrl: "http://insecure.example.com",
        authKind: "none",
      }),
    ).toThrow(ConnectorValidationError)
    expect(() =>
      registerMcpServer("acme", "company", {
        name: "   ",
        endpointUrl: "https://mcp.example.com",
        authKind: "none",
      }),
    ).toThrow(/Server name is required/)
    expect(() =>
      registerMcpServer("acme", "company", {
        name: "Bad auth",
        endpointUrl: "https://mcp.example.com",
        authKind: "magic" as never,
      }),
    ).toThrow(/Unsupported MCP authentication kind/)
    expect(() =>
      registerMcpServer("acme", "company", {
        name: "Bad tool",
        endpointUrl: "https://mcp.example.com",
        authKind: "none",
        discoveredTools: [{ name: "", risk: "read", description: "missing name" }],
      }),
    ).toThrow(/Each discovered tool needs a name/)
  })
})

describe("connector picker scoping", () => {
  it("includes company connectors always and personal ones only when requested", () => {
    resetConnectorStore("acme")
    connectFromDirectory("acme", "personal", "gmail", "me@example.com", { ownerUserId: "user-a" })
    const personalMcp = registerMcpServer("acme", "personal", {
      name: "Private MCP",
      endpointUrl: "https://mcp.private.test",
      authKind: "oauth",
    })
    const companyMcp = registerMcpServer("acme", "company", {
      name: "Company MCP",
      endpointUrl: "https://mcp.company.test",
      authKind: "oauth",
    })

    const companyOnly = getAvailableConnectorsForPicker("acme", { includePersonal: false })
    expect(companyOnly.some((item) => item.providerId === "slack")).toBe(true)
    // Seed Facebook Page is token_expired and therefore not offered as available.
    expect(companyOnly.some((item) => item.providerId === "facebook_page")).toBe(false)
    expect(companyOnly.some((item) => item.providerId === "gmail")).toBe(false)
    expect(companyOnly.some((item) => item.id === companyMcp.id)).toBe(true)
    expect(companyOnly.some((item) => item.id === personalMcp.id)).toBe(false)
    expect(companyOnly.every((item) => item.scope === "company")).toBe(true)

    const withPersonal = getAvailableConnectorsForPicker("acme", { includePersonal: true })
    expect(withPersonal.some((item) => item.providerId === "gmail" && item.scope === "personal")).toBe(true)
    expect(withPersonal.some((item) => item.id === personalMcp.id && item.source === "custom_mcp")).toBe(
      true,
    )
    expect(withPersonal.some((item) => item.providerId === "slack")).toBe(true)
  })
})

describe("Zero-Trust Connector Access Matrix", () => {
  const personalConnector = {
    id: "personal-gmail",
    scope: "personal" as const,
    ownerUserId: "user-a",
    name: "Gmail",
  }
  const companyConnector = {
    id: "conn-facebook-page",
    scope: "company" as const,
    name: "Facebook Page",
  }

  it("cell 1: personal assistant may use its own personal connector directly", () => {
    const own = evaluateConnectorAccess({
      caller: { kind: "personal_assistant", userId: "user-a", agentId: "pin" },
      connector: personalConnector,
      now: NOW,
    })
    expect(own).toEqual({ decision: "allow", reason: "personal_connector_owner" })

    const other = evaluateConnectorAccess({
      caller: { kind: "personal_assistant", userId: "user-b" },
      connector: personalConnector,
      now: NOW,
    })
    expect(other.decision).toBe("deny")
    expect(other.reason).toBe("personal_connector_other_user_denied")
  })

  it("cell 2: personal assistant needs admin approval for company connectors unless granted", () => {
    const pending = evaluateConnectorAccess({
      caller: { kind: "personal_assistant", userId: "user-a", agentId: "pin" },
      connector: companyConnector,
      now: NOW,
    })
    expect(pending.decision).toBe("require_admin_approval")
    expect(pending.reason).toBe("company_connector_needs_admin_approval")
    expect(pending.accessRequest).toMatchObject({
      kind: "connector_access_request",
      connectorId: "conn-facebook-page",
      requesterUserId: "user-a",
      status: "pending",
      createdAt: NOW.toISOString(),
    })

    const granted = evaluateConnectorAccess({
      caller: { kind: "personal_assistant", userId: "user-a", agentId: "pin" },
      connector: companyConnector,
      now: NOW,
      companyGrants: [
        {
          id: "grant-1",
          userId: "user-a",
          connectorId: "conn-facebook-page",
          status: "active",
          expiresAt: "2026-12-18T00:00:00.000Z",
        },
      ],
    })
    expect(granted).toEqual({
      decision: "allow",
      reason: "company_connector_admin_granted",
      grantId: "grant-1",
    })

    // Grants for another user, revoked, pending, or expired do not grant access.
    const notGranted = evaluateConnectorAccess({
      caller: { kind: "personal_assistant", userId: "user-a" },
      connector: companyConnector,
      now: NOW,
      companyGrants: [
        { userId: "user-b", connectorId: "conn-facebook-page", status: "active" },
        { userId: "user-a", connectorId: "conn-facebook-page", status: "revoked" },
        { userId: "user-a", connectorId: "conn-facebook-page", status: "pending" },
        {
          userId: "user-a",
          connectorId: "conn-facebook-page",
          status: "active",
          expiresAt: "2026-12-17T09:59:59.000Z",
        },
      ],
    })
    expect(notGranted.decision).toBe("require_admin_approval")
  })

  it("cell 3: company agent may use company connectors subject to Agent Tool policy", () => {
    const allowed = evaluateConnectorAccess({
      caller: { kind: "company_agent", agentId: "inky", invokedByUserId: "user-a" },
      connector: companyConnector,
      now: NOW,
      agentToolPolicy: "allow",
    })
    expect(allowed).toEqual({ decision: "allow", reason: "company_connector_agent_allowed" })

    const denied = evaluateConnectorAccess({
      caller: { kind: "company_agent", agentId: "inky", invokedByUserId: "user-a" },
      connector: companyConnector,
      now: NOW,
      agentToolPolicy: "deny",
    })
    expect(denied.decision).toBe("deny")
    expect(denied.reason).toBe("company_connector_agent_tool_policy_deny")

    const ask = evaluateConnectorAccess({
      caller: { kind: "company_agent", agentId: "inky", invokedByUserId: "user-a" },
      connector: companyConnector,
      now: NOW,
      agentToolPolicy: "ask",
    })
    expect(ask.decision).toBe("require_admin_approval")
    expect(ask.reason).toBe("company_connector_agent_tool_policy_ask")
  })

  it("cell 4: company agent needs the owner's single-use grant for a personal connector", () => {
    const caller = { kind: "company_agent" as const, agentId: "inky", invokedByUserId: "user-a" }
    const withoutGrant = evaluateConnectorAccess({
      caller,
      connector: personalConnector,
      runId: "run-1",
      now: NOW,
    })
    expect(withoutGrant.decision).toBe("require_owner_one_time_grant")
    expect(withoutGrant.reason).toBe("personal_connector_needs_owner_one_time_grant")

    const grant = issueOneTimeConnectorGrant({
      connector: personalConnector,
      ownerUserId: "user-a",
      grantedToAgentId: "inky",
      runId: "run-1",
      now: NOW,
    })
    expect(grant.singleUse).toBe(true)
    expect(grant.runId).toBe("run-1")

    const allowed = evaluateConnectorAccess({
      caller,
      connector: personalConnector,
      runId: "run-1",
      oneTimeGrants: [grant],
      now: NOW,
    })
    expect(allowed).toEqual({
      decision: "allow",
      reason: "personal_connector_owner_grant_valid",
      grantId: grant.id,
    })

    // Exact runId, agent, connector, and expiry are all enforced.
    for (const variant of [
      { runId: "run-2", grant },
      {
        runId: "run-1",
        grant: { ...grant, grantedToAgentId: "scout" },
      },
      {
        runId: "run-1",
        grant: { ...grant, connectorId: "personal-other" },
      },
      {
        runId: "run-1",
        grant: { ...grant, expiresAt: "2026-12-17T09:59:59.000Z" },
      },
      {
        runId: "run-1",
        grant: { ...grant, revokedAt: "2026-12-17T09:30:00.000Z" },
      },
    ]) {
      const res = evaluateConnectorAccess({
        caller,
        connector: personalConnector,
        runId: variant.runId,
        oneTimeGrants: [variant.grant],
        now: NOW,
      })
      expect(res.decision).toBe("require_owner_one_time_grant")
    }
  })

  it("never lets another user grant someone else's personal connector to an agent", () => {
    expect(() =>
      issueOneTimeConnectorGrant({
        connector: personalConnector,
        ownerUserId: "user-b",
        grantedToAgentId: "inky",
        runId: "run-1",
        now: NOW,
      }),
    ).toThrow(ConnectorGrantError)

    // Even a grant forged with the wrong owner cannot unlock the connector.
    const forged: OneTimeConnectorGrant = {
      id: "forged",
      connectorId: personalConnector.id,
      ownerUserId: "user-b",
      grantedToAgentId: "inky",
      runId: "run-1",
      singleUse: true,
      createdAt: NOW.toISOString(),
      expiresAt: "2026-12-17T10:05:00.000Z",
    }
    const result = evaluateConnectorAccess({
      caller: { kind: "company_agent", agentId: "inky", invokedByUserId: "user-b" },
      connector: personalConnector,
      runId: "run-1",
      oneTimeGrants: [forged],
      now: NOW,
    })
    // Caller is user-b but connector belongs to user-a: always deny.
    expect(result.decision).toBe("deny")
    expect(result.reason).toBe("personal_connector_other_user_grant_denied")

    // A matching-looking grant from another user cannot unlock user-a's connector for user-a's agent either.
    const mismatched = evaluateConnectorAccess({
      caller: { kind: "company_agent", agentId: "inky", invokedByUserId: "user-a" },
      connector: personalConnector,
      runId: "run-1",
      oneTimeGrants: [{ ...forged, ownerUserId: "user-b" }],
      now: NOW,
    })
    expect(mismatched.decision).toBe("require_owner_one_time_grant")
  })

  it("enforces single-use runId consumption and auto-revocation", () => {
    const caller = { kind: "company_agent" as const, agentId: "inky", invokedByUserId: "user-a" }
    const grant = issueOneTimeConnectorGrant({
      connector: personalConnector,
      ownerUserId: "user-a",
      grantedToAgentId: "inky",
      runId: "run-consume-1",
      now: NOW,
    })
    const expected = {
      connectorId: personalConnector.id,
      ownerUserId: "user-a",
      agentId: "inky",
      runId: "run-consume-1",
    }

    const first = consumeOneTimeConnectorGrant(grant, expected, NOW)
    expect(first.ok).toBe(true)
    if (!first.ok) throw new Error("expected grant consumption to succeed")
    expect(first.grant.consumedAt).toBe(NOW.toISOString())
    expect(first.grant.revokedAt).toBe(NOW.toISOString())

    // Second consume of the same grant is rejected.
    const second = consumeOneTimeConnectorGrant(first.grant, expected, NOW)
    expect(second).toEqual({ ok: false, reason: "already_consumed" })

    // Evaluator also rejects the consumed grant for a subsequent attempt.
    const afterConsume = evaluateConnectorAccess({
      caller,
      connector: personalConnector,
      runId: "run-consume-1",
      oneTimeGrants: [first.grant],
      now: NOW,
    })
    expect(afterConsume.decision).toBe("require_owner_one_time_grant")

    // Wrong runId never consumes.
    expect(consumeOneTimeConnectorGrant(grant, { ...expected, runId: "run-other" }, NOW)).toEqual({
      ok: false,
      reason: "run_mismatch",
    })

    // Expired grants are rejected.
    expect(
      consumeOneTimeConnectorGrant(grant, expected, new Date("2026-12-17T10:06:00.000Z")),
    ).toEqual({ ok: false, reason: "expired" })
  })
})
