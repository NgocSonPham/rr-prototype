"use client"

import * as React from "react"
import { useSession } from "./auth"
import { assetRequest } from "./data/assets"
import { IS_MOCK } from "./data/client"
import { IS_RELEASE } from "./release"
import type { Company } from "./entry-path"

export type CompanyBrandMark = {
  logoUrl: string | null
  color: string | null
  coverUrl: string | null
}

type CacheEntry = {
  value: CompanyBrandMark
  expiresAt: number
}

const UUID_RE = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const TTL_MS = 45 * 60 * 1000
const EMPTY_SNAPSHOT: Record<string, CompanyBrandMark> = Object.freeze({})

const cache = new Map<string, CacheEntry>()
const inflight = new Map<string, Promise<CompanyBrandMark>>()
const listeners = new Set<() => void>()
let version = 0

function cacheKey(userId: string, orgId: string): string {
  return `${userId}:${orgId}`
}

function notify() {
  version += 1
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function getVersion() {
  return version
}

function isUuid(id: string | undefined): id is string {
  return typeof id === "string" && UUID_RE.test(id)
}

export function getCachedCompanyBrandMark(userId: string, orgId: string): CompanyBrandMark | null {
  const entry = cache.get(cacheKey(userId, orgId))
  if (!entry) return null
  if (Date.now() > entry.expiresAt) {
    cache.delete(cacheKey(userId, orgId))
    return null
  }
  return entry.value
}

const DEMO_BRAND_MARK: CompanyBrandMark = {
  logoUrl: "/demo/workoptional/logo-wave.png",
  color: "#E11D48",
  coverUrl: "/demo/workoptional/book2-moonlit-launch.jpg",
}

export function loadCompanyBrandMark(userId: string, orgId: string): Promise<CompanyBrandMark> {
  if (IS_MOCK) return Promise.resolve(DEMO_BRAND_MARK)
  if (IS_RELEASE || !isUuid(userId) || !isUuid(orgId)) {
    return Promise.resolve({ logoUrl: null, color: null, coverUrl: null })
  }
  const key = cacheKey(userId, orgId)
  const existing = getCachedCompanyBrandMark(userId, orgId)
  if (existing) return Promise.resolve(existing)
  const pending = inflight.get(key)
  if (pending) return pending

  const promise = assetRequest<{
    logoUrl?: string | null
    color?: string | null
    coverUrl?: string | null
  }>(
    { user: userId, company: orgId, project: null, library: "company" },
    "brandMark",
  )
    .then((res) => {
      const mark: CompanyBrandMark = {
        logoUrl: typeof res.logoUrl === "string" && res.logoUrl.trim() ? res.logoUrl.trim() : null,
        color: typeof res.color === "string" && res.color.trim() ? res.color.trim() : null,
        coverUrl: typeof res.coverUrl === "string" && res.coverUrl.trim() ? res.coverUrl.trim() : null,
      }
      cache.set(key, { value: mark, expiresAt: Date.now() + TTL_MS })
      notify()
      return mark
    })
    .catch(() => {
      const empty: CompanyBrandMark = { logoUrl: null, color: null, coverUrl: null }
      // Short negative-cache TTL so transient network issues recover quickly without hammering /api/assets.
      cache.set(key, { value: empty, expiresAt: Date.now() + 30_000 })
      return empty
    })
    .finally(() => {
      if (inflight.get(key) === promise) inflight.delete(key)
    })

  inflight.set(key, promise)
  return promise
}

/**
 * Clears cached Company Brand Kit marks for an organization (e.g. right after
 * saving the Company Brand Kit) so topbar CompanyMark instances re-fetch immediately.
 */
export function invalidateCompanyBrandMark(orgId: string) {
  let removed = false
  for (const key of [...cache.keys()]) {
    if (key.endsWith(`:${orgId}`)) {
      cache.delete(key)
      removed = true
    }
  }
  for (const key of [...inflight.keys()]) {
    if (key.endsWith(`:${orgId}`)) {
      inflight.delete(key)
      removed = true
    }
  }
  if (removed || listeners.size > 0) notify()
}

export function resetCompanyBrandMarkCacheForTest() {
  cache.clear()
  inflight.clear()
  notify()
}

/**
 * Resolves Company Brand Kit logos & primary brand colors for the provided companies
 * and stays subscribed to live Brand Kit saves.
 */
export function useCompanyBrandMarks(
  orgs: readonly Pick<Company, "id" | "logoUrl" | "color">[],
): Record<string, CompanyBrandMark> {
  const session = useSession()
  const userId = session.user?.id
  const storeVersion = React.useSyncExternalStore(subscribe, getVersion, () => 0)
  const orgIdsKey = orgs.map((org) => org.id).join(",")

  React.useEffect(() => {
    if (IS_MOCK || IS_RELEASE || !isUuid(userId) || !orgIdsKey) return
    const ids = orgIdsKey.split(",").filter((id) => isUuid(id))
    for (const orgId of ids) {
      if (!getCachedCompanyBrandMark(userId, orgId)) {
        void loadCompanyBrandMark(userId, orgId)
      }
    }
  }, [userId, orgIdsKey, storeVersion])

  return React.useMemo(() => {
    void storeVersion
    if (IS_MOCK && orgIdsKey) {
      const resolved: Record<string, CompanyBrandMark> = {}
      for (const orgId of orgIdsKey.split(",").filter(Boolean)) {
        resolved[orgId] = DEMO_BRAND_MARK
      }
      return resolved
    }
    if (IS_MOCK || IS_RELEASE || !isUuid(userId) || !orgIdsKey) return EMPTY_SNAPSHOT
    const ids = orgIdsKey.split(",").filter((id) => isUuid(id))
    const resolved: Record<string, CompanyBrandMark> = {}
    let hasAny = false
    for (const orgId of ids) {
      const mark = getCachedCompanyBrandMark(userId, orgId)
      if (mark) {
        resolved[orgId] = mark
        hasAny = true
      }
    }
    return hasAny ? resolved : EMPTY_SNAPSHOT
  }, [userId, orgIdsKey, storeVersion])
}
