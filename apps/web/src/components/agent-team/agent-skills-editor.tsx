"use client"

import * as React from "react"
import { BookOpenIcon, EyeIcon, LayersIcon, PlusIcon, Trash2Icon, XIcon } from "lucide-react"
import { SKILL_LIBRARY, type Skill } from "../../lib/agent-config"
import { cn } from "../../lib/utils"
import type { AgentSkillConfig } from "./agent-studio-types"

function SkillPreviewModal({
  skill,
  onClose,
}: {
  skill: Skill
  onClose: () => void
}) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="skill-preview-title"
      data-testid="skill-preview-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/25 p-4 backdrop-blur-[1px]"
    >
      <div className="flex max-h-[82vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-border-strong bg-card shadow-lg">
        <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-3.5">
          <div className="min-w-0">
            <h2 id="skill-preview-title" className="truncate font-mono text-[14px] font-semibold text-foreground">
              {skill.id} · SKILL.md
            </h2>
            <p className="mt-0.5 text-[12px] text-muted-foreground">
              {skill.version} · {skill.description}
            </p>
          </div>
          <button
            type="button"
            aria-label="Close skill preview"
            onClick={onClose}
            className="grid size-7 shrink-0 cursor-pointer place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <XIcon className="size-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
        <div className="overflow-y-auto px-5 py-4">
          <pre className="whitespace-pre-wrap rounded-lg border border-border bg-muted/25 p-4 font-mono text-[12px] leading-relaxed text-foreground/85">
            {skill.body}
          </pre>
        </div>
      </div>
    </div>
  )
}

