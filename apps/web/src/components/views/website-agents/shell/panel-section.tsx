"use client"

import * as React from "react"
import { cn } from "@/lib/utils"
import { ColumnToggle } from "./workspace-layout"

export type PanelSectionProps = {
  /** Heading of the panel. Leave out for a body-only panel. */
  title?: React.ReactNode
  /** One short line under the title. */
  description?: React.ReactNode
  /** Buttons or filters on the right of the header. */
  actions?: React.ReactNode
  /** A fixed strip under the body (a composer, a pager). */
  footer?: React.ReactNode
  /** Heading level of the title. Default h2. */
  as?: "h2" | "h3"
  className?: string
  bodyClassName?: string
  /** Id of the scrolling body, e.g. for aria-controls. */
  bodyId?: string
  children: React.ReactNode
}

/**
 * A panel that fills its column: a fixed header and footer with a body that
 * scrolls inside the panel, never the page. Inside a foldable WorkspaceLayout
 * column the header carries the column's fold button.
 */
export function PanelSection({ title, description, actions, footer, as: Heading = "h2", className, bodyClassName, bodyId, children }: PanelSectionProps) {
  const headingId = React.useId()
  const header = title || description || actions
  return (
    <section aria-labelledby={title ? headingId : undefined} className={cn("flex h-full min-h-0 min-w-0 flex-col bg-card", className)}>
      {header ? (
        <div className="flex min-h-14 shrink-0 items-center gap-2 border-b px-4 py-2.5">
          <div className="flex min-w-0 flex-1 flex-col">
            {title && <Heading id={headingId} className="m-0 truncate text-[14.5px] font-semibold">{title}</Heading>}
            {description && <p className="m-0 truncate text-[12.5px] text-muted-foreground">{description}</p>}
          </div>
          {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
          <ColumnToggle />
        </div>
      ) : (
        <div className="flex shrink-0 justify-end px-2 pt-2 empty:hidden"><ColumnToggle /></div>
      )}
      <div id={bodyId} className={cn("min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 [scrollbar-width:thin]", bodyClassName)}>
        {children}
      </div>
      {footer && <div className="shrink-0 border-t px-4 py-3">{footer}</div>}
    </section>
  )
}
