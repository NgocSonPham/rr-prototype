"use client"

// The brand's name and tagline for the chrome and the post previews, read once
// from the brand kit (shared by every caller). A brand built from zero shows
// its own name instead of the demo's.

import * as React from "react"
import { loadBrandKit } from "./brand-kit"
import { IS_MOCK } from "./client"

export type BrandIdentityView = { name: string; initials: string; tagline: string; handle: string }

export const FALLBACK_BRAND: BrandIdentityView = { name: "WorkOptional", initials: "WO", tagline: "#10Cs · The Ten Commandments of Investing", handle: "workoptional.ai" }

/** Live mode before the brand kit loads, or when it cannot be read: no demo name. */
export const LOADING_BRAND: BrandIdentityView = { name: "", initials: "", tagline: "", handle: "" }

/** A workspace whose brand kit has no name yet (a page built from zero). */
export const NEW_BRAND: BrandIdentityView = { name: "New brand", initials: "NB", tagline: "", handle: "newbrand" }

/** "AI Thật" → "AT"; empty → "". */
export function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0]!.toUpperCase())
    .join("")
    .slice(0, 2)
}

/** The identity to show; the fallback until a brand kit has a name. */
export function identityFrom(profile: { identity: { name: string; tagline: string; website: string } } | null): BrandIdentityView {
  if (!profile) return FALLBACK_BRAND
  const name = profile.identity.name.trim()
  if (!name) return NEW_BRAND
  const website = profile!.identity.website.replace(/^https?:\/\//, "").replace(/\/$/, "")
  return {
    name,
    initials: initialsOf(name),
    tagline: profile!.identity.tagline,
    handle: website || name.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/[^a-z0-9]+/g, ""),
  }
}

let cached: Promise<BrandIdentityView> | null = null

/** The demo brand only in mock mode; live shows nothing until the kit loads. */
const fallback = IS_MOCK ? FALLBACK_BRAND : LOADING_BRAND

export function useBrandIdentity(): BrandIdentityView {
  const [identity, setIdentity] = React.useState<BrandIdentityView>(fallback)
  React.useEffect(() => {
    let live = true
    cached ??= loadBrandKit().then(identityFrom).catch(() => fallback)
    void cached.then((value) => live && setIdentity(value))
    return () => {
      live = false
    }
  }, [])
  return identity
}
