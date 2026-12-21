// An assistant's face, the same on every screen (header, nav, switcher,
// Conversations, leads) and in its website chat: the picture uploaded in
// Website › Look (chat_widgets.avatar_url), else its initial on the chat's
// color. An assistant with several websites uses its first website that has a
// picture (oldest first) and its first website's color; one with no website
// shows its initial on a color picked from its id. Pure, so it is unit-tested
// (agent-avatar.test.ts).

import { PROJECT_COLORS } from "./project-logo"

/** The look fields of one of the assistant's websites (chat_widgets.avatar_url, accent). */
export type AvatarSite = { avatarUrl?: string | null; accent?: string | null }

/** What the directory keeps for each assistant: its picture and color, from its websites. */
export type AgentLook = { avatarUrl: string | null; accent: string | null }

export type AgentFace =
  | { kind: "image"; src: string; initial: string; background: string; ink: string }
  | { kind: "initial"; initial: string; background: string; ink: string }

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i
const UPLOADED = /^data:image\/(?:png|jpeg|webp|svg\+xml);base64,[A-Za-z0-9+/]+={0,2}$/i

/** A picture the app may draw: an uploaded image (data URL) or an http(s) address. */
export function avatarSource(value: string | null | undefined): string | null {
  const text = value?.trim()
  if (!text) return null
  if (UPLOADED.test(text)) return text
  try {
    const url = new URL(text)
    return (url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password ? url.href : null
  } catch {
    return null
  }
}

/** The assistant's picture and color from its websites, oldest first. */
export function agentLook(sites: readonly AvatarSite[]): AgentLook {
  const avatarUrl = sites.map((site) => avatarSource(site.avatarUrl)).find(Boolean) ?? null
  const accent = sites.find((site) => HEX.test(site.accent ?? ""))?.accent ?? null
  return { avatarUrl, accent }
}

/** The same color for the same assistant when it has no website color. */
export function agentColor(key: string): string {
  let hash = 0
  for (const char of key) hash = (hash * 31 + char.codePointAt(0)!) >>> 0
  return PROJECT_COLORS[hash % PROJECT_COLORS.length]
}

/** Black or white text on the color, the same rule the website chat uses. */
export function inkOn(color: string): "#000" | "#fff" {
  const hex = color.length === 4 ? color.slice(1).replace(/./g, (d) => d + d) : color.slice(1)
  const channel = (i: number) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  }
  const lum = 0.2126 * channel(0) + 0.7152 * channel(2) + 0.0722 * channel(4)
  return lum >= 0.179 ? "#000" : "#fff"
}

/** "Coco" → C, "  émile" → É, "" → A. */
export function agentInitial(name: string): string {
  return Array.from(name.trim())[0]?.toUpperCase() ?? "A"
}

/** Picture if the assistant has one, else its initial on its color. */
export function agentFace({ id, name, avatarUrl, accent }: { id?: string; name: string } & Partial<AgentLook>): AgentFace {
  const background = accent && HEX.test(accent) ? accent : agentColor(id || name)
  const base = { initial: agentInitial(name), background, ink: inkOn(background) }
  const src = avatarSource(avatarUrl)
  return src ? { kind: "image", src, ...base } : { kind: "initial", ...base }
}
