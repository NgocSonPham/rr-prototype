import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vitest"

vi.mock("@/lib/auth", () => ({ useSession: () => ({ user: null }) }))
vi.mock("@/lib/data/client", () => ({ getClient: () => null }))
vi.mock("@/lib/rr06", () => ({ RR06_ENABLED: true, RR06_FILES: false }))
vi.mock("@/lib/rr06-files/client", () => ({ assistantFiles: vi.fn() }))
vi.mock("@/lib/utils", () => import("../../lib/utils"))
vi.mock("./profile", () => ({ Welcome: () => null, ProfileDialog: () => null }))
vi.mock("./attachments6", () => ({
  useFiles: () => ({
    list: { outputs: [], inputs: [], versions: [], bindings: [] },
    refs: [],
    uploading: false,
    clear: () => {},
    attach: () => {},
    controls: null,
    tray: null,
    alerts: null,
    uploadMany: () => {},
  }),
}))
vi.mock("./artifacts6", () => ({ Artifacts: () => null }))

import {
  AssistantAuthorButton,
  AssistantAuthorIdentity,
  PendingAssistantTurn,
  SpecialistTurn,
} from "./conversation"
import { RichText } from "./rich6"
import { ChatSystemJoin } from "../chat/ChatSystemJoin"
import { decodeMultiAgentAnswer, encodeMultiAgentAnswer } from "../chat/multi-agent-utils"

describe("AssistantAuthorButton", () => {
  it("renders Portrait avatar and assistant name as a clickable profile button and triggers edit(true)", () => {
    const edit = vi.fn()
    const onEdit = () => edit(true)
    const element = AssistantAuthorButton({ avatar: 0, name: "Pin", onEdit })

    const html = renderToStaticMarkup(<AssistantAuthorButton avatar={0} name="Pin" onEdit={onEdit} />)
    expect(html).toContain('class="rr6-author-btn"')
    expect(html).toContain('aria-label="Edit Pin profile"')
    expect(html).toContain('title="Edit Pin profile &amp; settings"')
    expect(html).toContain('class="bot"')
    expect(html).toContain(">Pin</strong>")

    element.props.onClick()
    expect(edit).toHaveBeenCalledTimes(1)
    expect(edit).toHaveBeenCalledWith(true)
  })
})

describe("Multi-agent SpecialistTurn & ChatSystemJoin rendering", () => {
  it("renders ChatSystemJoin + each specialist turn with SVG mascot, role pill, and hover Copy button", () => {
    const encoded = encodeMultiAgentAnswer("Pin wraps up next steps.", [
      {
        id: "inky",
        name: "Inky",
        role: "Drafts posts, emails, pages",
        answer: "Use a crisp **WorkOptional** opening hook.",
      },
      {
        id: "ollie",
        name: "Ollie",
        role: "Keeps plans, files and deadlines moving",
        answer: "Lock Tuesday 9am for the launch thread.",
      },
    ])
    const decoded = decodeMultiAgentAnswer(encoded)

    const html = renderToStaticMarkup(
      <div>
        <ChatSystemJoin
          agents={decoded.contributions.map((c) => ({ id: c.id, name: c.name }))}
          text={`+ ${decoded.contributions.map((c) => c.name).join(", ")} joined this turn`}
        />
        {decoded.contributions.map((c) => (
          <SpecialistTurn
            key={c.id}
            contribution={c}
            copied={false}
            expanded={false}
            onCopy={() => {}}
            onToggleExpand={() => {}}
          />
        ))}
      </div>,
    )

    expect(html).toContain("+ Inky, Ollie joined this turn")
    expect(html).toContain('data-specialist="inky"')
    expect(html).toContain('data-specialist="ollie"')
    expect(html).toContain("<svg")
    expect(html).toContain("Drafts posts, emails, pages")
    expect(html).toContain("Keeps plans, files and deadlines moving")
    expect(html).toContain("WorkOptional")
    expect(html).toContain('aria-label="Copy Inky&#x27;s reply"')
    expect(html).not.toContain("<!--rr:agents:v1:")
  })
})

describe("Direct single-specialist turn rendering", () => {
  it("renders the specialist mascot + answer directly with no Pin header or bubble", () => {
    const encoded = encodeMultiAgentAnswer("", [
      {
        id: "scout",
        name: "Scout",
        role: "Analyst & Optimizer",
        answer: "9/12 is **75%** — strong engagement.",
      },
    ])
    const decoded = decodeMultiAgentAnswer(encoded)
    expect(decoded.summary).toBe("")
    expect(decoded.contributions).toHaveLength(1)
    const contribution = decoded.contributions[0]

    const html = renderToStaticMarkup(
      <article
        className="rr-chat-turn rr6-msg-assistant msg rr6-msg-specialist"
        data-specialist={contribution.id}
      >
        <div className="rr6-by by">
          <AssistantAuthorIdentity
            contribution={contribution}
            avatar={0}
            name="Pin"
            onEdit={() => {}}
          />
        </div>
        <div className="rr6-md-wrap md">
          <RichText text={contribution.answer} />
        </div>
      </article>,
    )

    expect(html).toContain('data-specialist="scout"')
    expect(html).toContain("<svg")
    expect(html).toContain(">Scout</strong>")
    expect(html).toContain("Analyst &amp; Optimizer")
    expect(html).toContain("75%")
    // No Pin author button / bubble underneath
    expect(html).not.toContain("rr6-author-btn")
    expect(html).not.toContain(">Pin<")
    expect(html).not.toContain("<!--rr:agents:v1:")
  })

  it("shows Scout avatar and 'Scout is responding…' in optimistic pending state", () => {
    const scout = { id: "scout", name: "Scout", role: "Analyst & Optimizer" }
    const html = renderToStaticMarkup(
      <PendingAssistantTurn
        mentionAgents={[scout]}
        avatar={0}
        name="Pin"
        onEdit={() => {}}
        showBackgroundMove
        backgroundMoveDisabled={false}
        onMoveToBackground={() => {}}
      />,
    )

    expect(html).toContain('data-specialist="scout"')
    expect(html).toContain("<svg")
    expect(html).toContain(">Scout</strong>")
    expect(html).toContain("Scout is responding…")
    expect(html).not.toContain("rr6-author-btn")
    expect(html).not.toContain("are collaborating…")
    expect(html).not.toContain(">Pin<")
  })

  it("keeps Pin header and Thinking… for a normal 0-mention pending turn", () => {
    const html = renderToStaticMarkup(
      <PendingAssistantTurn
        mentionAgents={[]}
        avatar={0}
        name="Pin"
        onEdit={() => {}}
        showBackgroundMove={false}
        backgroundMoveDisabled={false}
        onMoveToBackground={() => {}}
      />,
    )

    expect(html).toContain("rr6-author-btn")
    expect(html).toContain(">Pin</strong>")
    expect(html).toContain("Thinking…")
  })

  it("keeps the multi-agent collaborating status for 2+ mentions", () => {
    const agents = [
      { id: "inky", name: "Inky", role: "Content & Web Creator" },
      { id: "ollie", name: "Ollie", role: "Brand Keeper" },
    ]
    const html = renderToStaticMarkup(
      <PendingAssistantTurn
        mentionAgents={agents}
        avatar={0}
        name="Pin"
        onEdit={() => {}}
        showBackgroundMove={false}
        backgroundMoveDisabled={false}
        onMoveToBackground={() => {}}
      />,
    )

    expect(html).toContain("Inky, Ollie &amp; Pin are collaborating…")
    expect(html).toContain("rr6-author-btn")
  })
})
