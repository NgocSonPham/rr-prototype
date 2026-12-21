import { useState } from "react"
import { Check, ChevronLeft, ChevronRight, ShieldCheck } from "lucide-react"
import { trends } from "@/lib/content-os"
import type { Decision } from "@/lib/content-os/campaign-requests"
import { PlatformChip } from "../content-os/shared"
import { AgentArt } from "../agent-art"

const signals = [
  [
    "High saves · 3.4× avg",
    "Founders saved practical rules for human oversight more often than broad predictions about AI.",
    "Delegate the brief. Keep the promise.",
    "Show a client brief",
    "Flag the promise only a person can make",
    "Name the final reviewer",
  ],
  [
    "Most shared",
    "Reader questions on Facebook keep returning to plausible answers with missing sources.",
    "One original source beats a confident paragraph.",
    "Start with a tempting claim",
    "Open the original report",
    "Compare the wording before sharing",
  ],
  [
    "Rising · team leads",
    "Mid-career leaders are asking how to reclaim five hours a week without losing oversight.",
    "Replace one status meeting with a decision note.",
    "Identify a recurring meeting",
    "Extract decisions and owners",
    "Have each owner sign off",
  ],
  [
    "Top comments",
    "Forecast clips prompt readers to ask how old the underlying figures are.",
    "Give every prediction a 30-second check.",
    "Pause on the headline",
    "Find the report date",
    "Show what changed since publication",
  ],
  [
    "High opens",
    "Chapter 1 checklists drew more opt-ins than a book announcement alone.",
    "Spend ten minutes testing one assumption.",
    "Pick a passage",
    "Ask for a counterexample",
    "Compare it with your own experience",
  ],
  [
    "Founder interest",
    "Executive interviews keep surfacing the cost of fixing an automated mistake.",
    "Before saving ten minutes, price the mistake.",
    "Choose one task",
    "Estimate the downside",
    "Keep a person on the highest-risk step",
  ],
  [
    "Rising · saves",
    "Creative teams are comparing quiet hours and fewer notifications in their weekly retrospectives.",
    "Give your best idea an uninterrupted hour.",
    "Silence routine updates",
    "Ask AI for a digest",
    "Share what the team finished",
  ],
  [
    "Active discussion",
    "Launch teams want a practical way to challenge plans before they commit a budget.",
    "Try a rehearsal for the strongest objection.",
    "Describe the launch",
    "Ask for a dissenting view",
    "Test one concern with a customer",
  ],
  [
    "Executive interest",
    "Leadership conversations are shifting from writing speed to correction rates and trust.",
    "Count the corrections, not just the minutes saved.",
    "Choose a benchmark",
    "Track errors per draft",
    "Ask readers what felt trustworthy",
  ],
  [
    "High clicks",
    "Readers asking about group orders also want to know how book proceeds support charity.",
    "Give a leadership circle a shared purpose.",
    "Invite three colleagues",
    "Discuss a rule from Book 2",
    "Explain that net proceeds go to charity",
  ],
]
const groups = [
  ["approved", "Approved", "text-emerald-700"],
  ["feedback", "Feedback / Revise", "text-amber-700"],
  ["skipped", "Skipped", "text-zinc-500"],
] as const
const btn = "rounded-lg border px-3 py-2 text-xs font-semibold hover:bg-muted disabled:opacity-40"
const primary =
  "rounded-lg bg-primary px-4 py-2.5 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-40"

