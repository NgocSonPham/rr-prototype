import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import {
  ContentItemDetailModal,
  ContentLibraryView,
  InsightsPanel,
  KanbanBoard,
  MultiFilterPopover,
  NotesIdeasView,
  PostComposerModal,
} from "./index"
import {
  ACADEMY_PROJECT_ID,
  BOOK2_PROJECT_ID,
  createSeedContentItems,
  type ContentScopeContext,
} from "../../lib/content-os"

const EMOJI_RE = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}]/u

const PROJECTS = [
  { id: BOOK2_PROJECT_ID, name: "The Ten Commandments for the AI Age" },
  { id: ACADEMY_PROJECT_ID, name: "WorkOptional Academy" },
]

function adminScope(overrides: Partial<ContentScopeContext> = {}): ContentScopeContext {
  return {
    activeProjectId: BOOK2_PROJECT_ID,
    showAllCompany: false,
    canSeeAllProjects: true,
    allowedProjectIds: [],
    ...overrides,
  }
}

function restrictedScope(
  allowed: string[],
  overrides: Partial<ContentScopeContext> = {},
): ContentScopeContext {
  return {
    activeProjectId: allowed[0] ?? null,
    showAllCompany: false,
    canSeeAllProjects: false,
    allowedProjectIds: allowed,
    ...overrides,
  }
}

let slugCounter = 0
function orgSlug(): string {
  slugCounter += 1
  return `wo-ui-${slugCounter}-${Math.random().toString(36).slice(2, 6)}`
}

function assertClean(html: string) {
  expect(html).not.toContain("$")
  expect(html).not.toMatch(EMOJI_RE)
}

describe("ContentLibraryView", () => {
  it("renders a grouped gallery with tabs, direct filters, sort popover and scope toggle for admins", () => {
    const html = renderToStaticMarkup(
      <ContentLibraryView
        orgSlug={orgSlug()}
        orgName="WorkOptional"
        scope={adminScope()}
        projects={PROJECTS}
        defaultProjectId={BOOK2_PROJECT_ID}
        defaultProjectName="The Ten Commandments for the AI Age"
      />,
    )
    expect(html).toContain('data-testid="content-library-view"')
    expect(html).toContain('data-testid="content-library-header"')
    expect(html).toContain("Content Library")
    expect(html).toContain('data-testid="content-tab-all"')
    expect(html).toContain('data-testid="content-tab-drafts"')
    expect(html).toContain('data-testid="content-tab-approval"')
    expect(html).toContain('data-testid="content-tab-scheduled"')
    expect(html).toContain('data-testid="content-tab-published"')
    expect(html).toContain("border-b-2")
    expect(html).toContain("border-primary")
    expect(html).toContain('data-testid="content-search-input"')
    expect(html).toContain('data-testid="content-campaign"')
    expect(html).toContain('data-testid="content-sort-popover-trigger"')
    expect(html).not.toContain('data-testid="content-active-filter-chips"')
    expect(html).toContain('data-testid="content-scope-project"')
    expect(html).toContain('data-testid="content-scope-all"')
    expect(html).toContain("This Project")
    expect(html).toContain('data-testid="content-new-post-btn"')
    expect(html).toContain('data-testid="content-group-card"')
    expect(html).toContain('data-testid="content-type"')
    expect(html).toContain('data-testid="content-channel-filter"')
    expect(html).not.toContain("Academy Enrollment Sprint")
    expect(html).not.toContain('data-testid="content-inspector"')
    assertClean(html)
  })

  it("hides the scope toggle and unauthorized project/company items for restricted members", () => {
    const html = renderToStaticMarkup(
      <ContentLibraryView
        orgSlug={orgSlug()}
        orgName="WorkOptional"
        scope={restrictedScope([BOOK2_PROJECT_ID])}
        projects={PROJECTS}
        defaultProjectId={BOOK2_PROJECT_ID}
        defaultProjectName="The Ten Commandments for the AI Age"
      />,
    )
    expect(html).not.toContain('data-testid="content-scope-all"')
    expect(html).not.toContain('data-testid="content-scope-project"')
    expect(html).not.toContain("This Project")
    expect(html).toContain("Book 2 V5.1 Launch")
    expect(html).not.toContain("Learn, transform, invest: January cohort notes")
    expect(html).not.toContain("Inside WOAgentOS: how the studio runs in public")
    expect(html).toContain('data-testid="content-group-card"')
    assertClean(html)
  })

  it("opens a campaign directly into the same editable split preview", () => {
    const html = renderToStaticMarkup(<ContentLibraryView orgSlug="workoptional-ai" orgName="WorkOptional.ai" scope={adminScope()} projects={PROJECTS} campaignGroup="camp-website-fanpage-sprint"/>)
    expect(html).toContain("content-inspector-preview")
    expect(html).toContain("Not scheduled")
    expect(html).not.toContain("A quieter first hour")
    expect(html).toContain("Edit with Ikigai")
    expect(html).toContain("logo-wave.png")
    expect(html).not.toMatch(/run_WF_|Full Preview|Saved in Project Assets/)
  })

  it("renders the minimal Buffer empty state", () => {
    const html = renderToStaticMarkup(
      <ContentLibraryView
        orgSlug={orgSlug()}
        orgName="WorkOptional"
        scope={adminScope()}
        projects={PROJECTS}
        initialEmpty
      />,
    )
    expect(html).toContain('data-testid="content-library-empty"')
    expect(html).toContain("No posts yet")
    expect(html).toContain("Drafts, AI outputs, and published posts appear here.")
    expect(html).toContain("New Post")
    expect(html).toContain("Notes &amp; Ideas")
    assertClean(html)
  })
})

