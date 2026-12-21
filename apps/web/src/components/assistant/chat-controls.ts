export function memoryAdditions(draft: readonly string[], incoming: readonly string[]): string[] {
  const seen = new Set(draft.map((entry) => entry.trim()))
  const additions: string[] = []

  for (const entry of incoming) {
    const trimmed = entry.trim()
    if (!trimmed || seen.has(trimmed)) continue

    seen.add(trimmed)
    additions.push(trimmed)
  }

  return additions
}

const GUTTER = 8
const MENU_WIDTH = 254
const MENU_GAP = 7
const MENU_MAX_HEIGHT = 288

export function menuPosition(
  anchor: { left: number },
  composer: { top: number },
  width: number,
  height: number,
): { left: number; width: number; bottom: number; maxHeight: number } {
  const menuWidth = Math.max(0, Math.min(MENU_WIDTH, width - GUTTER * 2))
  const maxLeft = Math.max(GUTTER, width - GUTTER - menuWidth)
  const left = Math.min(Math.max(anchor.left, GUTTER), maxLeft)
  const bottom = height - composer.top + MENU_GAP
  const availableAboveComposer = composer.top - MENU_GAP - GUTTER
  const maxHeight = Math.max(0, Math.min(MENU_MAX_HEIGHT, availableAboveComposer))

  return { left, width: menuWidth, bottom, maxHeight }
}
