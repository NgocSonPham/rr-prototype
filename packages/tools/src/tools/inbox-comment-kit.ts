// `inbox.comment_kit`: Meta's API cannot comment in Facebook groups, and
// logging in with a bot breaks Facebook's terms and puts the page at risk. So
// on days without a post, Coco finds public group posts where the page can
// genuinely help, drafts a comment for each, and hands Sonny ONE Inbox item to
// post by hand as the page. The tool refuses drafts that would read as spam:
// links, asking people to follow or message the page, the same text twice.

import { ToolError } from "../errors.ts"
import type { Tool } from "../types.ts"
import { overlap } from "./inbox-share-kit.ts"

export type CommentDraft = {
  /** The group post's link (facebook.com/groups/.../posts/... or permalink). */
  url: string
  group: string
  /** What the post says, quoted or summarised, so Sonny sees the context. */
  post: string
  /** The comment to post as the page, in the post's language. */
  comment: string
  /** Why this post: fit and what the comment adds. */
  why?: string
  /** The thread's register the comment copies: how people address each other, length, slang. */
  tone?: string
}

/** A group worth joining before the page can comment there. */
export type GroupToJoin = { name: string; url: string; why?: string }

export const MAX_COMMENTS = 8
const str = (value: unknown): string => (typeof value === "string" ? value.trim() : "")

/** A comment that sells or redirects instead of helping. Returns why, or "". */
export function spamReason(comment: string): string {
  if (/https?:\/\/|www\.|\.com\b|\.vn\b|fb\.me|m\.me/i.test(comment)) return "it has a link"
  if (/(theo dõi|follow|like|ghé|qua) (page|trang)|inbox (mình|page|em|tôi)|nhắn (tin )?(cho )?(page|trang|mình)|ib (mình|page)|xem thêm (ở|tại) (page|trang)/i.test(comment)) {
    return "it asks people to follow or message the page"
  }
  if (comment.length < 25) return "it is too short to help anyone"
  return ""
}

/**
 * Tells that a comment was written by a machine, not a group member: dashes
 * and lists, stock empathy and sign-offs, essay length. Returns why, or "".
 */
export function aiTell(comment: string): string {
  if (/[—–]/.test(comment)) return "it uses a long dash, which group members do not type"
  if (/^\s*([-*•]|\d+[.)])\s/m.test(comment)) return "it is a list; people in a thread write a few plain sentences"
  if (/\*\*|#/.test(comment)) return "it has markdown"
  if (comment.length > 450) return "it is too long for a comment; say one thing"
  if (/mình (hoàn toàn )?hiểu (cảm giác|nỗi lòng)|hoàn toàn (có thể )?hiểu|hy vọng (điều này|chia sẻ này|thông tin này)|chúc bạn (sớm )?vượt qua|bạn không (hề )?đơn độc|hãy nhớ rằng|điều quan trọng (nhất )?là|thật sự rất (khó khăn|đáng)|đừng ngần ngại/i.test(comment)) {
    return "it uses a stock line people recognise as AI; say it the way a member of this group would"
  }
  return ""
}

export function commentKitProblems(drafts: readonly CommentDraft[]): string[] {
  const problems: string[] = []
  drafts.forEach((d, i) => {
    if (!/facebook\.com\/groups\/[^/]+\/(posts|permalink)\/\d+/i.test(d.url)) {
      problems.push(`comment ${i + 1}: url must be a group post link (facebook.com/groups/<group>/posts/<id> or /permalink/<id>)`)
    }
    const reason = spamReason(d.comment)
    if (reason) problems.push(`comment ${i + 1} reads as spam because ${reason}: help the poster, nothing else`)
    const tell = aiTell(d.comment)
    if (tell) problems.push(`comment ${i + 1} reads as AI because ${tell}`)
    for (let j = i + 1; j < drafts.length; j += 1) {
      if (overlap(d.comment, drafts[j]!.comment) > 0.5) problems.push(`comments ${i + 1} and ${j + 1} are nearly the same: answer each post on its own`)
    }
  })
  if (drafts.length > MAX_COMMENTS) problems.push(`at most ${MAX_COMMENTS} comments a day: keep the best`)
  return problems
}

