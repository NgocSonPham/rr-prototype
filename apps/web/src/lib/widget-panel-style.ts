// Settings › Look › Chat panel: the chat panel's background, border, font and
// shadow (chat_widgets.panel_style). Missing keys keep the standard look.

export type PanelStyle = { background?: string; border?: string; font?: string; shadow?: false; avatarStrokeWidth?: number; avatarStrokeColor?: string }

const HEX = /^#[0-9a-f]{6}$/i
export const PANEL_FONTS = ["Lora", "Inter", "Roboto", "Open Sans", "Noto Sans"]

/** Use the visitor loader's stack for both Settings previews. */
export function panelPreviewFont(name: string) {
  if (!PANEL_FONTS.includes(name)) return null
  return {
    family: `"${name}", "Be Vietnam Pro", Inter, system-ui, sans-serif`,
    href: `https://fonts.googleapis.com/css2?family=${name.replaceAll(" ", "+")}:ital,wght@0,400;0,600;1,400&display=swap`,
  }
}

/** Settings must retain unsupported names on unrelated saves. Visitors get only supported fonts. */
export function panelStyleOf(value: unknown, target: "widget" | "settings" = "widget"): PanelStyle | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null
  const saved = value as Record<string, unknown>
  const style: PanelStyle = {}
  if (typeof saved.background === "string" && HEX.test(saved.background)) style.background = saved.background
  if (typeof saved.border === "string" && HEX.test(saved.border)) style.border = saved.border
  if (typeof saved.font === "string" && saved.font) {
    if (target === "settings") style.font = saved.font
    else if (PANEL_FONTS.includes(saved.font.trim())) style.font = saved.font.trim()
  }
  if (saved.shadow === false) style.shadow = false
  if (typeof saved.avatarStrokeWidth === "number" && Number.isInteger(saved.avatarStrokeWidth) && saved.avatarStrokeWidth >= 0 && saved.avatarStrokeWidth <= 4) style.avatarStrokeWidth = saved.avatarStrokeWidth
  if (typeof saved.avatarStrokeColor === "string" && HEX.test(saved.avatarStrokeColor)) style.avatarStrokeColor = saved.avatarStrokeColor
  return Object.keys(style).length ? style : null
}
