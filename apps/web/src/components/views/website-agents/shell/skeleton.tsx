import { cn } from "@/lib/utils"

/**
 * Placeholders for content that loads from the database. Each one has a fixed
 * height, the same as what replaces it, so the page does not jump when the
 * data arrives. They are hidden from screen readers; announce loading with a
 * status line instead.
 */
export function Skeleton({ className, height, width }: { className?: string; height?: number; width?: number | string }) {
  return (
    <span
      aria-hidden
      style={{ height, width }}
      className={cn("block animate-pulse rounded-md bg-muted motion-reduce:animate-none", className)}
    />
  )
}

/** Lines of text: the last one shorter, like a paragraph. */
export function SkeletonText({ lines = 3, lineHeight = 14, gap = 8, className }: { lines?: number; lineHeight?: number; gap?: number; className?: string }) {
  return (
    <span aria-hidden className={cn("flex flex-col", className)} style={{ gap }}>
      {Array.from({ length: lines }, (_, index) => (
        <Skeleton key={index} height={lineHeight} width={index === lines - 1 && lines > 1 ? "60%" : "100%"} />
      ))}
    </span>
  )
}

/** A list of rows: a title line and a meta line in each fixed-height row. */
export function SkeletonList({ rows = 5, rowHeight = 56, className }: { rows?: number; rowHeight?: number; className?: string }) {
  return (
    <span aria-hidden className={cn("flex flex-col", className)}>
      {Array.from({ length: rows }, (_, index) => (
        <span key={index} style={{ height: rowHeight }} className="flex flex-col justify-center gap-1.5 border-b border-border/60 px-1 last:border-b-0">
          <Skeleton height={13} width={`${70 - (index % 3) * 12}%`} />
          <Skeleton height={11} width="40%" />
        </span>
      ))}
    </span>
  )
}

/** A card-sized block, e.g. a stat tile or a preview. */
export function SkeletonCard({ height = 112, className }: { height?: number; className?: string }) {
  return <Skeleton height={height} className={cn("w-full rounded-xl", className)} />
}
