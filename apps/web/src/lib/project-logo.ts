// A project's mark when it has no logo image: its initials on a color picked
// from its name, so the same project looks the same everywhere. Pure, so it
// is unit-tested (project-logo.test.ts).

/** Calm colors that read well with white initials. */
export const PROJECT_COLORS = ["#2563eb", "#0f766e", "#7c3aed", "#c2410c", "#be185d", "#4d7c0f", "#0e7490", "#b45309"] as const

/** "Sunrise Bakery" → "SB", "workoptional" → "W", "" → "P". */
export function projectInitials(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((word) => [...word][0]!.toUpperCase()).join("") || "P"
}

/** The same color for the same name, on every screen and every visit. */
export function projectColor(name: string): string {
  let hash = 0
  for (const char of name.trim().toLowerCase()) hash = (hash * 31 + char.codePointAt(0)!) >>> 0
  return PROJECT_COLORS[hash % PROJECT_COLORS.length]
}

export const PROJECT_LOGO_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"]
export const PROJECT_LOGO_MAX_BYTES = 2 * 1024 * 1024

/** Why a file cannot be the project logo, or null when it can. */
export function projectLogoError(file: { type: string; size: number }): string | null {
  if (!PROJECT_LOGO_TYPES.includes(file.type)) return "Use a PNG, JPG, WebP or GIF image."
  if (file.size > PROJECT_LOGO_MAX_BYTES) return "Use an image smaller than 2 MB."
  return null
}
