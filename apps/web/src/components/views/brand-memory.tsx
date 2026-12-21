import { SparklesIcon } from "lucide-react"
import type { BrainItem } from "../../lib/data/brain"

/**
 * What the brand has and what worked, rebuilt by the crew from real data (brand kit,
 * files, confirmed research, posts and their sign-ups). Agents get it in every turn.
 */
export function BrandMemory({ item }: { item: BrainItem }) {
  const sections = item.body.split(/^## /m).filter((part) => part.trim() !== "")
  return (
    <section aria-label="Brand memory" className="mt-4 rounded-xl border border-primary/25 bg-primary/[0.03] p-4">
      <div className="flex flex-wrap items-center gap-2">
        <SparklesIcon className="size-4 text-primary" />
        <h2 className="text-[14px] font-semibold">Brand memory</h2>
        <span className="text-[11.5px] text-faint">v{item.version} · rebuilt by the crew from real results{item.useCount > 0 ? ` · used ${item.useCount}×` : ""}</span>
      </div>
      <p className="mt-1 text-[12.5px] text-muted-foreground">What the brand has and what worked. Every agent reads this before it plans or writes, so nobody starts from zero.</p>
      <div className="mt-3 grid gap-3 md:grid-cols-2">
        {sections.map((part) => {
          const [heading, ...lines] = part.split("\n")
          const points = lines.map((line) => line.replace(/^- /, "").trim()).filter(Boolean)
          return (
            <div key={heading} className="rounded-lg border bg-card p-3">
              <h3 className="text-[12.5px] font-semibold uppercase tracking-wide text-muted-foreground">{heading}</h3>
              <ul className="mt-1.5 space-y-1 text-[13px]">
                {points.map((point) => <li key={point} className="leading-5">{point}</li>)}
              </ul>
            </div>
          )
        })}
      </div>
    </section>
  )
}