describe("NotesIdeasView", () => {
  it("renders the Kanban board with four columns via shared KanbanBoard and compact toolbar controls", () => {
    const html = renderToStaticMarkup(
      <NotesIdeasView
        orgSlug={orgSlug()}
        scope={adminScope({ activeProjectId: null })}
        projects={PROJECTS}
        defaultProjectId={BOOK2_PROJECT_ID}
      />,
    )
    expect(html).toContain('data-testid="notes-ideas-view"')
    expect(html).toContain("Notes &amp; Ideas")
    expect(html).toContain('data-testid="notes-tab-ideas"')
    expect(html).toContain('data-testid="notes-tab-templates"')
    expect(html).toContain('data-testid="notes-tab-feeds"')
    expect(html).toContain('data-testid="notes-search-input"')
    expect(html).toContain('data-testid="notes-filter-popover-trigger"')
    expect(html).toContain('data-testid="notes-sort-popover-trigger"')
    expect(html).toContain('data-testid="notes-view-board"')
    expect(html).toContain('data-testid="notes-view-gallery"')
    expect(html).toContain("Generate Ideas")
    expect(html).toContain("New Idea")
    expect(html).toContain('data-testid="ideas-kanban"')
    expect(html).toContain('data-testid="kanban-column-unassigned"')
    expect(html).toContain('data-testid="kanban-column-todo"')
    expect(html).toContain('data-testid="kanban-column-in_progress"')
    expect(html).toContain('data-testid="kanban-column-done"')
    expect(html).toContain("Unassigned")
    expect(html).toContain("To Do")
    expect(html).toContain("In Progress")
    expect(html).toContain("Done")
    expect(html).toContain('data-testid="idea-card-idea-01"')
    expect(html).toContain("Behind-the-scenes studio tour")
    expect(html).toContain('data-testid="idea-add-unassigned"')
    expect(html).not.toContain('data-testid="notes-tag-filter"')
    assertClean(html)
  })

  it("renders Gallery mode, Templates tab and Feeds tab", () => {
    const gallery = renderToStaticMarkup(
      <NotesIdeasView
        orgSlug={orgSlug()}
        scope={adminScope({ activeProjectId: null })}
        projects={PROJECTS}
        initialView="gallery"
      />,
    )
    expect(gallery).toContain('data-testid="notes-gallery"')
    expect(gallery).toContain('data-testid="idea-card-idea-03"')
    expect(gallery).not.toContain('data-testid="ideas-kanban"')
    assertClean(gallery)

    const templates = renderToStaticMarkup(
      <NotesIdeasView
        orgSlug={orgSlug()}
        scope={adminScope({ activeProjectId: null })}
        projects={PROJECTS}
        initialTab="templates"
      />,
    )
    expect(templates).toContain('data-testid="template-card-tpl-linkedin-founder"')
    expect(templates).toContain("LinkedIn Founder Note")
    expect(templates).toContain("Use Template")
    expect(templates).toContain("Anti-Slop Copywriting")
    assertClean(templates)

    const feeds = renderToStaticMarkup(
      <NotesIdeasView
        orgSlug={orgSlug()}
        scope={adminScope({ activeProjectId: null })}
        projects={PROJECTS}
        initialTab="feeds"
      />,
    )
    expect(feeds).toContain('data-testid="feeds-list"')
    expect(feeds).toContain('data-testid="feed-row-feed-linkedin-ai-work"')
    expect(feeds).toContain("Save to Ideas")
    expect(feeds).toContain("signals today")
    assertClean(feeds)
  })

  it("renders the minimal empty state", () => {
    const html = renderToStaticMarkup(
      <NotesIdeasView
        orgSlug={orgSlug()}
        scope={adminScope({ activeProjectId: null })}
        projects={PROJECTS}
        initialEmpty
      />,
    )
    expect(html).toContain('data-testid="notes-ideas-empty"')
    expect(html).toContain("Plan your next posts")
    expect(html).toContain("Save rough notes and ideas before writing.")
    expect(html).toContain("New Idea")
    expect(html).toContain("Generate Ideas")
    assertClean(html)
  })
})

