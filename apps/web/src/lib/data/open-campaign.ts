"use client"

// Which campaign the campaign page shows (owner 10 Dec: the side nav lists
// every campaign, so the page must follow the one clicked). Null = the newest,
// as before. Remembered in this browser.
import * as React from "react"

const KEY = "rr.openCampaign"
const listeners = new Set<() => void>()
let current: string | null | undefined

function read(): string | null {
  if (current !== undefined) return current
  try {
    current = typeof window === "undefined" ? null : window.localStorage.getItem(KEY)
  } catch {
    current = null
  }
  return current
}

export function selectCampaign(id: string | null): void {
  current = id
  try {
    if (id) window.localStorage.setItem(KEY, id)
    else window.localStorage.removeItem(KEY)
  } catch {
    // private mode: holds for this page
  }
  listeners.forEach((l) => l())
}

export function useOpenCampaignId(): string | null {
  return React.useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    read,
    () => null,
  )
}
