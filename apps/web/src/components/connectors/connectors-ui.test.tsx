import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, describe, expect, it } from "vitest"
import type { Company } from "../../lib/entry-path"
import {
  connectFromDirectory,
  disconnectConnector,
  getConnectorStoreSnapshot,
  reconnectConnector,
  registerMcpServer,
  resetConnectorStore,
} from "../../lib/connectors"
import { getOrgSignalBus, resetOrgSignalBuses } from "../../lib/realtime-bus"
import { CompanyConnectorsView } from "./company-connectors-view"
import {
  addByokModelProvider,
  DIRECTORY_PAGE_SIZE,
  discoverMcpToolsPreview,
  getByokModels,
  resetByokModels,
} from "./connectors-helpers"
import { MyConnectorsTab } from "./my-connectors-tab"

const EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u

const adminOrg: Company = {
  id: "org-conn-test",
  slug: "workoptional-conn-ui",
  name: "WorkOptional",
  canCreate: true,
  projects: [],
}

afterEach(() => {
  resetConnectorStore(adminOrg.slug)
  resetByokModels(adminOrg.slug)
  resetOrgSignalBuses()
})

describe("CompanyConnectorsView — Company Vault, Custom MCP & BYOK", () => {
  it("renders Company Connectors, expired Facebook Page reconnect CTA, Used by backlinks, Directory pagination, and zero emojis/$ costs", () => {
    const html = renderToStaticMarkup(<CompanyConnectorsView org={adminOrg} />)
    expect(html).toContain('data-testid="company-connectors"')
    expect(html).toContain('data-testid="connectors-fixed-header"')
    expect(html).toContain("Channels &amp; Connectors")
    expect(html).toContain('data-testid="connectors-tab-company"')
    expect(html).toContain('data-testid="connectors-tab-mcp"')
    expect(html).toContain('data-testid="connectors-tab-byok"')
    expect(html).toContain('data-testid="directory-search-input"')
    expect(html).toContain('data-testid="directory-filter-popover-trigger"')
    expect(html).toContain('data-testid="directory-sort-popover-trigger"')
    expect(html).toContain("w-full shrink-0 border-b border-border bg-card px-4 sm:px-6 pt-3 pb-0")
    expect(html).not.toContain("Manage shared Company Vault integrations, Custom MCP servers, and BYOK AI providers")
    expect(html).not.toContain("active-filter-chips")
    expect(html).toContain("Facebook Page")
    expect(html).toContain("Token expired")
    expect(html).toContain('data-testid="reconnect-btn-conn-facebook-page"')
    expect(html).toContain("Coco · Facebook comments")
    expect(html).toContain("Personal Assistant (Ikigai) requires Admin approval")
    expect(html).toContain(`1–${DIRECTORY_PAGE_SIZE}`)
    expect(html).toContain("Load more")
    expect(html).not.toMatch(EMOJI_RE)
    expect(html).not.toMatch(/\$\d/)
  })

  it("reconnects expired connector, emits recovery signal to RealtimeSignalBus, and enforces blockedBy safe disconnect guard", () => {
    const bus = getOrgSignalBus(adminOrg.slug)
    const beforeItems = bus.getItems().length

    const reconnected = reconnectConnector(adminOrg.slug, "conn-facebook-page")
    expect(reconnected?.status).toBe("connected")
    expect(bus.getItems().length).toBe(beforeItems + 1)
    expect(bus.getItems()[0]?.type).toBe("connector.reconnected")

    const blocked = disconnectConnector(adminOrg.slug, "conn-facebook-page")
    expect(blocked.ok).toBe(false)
    if (!blocked.ok) {
      expect(blocked.blockedBy.length).toBeGreaterThan(0)
    }

    const forced = disconnectConnector(adminOrg.slug, "conn-facebook-page", { force: true })
    expect(forced.ok).toBe(true)
  })

  it("registers Custom MCP servers with default-Deny tools and renders Custom MCP tab cleanly", () => {
    const discovered = discoverMcpToolsPreview("Internal CRM", "https://mcp.workoptional.com/sse")
    expect(discovered).toHaveLength(3)
    const server = registerMcpServer(adminOrg.slug, "company", {
      name: "Internal CRM",
      endpointUrl: "https://mcp.workoptional.com/sse",
      authKind: "bearer",
      discoveredTools: discovered,
    })
    expect(server.toolPolicy).toBe("deny")
    expect(server.discoveredTools.every((t) => t.policy === "deny")).toBe(true)

    const html = renderToStaticMarkup(<CompanyConnectorsView org={adminOrg} initialTab="mcp" />)
    expect(html).toContain('data-testid="tab-panel-custom-mcp"')
    expect(html).toContain("Internal CRM")
    expect(html).toContain("Default: Deny")
    expect(html).not.toMatch(EMOJI_RE)
  })

  it("renders BYOK Model Registry with Workspace Default and strictly masks saved API keys", () => {
    const rawSecret = "sk-ant-super-secret-value-99999"
    const added = addByokModelProvider(adminOrg.slug, {
      vendor: "anthropic",
      label: "Claude Sonnet 4",
      modelId: "anthropic/claude-sonnet-4",
      apiKey: rawSecret,
    })
    expect(added.modelRef).toEqual({ kind: "model", id: "anthropic/claude-sonnet-4", version: 1 })
    expect(added.keyStatus).toBe("Key saved (masked)")
    expect(JSON.stringify(getByokModels(adminOrg.slug))).not.toContain(rawSecret)

    const html = renderToStaticMarkup(<CompanyConnectorsView org={adminOrg} initialTab="byok" />)
    expect(html).toContain('data-testid="tab-panel-byok"')
    expect(html).toContain("DeepSeek V4.1 Flash")
    expect(html).toContain("Workspace Default")
    expect(html).toContain("Claude Sonnet 4")
    expect(html).not.toContain(rawSecret)
    expect(html).not.toMatch(EMOJI_RE)
    expect(html).not.toMatch(/\$\d/)
  })
})

describe("MyConnectorsTab — Private Personal Vault isolation", () => {
  it("renders Zero-Trust personal connector policy and keeps personal connections isolated from company scope", () => {
    connectFromDirectory(adminOrg.slug, "personal", "gmail", "sonny@gmail.com")
    connectFromDirectory(adminOrg.slug, "personal", "telegram", "@sonny_alerts")

    const snap = getConnectorStoreSnapshot(adminOrg.slug)
    expect(snap.personal).toHaveLength(2)
    expect(snap.company.some((c) => c.accountLabel === "sonny@gmail.com")).toBe(false)

    const html = renderToStaticMarkup(<MyConnectorsTab orgSlug={adminOrg.slug} />)
    expect(html).toContain('data-testid="my-connectors-tab"')
    expect(html).toContain("Personal Connectors are strictly private to you")
    expect(html).toContain("One-time Grant")
    expect(html).toContain("sonny@gmail.com")
    expect(html).toContain("@sonny_alerts")
    expect(html).not.toMatch(EMOJI_RE)
    expect(html).not.toMatch(/\$\d/)
  })
})