export function AgentSkillsEditor({
  skills,
  onChangeSkills,
}: {
  skills: readonly AgentSkillConfig[]
  onChangeSkills: (updater: (prev: AgentSkillConfig[]) => AgentSkillConfig[]) => void
}) {
  const [pickerOpen, setPickerOpen] = React.useState(false)
  const [search, setSearch] = React.useState("")
  const [viewingSkill, setViewingSkill] = React.useState<Skill | null>(null)

  const byId = React.useMemo(() => new Map(SKILL_LIBRARY.map((s) => [s.id, s])), [])
  const attachedIds = React.useMemo(() => new Set(skills.map((s) => s.id)), [skills])

  const availableSkills = React.useMemo(() => {
    const q = search.trim().toLowerCase()
    return SKILL_LIBRARY.filter((s) => {
      if (attachedIds.has(s.id)) return false
      if (!q) return true
      return `${s.id} ${s.description}`.toLowerCase().includes(q)
    })
  }, [attachedIds, search])

  const toggleSkill = (id: string) => {
    onChangeSkills((prev) => prev.map((s) => (s.id === id ? { ...s, enabled: !s.enabled } : s)))
  }

  const removeSkill = (id: string) => {
    onChangeSkills((prev) => prev.filter((s) => s.id !== id))
  }

  const attachSkill = (skill: Skill) => {
    onChangeSkills((prev) => [...prev, { id: skill.id, version: skill.version, enabled: true }])
    setPickerOpen(false)
    setSearch("")
  }

  return (
    <div id="agent-panel-skills" role="tabpanel" aria-labelledby="agent-tab-skills" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border-strong/75 bg-card px-5 py-3.5 shadow-xs">
        <div className="flex items-center gap-2.5 text-[12.5px] text-muted-foreground">
          <BookOpenIcon className="size-4 shrink-0 text-foreground/65" strokeWidth={1.75} aria-hidden="true" />
          <span>Skills provide instructions only and never grant tool permissions.</span>
        </div>

        <button
          type="button"
          onClick={() => setPickerOpen((o) => !o)}
          className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong/80 bg-background/70 px-3 text-[12.5px] font-medium text-foreground transition-colors hover:bg-muted"
        >
          <PlusIcon className="size-3.5 text-foreground/70" strokeWidth={1.75} aria-hidden="true" />
          Add skill
        </button>
      </div>

      {pickerOpen && (
        <div
          data-testid="add-skill-panel"
          className="rounded-xl border border-border-strong bg-card p-4 shadow-sm space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[13px] font-semibold text-foreground">Attach a skill from shared library</h2>
            <button
              type="button"
              aria-label="Close skill picker"
              onClick={() => setPickerOpen(false)}
              className="grid size-6 cursor-pointer place-items-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <XIcon className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>
          <input
            type="search"
            aria-label="Filter library skills"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search skills by name or description…"
            className="h-8.5 w-full rounded-lg border border-border-strong/80 bg-background/60 px-3 text-[12.5px] text-foreground placeholder:text-muted-foreground focus:border-primary/50 focus:bg-card focus:outline-none"
          />
          {availableSkills.length === 0 ? (
            <p className="py-3 text-center text-[12.5px] text-muted-foreground">No additional matching skills.</p>
          ) : (
            <ul className="max-h-56 divide-y divide-border/70 overflow-y-auto rounded-lg border border-border">
              {availableSkills.map((skill) => (
                <li key={skill.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2">
                      <span className="font-mono text-[12px] font-medium text-foreground">{skill.id}</span>
                      <span className="text-[11.5px] text-muted-foreground">{skill.version}</span>
                    </div>
                    <p className="truncate text-[12px] text-muted-foreground">{skill.description}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => attachSkill(skill)}
                    className="inline-flex h-7 shrink-0 cursor-pointer items-center rounded-md border border-border-strong/80 bg-card px-2.5 text-[12px] font-medium text-foreground hover:bg-muted"
                  >
                    Attach
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <section className="rounded-xl border border-border-strong/75 bg-card shadow-xs">
        <div className="flex items-center justify-between border-b border-border/80 px-5 py-3">
          <h2 className="text-[13px] font-semibold text-foreground">
            Attached skills ({skills.filter((s) => s.enabled).length} enabled of {skills.length})
          </h2>
          <span className="text-[12px] text-muted-foreground">Shared skill library</span>
        </div>

        {skills.length === 0 ? (
          <p className="px-5 py-8 text-center text-[13px] text-muted-foreground">
            No skills attached yet. Add one from the shared library above.
          </p>
        ) : (
          <ul className="divide-y divide-border/70">
            {skills.map((skill) => {
              const def = byId.get(skill.id)
              return (
                <li
                  key={skill.id}
                  data-testid={`skill-row-${skill.id}`}
                  className={cn(
                    "flex flex-col gap-3 px-5 py-3.5 transition-opacity sm:flex-row sm:items-center sm:justify-between",
                    !skill.enabled && "opacity-60",
                  )}
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <LayersIcon
                      className="mt-0.5 size-4 shrink-0 text-foreground/65"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2">
                        <span className="font-mono text-[12.5px] font-medium text-foreground">{skill.id}</span>
                        <span className="text-[12px] text-muted-foreground">{skill.version}</span>
                      </div>
                      {def?.description && (
                        <p className="mt-0.5 text-[12.5px] leading-relaxed text-foreground/80">{def.description}</p>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    {def && (
                      <button
                        type="button"
                        onClick={() => setViewingSkill(def)}
                        className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border border-border-strong/75 bg-background/70 px-2.5 text-[12px] font-medium text-foreground hover:bg-muted"
                      >
                        <EyeIcon className="size-3.5 text-foreground/65" strokeWidth={1.75} aria-hidden="true" />
                        SKILL.md
                      </button>
                    )}

                    <button
                      type="button"
                      role="switch"
                      aria-checked={skill.enabled}
                      aria-label={`${skill.enabled ? "Disable" : "Enable"} skill ${skill.id}`}
                      onClick={() => toggleSkill(skill.id)}
                      className={cn(
                        "relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border transition-colors",
                        skill.enabled
                          ? "border-foreground bg-foreground"
                          : "border-border-strong bg-muted",
                      )}
                    >
                      <span
                        className={cn(
                          "block size-3.5 rounded-full bg-card transition-transform",
                          skill.enabled ? "translate-x-4" : "translate-x-0.5",
                        )}
                      />
                    </button>

                    <button
                      type="button"
                      aria-label={`Remove skill ${skill.id}`}
                      onClick={() => removeSkill(skill.id)}
                      className="grid size-7 cursor-pointer place-items-center rounded-md text-muted-foreground transition-colors hover:bg-danger-soft hover:text-destructive"
                    >
                      <Trash2Icon className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
                    </button>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      {viewingSkill && <SkillPreviewModal skill={viewingSkill} onClose={() => setViewingSkill(null)} />}
    </div>
  )
}