const campaignAngles = {
  keynote: {
    cta: "Invite San to your summit and reserve team copies",
    beats: [
      "Ask the room to vote on which promise San should sign",
      "Have the front row verify a quote from San’s keynote",
      "Turn the summit debrief into three named commitments",
      "Replay a forecast from the stage and reveal its date",
      "Give each table a different passage from Chapter 1",
      "Ask founders to price a mistaken bulk order",
      "Try a silent writing sprint before the panel discussion",
      "Invite the audience to challenge the keynote premise",
      "Compare the panel’s corrections with the AI transcript",
      "Send each table home with a shared reading plan",
    ],
  },
  website: {
    cta: "Open the Book 2 reader page",
    beats: [
      "Compare Coco’s reply with the shipping promise on the book page",
      "Pin the original source under the Facebook discussion",
      "Turn repeated inbox questions into a public FAQ",
      "Add a date and a source link beneath the website claim",
      "Offer the Chapter 1 exercise beside the signup form",
      "Route uncertain order questions to a person before replying",
      "Bundle fanpage alerts into one morning digest",
      "Ask readers which question the landing page missed",
      "Count corrections to Coco’s answers before widening access",
      "Add the charity note beside the group order link",
    ],
  },
  daily: {
    cta: "Get the Book 2 checklist",
    beats: [
      "Show the trend Scout found and the line a human rewrote",
      "Trace a viral AI headline back to the original dataset",
      "Condense the morning scan into one decision for the team",
      "Compare today’s headline with last quarter’s forecast",
      "Pair the top trend with a Chapter 1 exercise",
      "Rank five angles by the cost of getting them wrong",
      "Move the daily shortlist ahead of the first focus block",
      "Have Scout find a counterexample to the top story",
      "Log corrections across five posts before tomorrow’s run",
      "Close the weekly roundup with a reader-circle invitation",
    ],
  },
  launch: {
    cta: "Read Chapter 1",
    beats: [
      "Contrast San’s final promise with the first AI draft",
      "Check a claim in the launch announcement against the manuscript",
      "Give the author team a one-page launch decision note",
      "Show the publication date beside a Book 2 example",
      "Invite readers to test Chapter 1 before pre-ordering",
      "Let readers score the risk of automating a customer promise",
      "Share a quiet hour from the authors’ editing routine",
      "Invite a reader to challenge one rule before launch",
      "Measure reader corrections during the pre-order sprint",
      "Show how a Book 2 reading circle supports the charity pledge",
    ],
  },
}

