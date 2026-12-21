// `approvals.create` (#95): Bea sends a finished post to Sonny's approval
// queue. The tool never publishes anything itself: it asks the Inbox adapter
// for one approval card, and the publish tool runs only after a human approves
// (the same path a publish tool call from an agent turn takes, #31).

import { requireString, ToolError } from "../errors.ts"
import type { Tool } from "../types.ts"

/** The publish tool behind each channel. */
const PUBLISH_TOOLS: Record<string, { tool: string; label: string }> = {
  facebook: { tool: "facebook.page.post", label: "Facebook" },
  instagram: { tool: "instagram.publish", label: "Instagram" },
  linkedin: { tool: "linkedin.profile.post", label: "LinkedIn" },
}

function preview(text: string, max = 120): string {
  const flat = text.replace(/\s+/g, " ").trim()
  return flat.length <= max ? flat : `${flat.slice(0, max - 1)}…`
}

/** Send a post to the human's approval queue instead of publishing it. */
export const approvalsCreate: Tool = {
  name: "approvals.create",
  description:
    "Send a finished post to Sonny's approval queue with the publish tool it needs. Nothing is published until he approves it there.",
  effect: "write",
  input_schema: {
    type: "object",
    properties: {
      channel: {
        type: "string",
        enum: ["facebook", "instagram", "linkedin"],
        description: "The channel the post will be published to.",
      },
      text: { type: "string", description: "The exact copy of the post, ready to publish." },
      title: { type: "string", description: "A short title for the approval card." },
      content_item_id: {
        type: "string",
        description: "The content_items row that holds this post, when it exists.",
      },
      image_url: {
        type: "string",
        description: "A public image URL. Instagram needs one; LinkedIn uploads it with the post; Facebook ignores it.",
      },
    },
    required: ["channel", "text"],
    additionalProperties: false,
  },
  async run(input, ctx) {
    if (typeof input !== "object" || input === null) {
      throw new ToolError("invalid_input", "approvals.create needs an object with channel and text.")
    }
    const record = input as Record<string, unknown>
    const channel = requireString(record, "channel").toLowerCase()
    const target = PUBLISH_TOOLS[channel]
    if (!target) {
      throw new ToolError("invalid_input", 'approvals.create runs on "facebook", "instagram" or "linkedin".')
    }
    const text = requireString(record, "text")
    const imageUrl =
      typeof record.image_url === "string" && record.image_url.trim() !== ""
        ? record.image_url.trim()
        : undefined
    if (channel === "instagram" && imageUrl === undefined) {
      throw new ToolError("invalid_input", "Instagram needs a public image_url to publish.")
    }
    if (!ctx.approvals) {
      throw new ToolError(
        "not_connected",
        "The approval queue is not connected in this turn, so this post was not queued.",
      )
    }

    const title = typeof record.title === "string" && record.title.trim() !== "" ? record.title.trim() : ""
    const contentItemId =
      typeof record.content_item_id === "string" && record.content_item_id.trim() !== ""
        ? record.content_item_id.trim()
        : null
    const detail = `Publish "${preview(text)}" to ${target.label}${title === "" ? "" : ` · ${title}`}.`

    const { id } = await ctx.approvals.create({
      title: `Approve ${target.tool}`,
      detail,
      tool: target.tool,
      input: {
        text,
        channel,
        ...(imageUrl === undefined ? {} : channel === "linkedin" ? { image_url: imageUrl } : { imageUrl }),
        ...(contentItemId === null ? {} : { content_item_id: contentItemId }),
      },
      contentItemId,
    })

    return {
      status: "waiting_for_approval",
      approval_id: id,
      channel,
      tool: target.tool,
    }
  },
}
