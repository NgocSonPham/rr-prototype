"use client"

import * as React from "react"
import { ArrowUpRightIcon, ChevronDownIcon, ChevronUpIcon, LayersIcon } from "lucide-react"
import type { BrandProfile } from "../../lib/data/brand-kit"
import type { Company } from "../../lib/entry-path"
import { computeBrandFieldInheritance, type BrandFieldInheritance } from "../../lib/project-os"
import { cn } from "../../lib/utils"

export const COMPANY_BRAND_DEFAULTS: Record<string, string> = {
  "Brand Voice": "Calm, expert, plain-spoken; East/West aware; never hype",
  "Target Audience":
    "Young professionals (25–40) in Ho Chi Minh City, Hanoi and Singapore who earn well, save some, and want rules rather than stock tips.",
  "Words to Avoid": "guaranteed, 10x, get rich, to the moon",
  "Primary Colors": "#0F3D3E, #F2C14E, #FAF7F0",
  Typography: "Inter, Source Serif",
  "Visual Guidelines": "Rule cards with one big number, lots of white space.",
}

const DIMENSION_ORDER = [
  "Brand Voice",
  "Target Audience",
  "Words to Avoid",
  "Primary Colors",
  "Typography",
  "Visual Guidelines",
] as const

export function extractProjectBrandFields(profile: BrandProfile): Record<string, string | undefined> {
  return {
    "Brand Voice": profile.voice?.tone?.trim() || undefined,
    "Target Audience": profile.audience?.trim() || undefined,
    "Words to Avoid":
      profile.voice?.wordsToAvoid?.map((w) => w.trim()).filter(Boolean).join(", ") || undefined,
    "Primary Colors":
      profile.visualStyle?.colours?.map((c) => c.trim()).filter(Boolean).join(", ") || undefined,
    Typography:
      profile.visualStyle?.fonts?.map((f) => f.trim()).filter(Boolean).join(", ") || undefined,
    "Visual Guidelines": profile.visualStyle?.notes?.trim() || undefined,
  }
}

export function ProjectBrandInheritanceBar({
  profile,
  org,
  companyDefaults = COMPANY_BRAND_DEFAULTS,
  defaultExpanded = true,
}: {
  profile: BrandProfile
  org?: Company | null
  companyDefaults?: Record<string, string | undefined>
  defaultExpanded?: boolean
}) {
  const [expanded, setExpanded] = React.useState(defaultExpanded)

  const fields = React.useMemo<BrandFieldInheritance[]>(() => {
    const projectValues = extractProjectBrandFields(profile)
    const computed = computeBrandFieldInheritance(companyDefaults, projectValues)
    const byKey = new Map(computed.map((entry) => [entry.key, entry]))
    return DIMENSION_ORDER.map(
      (key) =>
        byKey.get(key) ?? {
          key,
          status: "unset" as const,
          effectiveValue: undefined,
          companyValue: undefined,
          projectValue: undefined,
        },
    )
  }, [companyDefaults, profile])

  const inheritedCount = fields.filter((f) => f.status === "inherited").length
  const overrideCount = fields.filter((f) => f.status === "overridden").length
  const companyBrandHref = org ? `/${org.slug}?section=brand` : "?section=brand"

  return (
    <section
      aria-label="Company to Project Brand Inheritance"
      data-testid="project-brand-inheritance-bar"
      className="mt-4 rounded-xl border border-border/85 bg-card shadow-2xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
        <button
          type="button"
          data-testid="brand-inheritance-toggle"
          aria-expanded={expanded}
          onClick={() => setExpanded((v) => !v)}
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left"
        >
          <LayersIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span className="text-[13px] font-semibold text-foreground">
            Company → Project Brand Inheritance
          </span>
          <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-foreground/80 tabular-nums">
            {inheritedCount} inherited
          </span>
          {overrideCount > 0 && (
            <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary tabular-nums">
              {overrideCount} {overrideCount === 1 ? "override" : "overrides"}
            </span>
          )}
          <span className="ml-1 text-muted-foreground">
            {expanded ? (
              <ChevronUpIcon className="size-4" aria-hidden="true" />
            ) : (
              <ChevronDownIcon className="size-4" aria-hidden="true" />
            )}
          </span>
        </button>

        <a
          href={companyBrandHref}
          data-testid="open-company-brand-kit-link"
          className="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg border border-border-strong/80 bg-background px-2.5 text-[12px] font-medium text-foreground hover:bg-muted"
        >
          Open Company Brand Kit
          <ArrowUpRightIcon className="size-3.5" aria-hidden="true" />
        </a>
      </div>

      {expanded && (
        <div className="border-t border-border/75 px-4 pt-3 pb-4">
          <p className="text-[12.5px] text-muted-foreground">
            Project Brand Kit overrides Company defaults for this project only. Personal preferences apply only to private chats.
          </p>

          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {fields.map((field) => {
              const isOverride = field.status === "overridden"
              const isInherited = field.status === "inherited"
              return (
                <div
                  key={field.key}
                  data-testid={`brand-inheritance-item-${field.key.toLowerCase().replace(/\s+/g, "-")}`}
                  className="flex flex-col justify-between gap-1.5 rounded-lg border border-border/75 bg-muted/25 px-3 py-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12px] font-semibold text-foreground">{field.key}</span>
                    <span
                      className={cn(
                        "shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-medium",
                        isOverride
                          ? "bg-primary/10 text-primary"
                          : isInherited
                            ? "bg-muted text-foreground/75"
                            : "border border-border text-muted-foreground",
                      )}
                    >
                      {isOverride
                        ? "Project override"
                        : isInherited
                          ? "Inherited from Company"
                          : "Unset"}
                    </span>
                  </div>
                  <p className="line-clamp-2 text-[11.5px] leading-relaxed text-muted-foreground">
                    {field.effectiveValue ?? "Not configured yet"}
                  </p>
                </div>
              )
            })}
          </div>
        </div>
      )}
    </section>
  )
}