describe("InsightsPanel", () => {
  it("renders populated KPIs, channel bars, opportunities and top posts", () => {
    const html = renderToStaticMarkup(
      <InsightsPanel
        orgSlug={orgSlug()}
        scope={adminScope({ activeProjectId: null })}
        projects={PROJECTS}
        defaultProjectId={BOOK2_PROJECT_ID}
      />,
    )
    expect(html).toContain('data-testid="insights-panel"')
    expect(html).toContain('data-testid="insights-control-bar"')
    expect(html).toContain('data-testid="insights-range-7d"')
    expect(html).toContain('data-testid="insights-range-30d"')
    expect(html).toContain('data-testid="insights-range-mtd"')
    expect(html).toContain('data-testid="insights-range-last"')
    expect(html).toContain("7 Days")
    expect(html).toContain("30 Days")
    expect(html).toContain("Month to Date")
    expect(html).toContain("Last Month")
    expect(html).toContain('data-testid="insights-search-input"')
    expect(html).toContain('data-testid="insights-filter-popover-trigger"')
    expect(html).toContain('data-testid="insights-sort-popover-trigger"')
    expect(html).toContain('data-testid="insights-export-csv"')
    expect(html).not.toContain('data-testid="insights-channel-filter"')
    expect(html).not.toContain('data-testid="insights-active-filter-chips"')

    expect(html).toContain('data-testid="insights-summary"')
    expect(html).toContain('data-testid="insight-kpi-impressions"')
    expect(html).toContain("56,350")
    expect(html).toContain('data-testid="insight-kpi-likes"')
    expect(html).toContain("2,703")
    expect(html).toContain('data-testid="insight-kpi-comments"')
    expect(html).toContain("305")
    expect(html).toContain('data-testid="insight-kpi-engagement"')
    expect(html).toContain("5.3%")
    expect(html).toContain('data-testid="insights-by-channel"')
    expect(html).toContain('data-testid="insight-channel-row-facebook"')
    expect(html).toContain('data-testid="insight-channel-row-linkedin"')
    expect(html).toContain('data-testid="insights-opportunities"')
    expect(html).toContain("Scout AI")
    expect(html).toContain("Draft follow-up")
    expect(html).toContain('data-testid="insights-top-posts"')
    expect(html).toContain('data-testid="top-post-card-cnt-book2-01"')
    expect(html).toContain("Commandment Four: Design for attention, not noise")
    assertClean(html)
  })

  it("renders the Buffer-clean empty state with dash KPIs and five ghost cards", () => {
    const html = renderToStaticMarkup(
      <InsightsPanel
        orgSlug={orgSlug()}
        scope={adminScope({ activeProjectId: null })}
        projects={PROJECTS}
        initialEmpty
      />,
    )
    expect(html).toContain('data-testid="insights-empty"')
    expect(html).toContain("Turn your posts into insights")
    expect(html).toContain("Understand your performance without the guesswork.")
    expect(html).toContain("+ Connect a Channel")
    expect(html).toContain("Summary")
    expect(html).toContain("Top 5 Posts")
    expect(html).toContain("—")
    expect(html).toContain('data-testid="insight-kpi-impressions"')
    expect((html.match(/data-testid="insights-ghost-card"/g) ?? []).length).toBe(5)
    assertClean(html)
  })
})

