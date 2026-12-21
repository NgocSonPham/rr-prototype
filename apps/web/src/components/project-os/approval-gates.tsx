import { useState } from "react"
import { reviseScript } from "@/lib/content-os/campaign-requests"
import { reviseCopy } from "../approvals/use-rework"
import { ReviewDecision } from "../approvals/review-decision"
import type { ProjectCampaign } from "@/lib/project-os/types"

export function ScriptReview({
  orgSlug,
  campaign,
  submit,
  onFeedback,
  expand,
}: {
  orgSlug: string
  campaign: ProjectCampaign
  onFeedback: () => void
  submit: (script: string) => void
  expand?: () => void
}) {
  const key = "wo.topic-feedback." + orgSlug
  const [notes, saveNotes] = useState<Record<string, string>>(() => {
    try {
      return JSON.parse(localStorage.getItem(key) ?? "{}")
    } catch {
      return {}
    }
  })
  const id = campaign.id + "-1"
  const keynote = campaign.id.includes("keynote")
  const title = keynote
    ? "Bring San’s decision exercise to your summit"
    : campaign.id.includes("website")
      ? "A first chapter for your reading group"
      : campaign.id.includes("daily")
        ? "From 20 headlines to one rule worth sharing"
        : "Inside Book 2 · San and Alvin’s checklist"
  const script =
    notes[id + ".script"] ||
    [
      "What decision would you never hand over to AI?",
      keynote ? "Bring a real boardroom decision to San’s audience."
        : campaign.id.includes("daily") ? "Ask Scout to compare the day’s top two headlines."
        : campaign.id.includes("website") ? "Open the most common reader question on the Book 2 page."
        : "Start with a client brief and let AI draft the first pass.",
      "Check one original source before sharing a recommendation.",
      "Name the person who owns the final decision.",
      keynote
        ? "Hosting a leadership event? Ask about San’s keynote and a team book bundle."
        : "Read Chapter 1 of The Ten Commandments for the AI Age at workoptional.ai/book.",
    ].join("\n")
  const version = Number(notes[id + ".version"] || 1)
  function reviseTopic(note: string) {
      const next = {
        ...notes,
        [id]: note,
        [id + ".version"]: String(version + 1),
        [id + ".script"]: reviseCopy(script, note, version + 1),
        [id + ".history." + version]: JSON.stringify({ script, note }),
      }
      saveNotes(next)
      localStorage.setItem(key, JSON.stringify(next))
      reviseScript(orgSlug, campaign)
      onFeedback()
  }
  const lines = script.split(/\n+/)
  return (
    <ReviewDecision
      inline
      expand={expand}
      title="Script Review"
      topic
      orgSlug={orgSlug}
      context={campaign.name}
      campaign={campaign.id}
      source="Author Desk · San & Alvin"
      channels="LinkedIn + Email"
      author="Ollie"
      prepared="21 Dec 2026 · 07:00"
      notes={notes[id]}
      approve={() => submit(title + "\n\n" + script)}
      version={version}
      onClose={() => {}}
      changes={reviseTopic}
    >
      <article className="m-4 space-y-5 rounded-xl border bg-white p-5 text-sm leading-relaxed shadow-xs">
        <h3 className="text-xl font-semibold tracking-tight">{title}</h3>
        <blockquote className="border-l-2 border-primary pl-4 text-base font-medium">{lines[0]}</blockquote>
        <h4 className="text-xs font-semibold text-muted-foreground">Talking points</h4>
        <ul className="list-disc space-y-3 pl-4">
          {lines.slice(1, -1).map((line, i) => (
            <li key={i}>{line}</li>
          ))}
        </ul>
        <p className="rounded-xl bg-muted/60 p-3 font-medium">{lines.at(-1)}</p>
      </article>
    </ReviewDecision>
  )
}
