"use client"

import * as React from "react"
import { createPortal } from "react-dom"

/**
 * A tab's own buttons (Import, Add knowledge, Run tests) sit at the right end
 * of the assistant's tab row, so no tab needs a title block of its own. The
 * page provides the slot; a screen puts its buttons there with <TabActions>.
 */
const Slot = React.createContext<HTMLElement | null>(null)

export const TabActionsSlot = Slot.Provider

export function TabActions({ children }: { children: React.ReactNode }) {
  const slot = React.useContext(Slot)
  return slot ? createPortal(children, slot) : null
}

/** A compact tab-row button. Add one of the tones below. */
export const TAB_BTN = "inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50"
/** The tab's main action. Soft, so Publish stays the only solid blue button in the header. */
export const TAB_PRIMARY = "bg-primary-soft text-primary hover:bg-primary/15"
export const TAB_SECONDARY = "border bg-card text-foreground hover:border-border-strong"
export const TAB_GHOST = "text-muted-foreground hover:bg-accent hover:text-foreground"
/** On a narrow header a button keeps only its icon; the words stay its accessible name. */
export const NARROW_ICON = "@max-[60rem]:sr-only"
/** The main button keeps its words a little longer. */
export const PHONE_ICON = "@max-[40rem]:sr-only"