export function GuidedReview({ campaignId = "", submit }: { campaignId?: string; submit: (decisions: Decision[]) => void }) {
  const [choices, setChoices] = useState<(Decision | null)[]>(() => trends.map(() => null))
  const [index, setIndex] = useState(0)
  const [summary, setSummary] = useState(false)
  const [feedback, write] = useState<string | null>(null)
  const [platform, , title] = trends[index]
  const [signal, why, hook, ...outline] = signals[index]
  const angle = campaignAngles[campaignId.includes("keynote") ? "keynote"
    : campaignId.includes("website") ? "website" : campaignId.includes("daily") ? "daily" : "launch"]
  outline[2] = angle.beats[index]
  const current = choices[index]
  const remaining = choices.filter((c) => !c).length
  const count = (kind: Decision["kind"]) => choices.filter((c) => c?.kind === kind).length
  function visit(i: number) {
    write(null)
    setSummary(i === trends.length)
    if (i < trends.length) setIndex(i)
  }
  function decide(choice: Decision) {
    setChoices(choices.map((old, i) => (i === index ? choice : old)))
    visit(index + 1)
  }
  function fill(kind: "approved" | "skipped") {
    setChoices(choices.map((c) => c ?? { kind }))
  }

  return (
    <section
      data-testid="trend-shortlist"
      className="mx-auto flex h-full max-w-4xl flex-col rounded-2xl border bg-white shadow-xs"
    >
      <header className="flex flex-wrap items-center gap-2 border-b px-3 py-2">
        <div className="mr-auto min-w-36 flex-1">
          <h2 className="text-sm font-semibold">
            {summary ? "Review Summary" : "Idea " + (index + 1) + " of " + trends.length}
          </h2>
          <div className="mt-2 h-1 overflow-hidden rounded-full bg-zinc-100">
            <div
              className="h-full bg-primary motion-safe:transition-all"
              style={{
                width: ((summary ? trends.length - remaining : index + 1) * 100) / trends.length + "%",
              }}
            />
          </div>
          <p className="mt-1.5 text-xs text-muted-foreground">
            Approved: {count("approved")} · Feedback: {count("feedback")} · Skipped: {count("skipped")}
          </p>
        </div>
        {!summary && (
          <div className="flex items-center gap-1">
            <button
              className={btn + " inline-flex items-center"}
              disabled={!index}
              onClick={() => visit(index - 1)}
            >
              <ChevronLeft size={14} />
              Prev
            </button>
            <button className={btn + " inline-flex items-center"} onClick={() => visit(index + 1)}>
              Next
              <ChevronRight size={14} />
            </button>
            <button className={btn} onClick={() => setSummary(true)}>
              Review Summary
            </button>
          </div>
        )}
      </header>
      {summary ? (
        <>
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 text-sm">
            {remaining > 0 && (
              <div className="flex flex-wrap items-center gap-2 rounded-xl bg-muted/60 p-3 text-xs">
                <span className="mr-auto">{remaining} unreviewed</span>
                <button className={btn} onClick={() => fill("approved")}>
                  Approve remaining
                </button>
                <button className={btn} onClick={() => fill("skipped")}>
                  Skip remaining
                </button>
              </div>
            )}
            {groups.map(([kind, label, color]) => (
              <section key={kind}>
                <h3 className={"text-xs font-semibold " + color}>
                  {label} ({count(kind)})
                </h3>
                {choices.map(
                  (choice, i) =>
                    choice?.kind === kind && (
                      <button
                        key={i}
                        onClick={() => visit(i)}
                        className="flex w-full items-center gap-3 border-b py-2 text-left text-[13px] hover:bg-muted/50"
                      >
                        <span className="text-xs text-muted-foreground">{i + 1}</span>
                        <span className="min-w-0 flex-1 break-words">
                          {trends[i][2]}
                          {choice.note && (
                            <span className="block whitespace-pre-line text-xs text-amber-800">
                              {choice.note}
                            </span>
                          )}
                        </span>
                        <ChevronRight className="shrink-0" size={15} />
                      </button>
                    ),
                )}
              </section>
            ))}
            <p className="text-xs text-muted-foreground">
              Inky drafts approved ideas only. Scout and Ollie receive your notes for revision.
            </p>
          </div>
          <footer className="flex flex-wrap items-center justify-center gap-3 border-t p-2 max-sm:[&_button]:px-2 max-sm:[&_button]:text-[11px]">
            <button className={btn} onClick={() => visit(index)}>
              Back to tour
            </button>
            <button
              disabled={!!remaining}
              className={primary}
              onClick={() => submit(choices.filter((choice): choice is Decision => !!choice))}
            >
              Submit &amp; Continue Workflow →
            </button>
          </footer>
        </>
      ) : (
        <>
          <article
            key={index}
            className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3 text-[13px] leading-snug sm:space-y-4 sm:leading-relaxed motion-safe:animate-in motion-safe:fade-in sm:p-5"
          >
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <AgentArt id="scout" size={26} /> Daily 20-Trend Research · Scout
              {current && (
                <span className="ml-auto rounded-full bg-muted px-2 py-1 font-semibold capitalize">
                  {current.kind}
                </span>
              )}
            </div>
            <h3 className="text-base sm:text-xl font-semibold leading-tight tracking-tight">{title}</h3>
            <div className="flex items-center gap-2">
              <PlatformChip platform={platform} />
              <span className="rounded-full bg-teal-50 px-2 py-1 text-xs font-medium text-teal-800">
                {signal}
              </span>
            </div>
            <div className="rounded-xl bg-zinc-50 px-4 py-3">
              <strong>Why now</strong>
              <p className="text-zinc-600">{why}</p>
            </div>
            <div>
              <p className="mb-1 text-xs font-medium text-muted-foreground">Proposed angle &amp; outline</p>
              <strong className="text-[15px]">{hook}</strong>
              <ul className="my-2 list-disc space-y-1 pl-5 marker:text-zinc-400">
                {outline.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
              <p className="text-primary">{angle.cta} → workoptional.ai/book</p>
            </div>
            <p className="flex items-center gap-2 border-t pt-3 text-xs text-muted-foreground">
              <ShieldCheck size={16} className="shrink-0 text-emerald-600" />
              Ollie · Calm, practical voice · Education, not investment advice
            </p>
            {current?.note && <p className="break-words text-amber-800">{current.note}</p>}
          </article>
          <footer className="flex shrink-0 flex-wrap items-center justify-center gap-3 border-t p-3 max-sm:[&_button]:px-2">
            {feedback === null ? (
              <>
                <button
                  className={primary + " inline-flex items-center gap-1"}
                  onClick={() => decide({ kind: "approved" })}
                >
                  <Check size={15} />
                  Approve
                </button>
                <button className={btn} onClick={() => write(current?.note ?? "")}>
                  Feedback
                </button>
                <button className={btn} onClick={() => decide({ kind: "skipped" })}>
                  Skip
                </button>
              </>
            ) : (
              <>
                <textarea
                  autoFocus
                  rows={2}
                  className="w-full resize-none rounded-lg border p-2 text-sm"
                  aria-label="Idea feedback"
                  placeholder="What should Scout and Ollie change?"
                  value={feedback}
                  onChange={(e) => write(e.target.value)}
                />
                <button className={btn + " mr-auto"} onClick={() => write(null)}>
                  Cancel
                </button>
                <button
                  className={primary}
                  disabled={!feedback.trim()}
                  onClick={() => decide({ kind: "feedback", note: feedback })}
                >
                  Save feedback &amp; Next →
                </button>
              </>
            )}
          </footer>
        </>
      )}
    </section>
  )
}
