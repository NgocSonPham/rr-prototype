const PLAIN_FAMILY = /^[A-Za-z0-9 -]+$/
const MONO_FAMILY = /mono|courier|code|consolas|menlo|monospace/i
const SANS_FAMILY =
  /sans|inter|helvetica|arial|roboto|grotesk|gothic|humanist|futura|avenir|system/i
const SERIF_FAMILY =
  /serif|georgia|times|garamond|playfair|merriweather|lora|cormorant|bodoni|didot|palatino|baskerville|caslon|cambria|constantia|slab|roman/i

export function posterFont(font?: string | null): string {
  if (typeof font !== "string" || !PLAIN_FAMILY.test(font)) {
    return "Georgia, serif"
  }
  const name = font.trim().replace(/\s+/g, " ")
  if (!name || name.length > 100 || !/[A-Za-z0-9]/.test(name)) {
    return "Georgia, serif"
  }
  let fallback = "system-ui, sans-serif"
  if (MONO_FAMILY.test(name)) {
    fallback = "ui-monospace, monospace"
  } else if (SANS_FAMILY.test(name)) {
    fallback = "system-ui, sans-serif"
  } else if (SERIF_FAMILY.test(name)) {
    fallback = "Georgia, serif"
  }
  return `"${name}", ${fallback}`
}

export function googleFamily(value: string) {
  let name = value.trim()
  if (name.startsWith("https://fonts.google.com/specimen/")) {
    const path = new URL(name).pathname.split("/")[2]
    name = decodeURIComponent(path).replaceAll("+", " ")
  }
  name = name.replace(/ +/g, " ")
  if (!/^[A-Za-z0-9][A-Za-z0-9 -]{0,79}$/.test(name))
    throw Error("Enter a Google Fonts family name or specimen link.")
  return name
}