describe("PostComposerModal", () => {
  it("renders multi-channel pills, live preview tabs, media grid and the four primary actions", () => {
    const html = renderToStaticMarkup(
      <PostComposerModal
        orgSlug={orgSlug()}
        scope={adminScope()}
        projects={PROJECTS}
        defaultProjectId={BOOK2_PROJECT_ID}
        defaultProjectName="The Ten Commandments for the AI Age"
        prefillPlatforms={["linkedin", "instagram"]}
        prefillTitle="Calm launch note"
        prefillCopy="One clear next step beats five competing banners."
        prefillMedia="/demo/workoptional/wo-campaign-06-commandment-four.jpg"
      />,
    )
    expect(html).toContain('data-testid="post-composer-modal"')
    expect(html).toContain('data-testid="composer-channels"')
    for (const platform of ["facebook", "instagram", "linkedin", "x", "youtube", "email", "website"]) {
      expect(html).toContain(`data-testid="composer-channel-${platform}"`)
      expect(html).toContain(`data-testid="platform-icon-${platform}"`)
    }
    expect(html).toContain('data-testid="composer-preview-tab-linkedin"')
    expect(html).toContain('data-testid="composer-preview-tab-instagram"')
    expect(html).toContain('data-testid="composer-preview"')
    expect(html).toContain("/demo/workoptional/logo-wave.png")
    expect(html).toContain("WorkOptional.ai")
    expect(html).toContain("Calm launch note")
    expect(html).toContain("One clear next step beats five competing banners.")
    expect(html).toContain("wo-campaign-06-commandment-four.jpg")
    expect(html).toContain("object-contain")
    expect(html).toContain("AI Assist")
    expect(html).toContain('data-testid="composer-media-grid"')
    expect(html).toContain('data-testid="composer-date-input"')
    expect(html).toContain('data-testid="composer-time-input"')
    expect(html).toContain("Cancel")
    expect(html).toContain("Save Draft")
    expect(html).toContain("Request GO")
    expect(html).toContain("Schedule")
    expect(html).toContain("Publish")
    assertClean(html)
  })

  it("supports edit mode with a single channel selection", () => {
    const item = createSeedContentItems("composer-edit")[0]!
    const html = renderToStaticMarkup(
      <PostComposerModal
        orgSlug="composer-edit"
        scope={adminScope()}
        projects={PROJECTS}
        editItem={item}
      />,
    )
    expect(html).toContain("Edit Post")
    expect(html).toContain('data-testid="composer-channel-facebook"')
    expect(html).toContain('aria-pressed="true"')
    expect(html).toContain(item.title)
    assertClean(html)
  })
})

