"use client"

import * as React from "react"
import { CheckIcon, ChevronLeftIcon, SendIcon } from "lucide-react"
import { briefAnswerText, interviewAnswerText, SKIP_BRIEF_TEXT, sourceLabel, type BriefCardData } from "../../lib/data/brief"
import { cn } from "../../lib/utils"

/**
 * Chief's interview (#122): what it understood from the links, then the open
 * questions ONE at a time, each with quick answers and a box for your own.
 * The answers go to Chief together, as one message, when the last question
 * is answered; Skip sends the skip text. `onSend` sends the user's reply.
 */
export function BriefCard({
  brief,
  answered,
  onSend,
}: {
  brief: BriefCardData
  /** The user already replied, so the card is read-only. */
  answered: boolean
  onSend: (text: string) => void
}) {
  const total = brief.questions.length
  const [step, setStep] = React.useState(0)
  const [answers, setAnswers] = React.useState<(string | null)[]>(() => brief.questions.map(() => null))
  const [own, setOwn] = React.useState("")
  const q = brief.questions[step]

  const answer = (value: string | null) => {
    const next = answers.map((a, i) => (i === step ? value : a))
    setAnswers(next)
    setOwn("")
    if (step + 1 < total) setStep(step + 1)
    else {
      const text = interviewAnswerText(brief.questions, next)
      onSend(text ?? SKIP_BRIEF_TEXT)
    }
  }
  const ownText = briefAnswerText(own)

  return (
    <div className="ml-0 @md:ml-10 overflow-hidden rounded-xl border bg-card rr-in" data-testid="brief-card">
      <div className="border-b px-4 py-3">
        <div className="text-[12px] font-semibold tracking-wide text-faint uppercase">Interview · before I research and plan</div>
        <div className="mt-2 text-[13px] font-semibold">What I understood</div>
        <ul className="mt-1.5 flex flex-col gap-1.5">
          {brief.understood.map((item, i) => (
            <li key={i} className="text-[13px] leading-5 text-foreground/90">
              {item.text}
              {item.source && (
                <a href={item.source} target="_blank" rel="noreferrer" className="ml-1.5 break-all text-[12px] text-primary hover:underline">
                  {sourceLabel(item.source)}
                </a>
              )}
            </li>
          ))}
        </ul>
        {brief.compliance && <p className="mt-2 rounded-lg bg-muted/60 px-2.5 py-1.5 text-[12.5px] text-muted-foreground">{brief.compliance}</p>}
      </div>

      {answered ? (
        <div className="flex flex-col gap-1.5 bg-muted/40 px-4 py-3">
          {brief.questions.length > 0 && (
            <ol className="flex flex-col gap-1 text-[12.5px] text-muted-foreground">
              {brief.questions.map((item, i) => (
                <li key={i}>{i + 1}. {item.question}</li>
              ))}
            </ol>
          )}
          <div className="flex items-center gap-1.5 text-[13px] font-medium text-success"><CheckIcon className="size-4" /> Answered</div>
        </div>
      ) : total === 0 ? (
        <div className="flex flex-wrap items-center gap-2 bg-muted/50 px-4 py-3">
          <button type="button" onClick={() => onSend(SKIP_BRIEF_TEXT)} className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-[13px] font-medium text-white hover:bg-primary-hover">
            <SendIcon className="size-3.5" /> Research the audience
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-3 bg-muted/40 px-4 py-3" data-testid="interview-question">
          <div className="flex items-center gap-2">
            <div className="flex flex-1 gap-1" aria-hidden>
              {brief.questions.map((_, i) => (
                <span key={i} className={cn("h-1 flex-1 rounded-full", i < step ? "bg-primary" : i === step ? "bg-primary/50" : "bg-border")} />
              ))}
            </div>
            <span className="font-mono text-[11px] text-faint">{step + 1}/{total}</span>
          </div>
          <div>
            <p className="text-[14.5px] font-medium leading-6">{q.question}</p>
            {q.why && <p className="mt-0.5 text-[12.5px] text-faint">Why it matters: {q.why}</p>}
          </div>
          {q.options.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {q.options.map((o) => (
                <button key={o} type="button" onClick={() => answer(o)} className="rounded-full border bg-card px-3 py-1.5 text-left text-[13px] hover:border-primary hover:bg-primary-soft hover:text-primary">
                  {o}
                </button>
              ))}
            </div>
          )}
          <div className="flex items-end gap-2">
            <textarea
              value={own}
              onChange={(e) => setOwn(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && ownText) {
                  e.preventDefault()
                  answer(ownText)
                }
              }}
              rows={q.key === "highlights" ? 4 : 1}
              aria-label="Your own answer"
              placeholder={q.key === "highlights" ? "Paste the passages here…" : "Or write your own answer…"}
              className="min-h-9 w-full resize-y rounded-lg border bg-background px-3 py-2 text-[13px] leading-5 outline-none focus:border-primary"
            />
            <button type="button" disabled={!ownText} onClick={() => ownText && answer(ownText)} aria-label="Answer" className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary text-white hover:bg-primary-hover disabled:opacity-40">
              <SendIcon className="size-3.5" />
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-1 text-[12.5px]">
            {step > 0 && (
              <button type="button" onClick={() => setStep(step - 1)} className="inline-flex items-center gap-0.5 rounded-md px-2 py-1 text-muted-foreground hover:bg-accent">
                <ChevronLeftIcon className="size-3.5" /> Back
              </button>
            )}
            <button type="button" onClick={() => answer(null)} className="rounded-md px-2 py-1 text-muted-foreground hover:bg-accent">
              I don&apos;t know, skip this one
            </button>
            <button type="button" onClick={() => onSend(SKIP_BRIEF_TEXT)} className="ml-auto rounded-md px-2 py-1 text-muted-foreground hover:bg-accent">
              Skip the interview
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