export function renderCommentKit(drafts: readonly CommentDraft[], join: readonly GroupToJoin[] = []): string {
  const intro =
    "Comment by hand, as the page (switch to the page in the group first). Skip any you would not say yourself. Facebook does not let apps join groups or comment in them."
  const joinSection = join.length
    ? `## Groups to join (as the page, by hand)\n${join.map((g) => `- ${g.name}: ${g.url}${g.why ? ` · ${g.why}` : ""}`).join("\n")}`
    : ""
  return [
    intro,
    ...drafts.map((d, i) =>
      [`## ${i + 1}. ${d.group}`, d.url, `> ${d.post.replace(/\n+/g, " ")}`, d.why ? `> Why: ${d.why}` : "", d.tone ? `> Tone: ${d.tone}` : "", "", d.comment]
        .filter((line, n) => line !== "" || n === 5)
        .join("\n"),
    ),
    joinSection,
  ]
    .filter(Boolean)
    .join("\n\n---\n\n")
}

function parseJoin(input: unknown): GroupToJoin[] {
  const raw = (input as Record<string, unknown>).join
  if (!Array.isArray(raw)) return []
  return raw.flatMap((entry) => {
    const item = (typeof entry === "object" && entry !== null ? entry : {}) as Record<string, unknown>
    return str(item.name) && /facebook\.com\/groups\//i.test(str(item.url)) ? [{ name: str(item.name), url: str(item.url), ...(str(item.why) ? { why: str(item.why) } : {}) }] : []
  })
}

export const inboxCommentKit: Tool = {
  name: "inbox.comment_kit",
  description:
    'Create ONE Inbox item "Comment kit: N group posts" for Sonny to post by hand as the page: each public group post (link, group, what it says, why) with a helpful comment in its language. Refused when a comment has a link, asks people to follow or message the page, or repeats another; at most 8.',
  effect: "write",
  input_schema: {
    type: "object",
    properties: {
      comments: {
        type: "array",
        description: "The group posts to comment on, best first.",
        items: {
          type: "object",
          properties: {
            url: { type: "string", description: "The group post link." },
            group: { type: "string", description: "The group's name." },
            post: { type: "string", description: "What the post says (a short quote)." },
            comment: { type: "string", description: "The comment, in the post's language, that helps the poster." },
            why: { type: "string", description: "Why this post and what the comment adds." },
            tone: { type: "string", description: "The thread's register you copied: how people address each other (mình/bạn, c/e, ông/tui), length, slang." },
          },
          required: ["url", "group", "post", "comment"],
          additionalProperties: false,
        },
      },
    join: {
        type: "array",
        description: "New groups worth joining (public, active, on topic), for Sonny to join as the page.",
        items: {
          type: "object",
          properties: { name: { type: "string" }, url: { type: "string" }, why: { type: "string" } },
          required: ["name", "url"],
          additionalProperties: false,
        },
      },
    },
    required: ["comments"],
    additionalProperties: false,
  },
  async run(input, ctx) {
    const raw = (typeof input === "object" && input !== null ? (input as Record<string, unknown>).comments : undefined)
    if (!Array.isArray(raw) || raw.length === 0) throw new ToolError("invalid_input", '"comments" must be a non-empty list.')
    const drafts: CommentDraft[] = raw.map((entry, index) => {
      const item = (typeof entry === "object" && entry !== null ? entry : {}) as Record<string, unknown>
      for (const field of ["url", "group", "post", "comment"]) {
        if (!str(item[field])) throw new ToolError("invalid_input", `comments[${index}].${field} must be a non-empty string.`)
      }
      return { url: str(item.url), group: str(item.group), post: str(item.post), comment: str(item.comment), ...(str(item.why) ? { why: str(item.why) } : {}), ...(str(item.tone) ? { tone: str(item.tone) } : {}) }
    })
    const problems = commentKitProblems(drafts)
    if (problems.length > 0) throw new ToolError("invalid_input", `Comment kit not created: ${problems.join("; ")}.`)
    if (!ctx.inbox) throw new ToolError("not_connected", "The Inbox is not connected in this turn, so the comment kit was not created.")
    const title = `Comment kit: ${drafts.length} group post${drafts.length === 1 ? "" : "s"}`
    const { id } = await ctx.inbox.create({
      title,
      detail: renderCommentKit(drafts, parseJoin(input)),
      campaignId: ctx.campaignId ?? null,
      taskId: ctx.taskId ?? null,
      agentId: ctx.agentId ?? null,
    })
    return { status: "created", inbox_id: id, title }
  },
}
