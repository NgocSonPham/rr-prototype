"use client"

import { FacebookPreview } from "./facebook-preview"
import { InstagramPreview } from "./instagram-preview"
import { LinkedInPreview } from "./linkedin-preview"
import type { PostFormat } from "../lib/data/content-items"

/**
 * One post drawn as its platform draws it. The Content grid's cards
 * (`compact`) and the detail view use this same component, so the card is a
 * smaller copy of what the detail shows, never a different drawing.
 */

export type PostPreviewInput = {
  platform: "facebook" | "instagram" | "linkedin"
  /** The Page (Facebook), the account (Instagram) or the person (LinkedIn) it posts as. */
  name: string
  /** LinkedIn: the person's headline. */
  headline?: string
  /** Instagram: the @handle. */
  handle?: string
  avatarUrl?: string
  companyPage?: boolean
  text: string
  link?: string
  imageUrl?: string
  images?: string[]
  format?: PostFormat
  slides?: number
  publishAt?: string
  /** The planned visual: with no image yet the frame is drawn empty with this note. */
  visual?: string
  presigned?: boolean
}

export function initialsOf(name: string): string {
  return name.split(/\s+/).filter(Boolean).map((w) => w[0]!.toUpperCase()).join("").slice(0, 2)
}

/** "Work Optional" → "workoptional" for an Instagram handle when none is known. */
export function handleOf(name: string): string {
  return name.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/[^a-z0-9._]/g, "")
}

export function PostPreview({ post, compact = false }: { post: PostPreviewInput; compact?: boolean }) {
  const opt = {
    ...(post.imageUrl ? { imageUrl: post.imageUrl } : {}),
    ...(post.publishAt ? { publishAt: post.publishAt } : {}),
    ...(post.avatarUrl ? { avatarUrl: post.avatarUrl } : {}),
    ...(post.link ? { link: post.link } : {}),
    ...(post.presigned ? { presigned: true } : {}),
    placeholder: post.visual ?? "",
  }
  if (post.platform === "instagram") {
    return (
      <InstagramPreview
        compact={compact}
        post={{
          handle: post.handle || handleOf(post.name),
          initials: initialsOf(post.name),
          text: post.text,
          ...opt,
          ...(post.images ? { images: post.images } : {}),
          ...(post.format ? { format: post.format } : {}),
          ...(post.slides ? { slides: post.slides } : {}),
        }}
      />
    )
  }
  if (post.platform === "linkedin") {
    return <LinkedInPreview compact={compact} post={{ authorName: post.name, companyPage: post.companyPage, ...(post.headline ? { headline: post.headline } : {}), text: post.text, ...opt }} />
  }
  return <FacebookPreview compact={compact} post={{ pageName: post.name, pageInitials: initialsOf(post.name), text: post.text, ...opt }} />
}
