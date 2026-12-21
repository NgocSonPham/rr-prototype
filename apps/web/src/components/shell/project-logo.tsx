"use client"

import { cn } from "../../lib/utils"
import { projectColor, projectInitials } from "../../lib/project-logo"

const SIZE = {
  sm: "size-6 rounded-md text-[10.5px]",
  md: "size-9 rounded-lg text-[13px]",
  lg: "size-14 rounded-xl text-[18px]",
} as const

/** A project's logo: its image when it has one, else its initials on its own color. The one mark used for a project everywhere. */
export function ProjectLogo({ name, src, size = "sm", className }: { name: string; src?: string; size?: keyof typeof SIZE; className?: string }) {
  if (src) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt="" data-testid="project-logo" className={cn("shrink-0 border bg-card object-cover", SIZE[size], className)} />
  }
  return (
    <span aria-hidden data-testid="project-logo" className={cn("grid shrink-0 place-items-center font-bold text-white", SIZE[size], className)}
      style={{ backgroundColor: projectColor(name) }}>
      {projectInitials(name)}
    </span>
  )
}