describe("ContentItemDetailModal", () => {
  it("renders in-place live preview, origin lineage and inline actions for waiting GO items", () => {
    const item = createSeedContentItems("detail-org").find((entry) => entry.id === "cnt-book2-03")!
    const html = renderToStaticMarkup(
      <ContentItemDetailModal item={item} orgName="WorkOptional.ai" />,
    )
    expect(html).toContain('data-testid="content-item-detail-modal"')
    expect(html).toContain('data-testid="detail-preview"')
    expect(html).toContain("object-contain")
    expect(html).toContain(item.mediaUrl!)
    expect(html).toContain("Origin &amp; Context")
    expect(html).toContain("Feedback / Revision Notes")
    expect(html).toContain('data-testid="detail-edit-btn"')
    expect(html).toContain('data-testid="detail-approve-btn"')
    expect(html).toContain("Request Changes")
    expect(html).not.toContain('data-testid="detail-publish-btn"')
    assertClean(html)
  })

  it("renders published live URL lineage and two review actions for drafts", () => {
    const seed = createSeedContentItems("detail-org-2")
    const published = seed.find((entry) => entry.id === "cnt-book2-01")!
    const publishedHtml = renderToStaticMarkup(<ContentItemDetailModal item={published} />)
    expect(publishedHtml).toContain("Origin &amp; Info")
    expect(publishedHtml).toContain("View on Facebook")
    expect(publishedHtml).toContain('rel="noopener noreferrer"')
    expect(publishedHtml).toContain('data-testid="post-insights"')
    expect(publishedHtml).not.toContain('data-testid="detail-publish-btn"')
    expect(publishedHtml).toContain("facebook.com/workoptional/posts/commandment-four")
    assertClean(publishedHtml)

    const draft = seed.find((entry) => entry.id === "cnt-academy-08")!
    const draftHtml = renderToStaticMarkup(<ContentItemDetailModal item={draft} />)
    expect(draftHtml).toContain('data-testid="detail-approve-btn"')
    expect(draftHtml).toContain("Request Changes")
    expect(draftHtml).toContain("Feedback / Revision Notes")
    expect(draftHtml).toContain("Requested by")
    expect(draftHtml).not.toMatch(/Request GO|Move to Draft|detail-publish-btn|detail-schedule-btn/)
    assertClean(draftHtml)
  })
})

describe("shared primitives", () => {
  it("MultiFilterPopover renders multi-select checkboxes with active badge and reset/done", () => {
    const html = renderToStaticMarkup(
      <MultiFilterPopover
        testId="test-filter"
        defaultOpen
        activeCount={1}
        groups={[
          {
            id: "channel",
            label: "Channels",
            values: ["linkedin"],
            options: [
              { value: "facebook", label: "Facebook", count: 2 },
              { value: "linkedin", label: "LinkedIn", count: 4 },
            ],
          },
        ]}
        onChange={() => {}}
      />,
    )
    expect(html).toContain('data-testid="test-filter-trigger"')
    expect(html).toContain('data-testid="test-filter-badge"')
    expect(html).toContain('data-testid="test-filter-panel"')
    expect(html).toContain('role="checkbox"')
    expect(html).toContain('data-testid="test-filter-opt-channel-linkedin"')
    expect(html).toContain('aria-checked="true"')
    expect(html).toContain('data-testid="test-filter-opt-channel-facebook"')
    expect(html).toContain("Reset all")
    expect(html).toContain("Done")
    assertClean(html)
  })

  it("KanbanBoard renders columns, cards, optional add button and empty drop slots", () => {
    const html = renderToStaticMarkup(
      <KanbanBoard
        testId="sample-board"
        columns={[
          { id: "todo", label: "To Do", count: 1, onAdd: () => {}, addLabel: "Add task" },
          { id: "done", label: "Done", footer: <button type="button">Add idea</button> },
        ]}
        cards={[{ id: "card-1", columnId: "todo", content: <span>Card one</span> }]}
        onMoveCard={() => {}}
      />,
    )
    expect(html).toContain('data-testid="sample-board"')
    expect(html).toContain('data-testid="kanban-column-todo"')
    expect(html).toContain('data-testid="kanban-card-card-1"')
    expect(html).toContain("Card one")
    expect(html).toContain('data-testid="kanban-add-todo"')
    expect(html).toContain('data-testid="kanban-empty-done"')
    expect(html).toContain("Drop here")
    expect(html).toContain("Add idea")
    expect(html).toContain("overflow-x-auto")
    assertClean(html)
  })
})
