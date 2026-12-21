"use client"

import * as React from "react"
import { CheckIcon, ChevronDownIcon, MessageSquareQuoteIcon, SearchIcon } from "lucide-react"
import { CONFIRM_RESEARCH_TEXT, type ResearchCardData, type ResearchEvidence } from "../../lib/data/research"
import { sourceLabel } from "../../lib/data/brief"
import { cn } from "../../lib/utils"

function Quote({ e }: { e: ResearchEvidence }) {
  return (
    <li className="text-[13px] leading-5">
      <span className="text-foreground/90">{e.text}</span>
      {e.quote && <span className="mt-0.5 block border-l-2 border-primary/40 pl-2 text-[12.5px] italic text-muted-foreground">“{e.quote}”</span>}
      <a href={e.source} target="_blank" rel="noreferrer" className="block truncate text-[11.5px] text-primary hover:underline">{sourceLabel(e.source)}</a>
    </li>
  )
}

/**
 * The audience research Chief ran after the interview: the searches, then each
 * segment with its language, job, pains and objections (each with a real
 * quote and its link), where they gather, the hook and the proof. The owner
 * confirms it, or writes a correction in the chat, before Chief plans.
 */
export function ResearchCard({ research, answered, onSend }: { research: ResearchCardData; answered: boolean; onSend?: (text: string) => void }) {
  const [open, setOpen] = React.useState(0)
  const [showSearch, setShowSearch] = React.useState(false)
  return (
    <div className="ml-0 @md:ml-10 overflow-hidden rounded-xl border bg-card rr-in" data-testid="research-card">
      <div className="border-b px-4 py-3">
        <div className="text-[12px] font-semibold tracking-wide text-faint uppercase">Audience research · {research.segments.length} segments</div>
        {research.summary && <p className="mt-1.5 text-[13.5px] leading-6">{research.summary}</p>}
        <button type="button" onClick={() => setShowSearch((v) => !v)} className="mt-2 inline-flex items-center gap-1 text-[12.5px] text-muted-foreground hover:text-foreground">
          <SearchIcon className="size-3.5" /> {research.queries.length} searches · {research.sources.length} sources quoted
          <ChevronDownIcon className={cn("size-3.5 transition-transform", showSearch && "rotate-180")} />
        </button>
        {showSearch && (
          <ul className="mt-1.5 flex flex-col gap-0.5 text-[12.5px] text-muted-foreground">
            {research.queries.map((q, i) => (
              <li key={i}>“{q.query}” · {q.results} results</li>
            ))}
          </ul>
        )}
      </div>
      <div className="divide-y">
        {research.segments.map((s, i) => (
          <div key={i}>
            <button type="button" onClick={() => setOpen(open === i ? -1 : i)} className="flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-accent/40">
              <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-primary-soft text-[12px] font-semibold text-primary">{i + 1}</span>
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[14px] font-semibold">{s.name}</span>
                  {s.language && <span className="rounded-full border px-2 py-0.5 text-[11px] text-muted-foreground">{s.language}</span>}
                </span>
                <span className="mt-0.5 block text-[12.5px] leading-5 text-muted-foreground">{s.description}</span>
              </span>
              <ChevronDownIcon className={cn("mt-1 size-4 shrink-0 text-faint transition-transform", open === i && "rotate-180")} />
            </button>
            {open === i && (
              <div className="flex flex-col gap-3 px-4 pb-4 pl-[52px]">
                {s.job && <p className="rounded-lg bg-muted/60 px-2.5 py-1.5 text-[12.5px] leading-5">{s.job}</p>}
                {s.pains.length > 0 && (
                  <div>
                    <div className="mb-1 text-[12px] font-semibold tracking-wide text-faint uppercase">Pains, in their words</div>
                    <ul className="flex flex-col gap-2">{s.pains.map((e, j) => <Quote key={j} e={e} />)}</ul>
                  </div>
                )}
                {s.objections.length > 0 && (
                  <div>
                    <div className="mb-1 text-[12px] font-semibold tracking-wide text-faint uppercase">Objections</div>
                    <ul className="flex flex-col gap-2">{s.objections.map((e, j) => <Quote key={j} e={e} />)}</ul>
                  </div>
                )}
                {s.where.length > 0 && (
                  <div>
                    <div className="mb-1 text-[12px] font-semibold tracking-wide text-faint uppercase">Where they gather</div>
                    <div className="flex flex-wrap gap-1.5">
                      {s.where.map((w, j) => (
                        <a key={j} href={w.url} target="_blank" rel="noreferrer" className="rounded-full border px-2.5 py-1 text-[12px] hover:border-primary hover:text-primary">{w.name}</a>
                      ))}
                    </div>
                  </div>
                )}
                {(s.hook || s.proof) && (
                  <div className="grid gap-2 @md:grid-cols-2">
                    {s.hook && (
                      <div className="rounded-lg border px-2.5 py-2">
                        <div className="flex items-center gap-1 text-[11.5px] font-semibold text-faint uppercase"><MessageSquareQuoteIcon className="size-3.5" /> Hook</div>
                        <p className="mt-0.5 text-[13px] leading-5">{s.hook}</p>
                      </div>
                    )}
                    {s.proof && (
                      <div className="rounded-lg border px-2.5 py-2">
                        <div className="text-[11.5px] font-semibold text-faint uppercase">Proof they trust</div>
                        <p className="mt-0.5 text-[13px] leading-5">{s.proof}</p>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        ))}
      </div>
      {research.gaps.length > 0 && (
        <div className="border-t px-4 py-2.5 text-[12.5px] text-muted-foreground">
          <span className="font-medium text-foreground/80">Not confirmed yet:</span> {research.gaps.join(" · ")}
        </div>
      )}
      {answered ? (
        <div className="flex items-center gap-1.5 border-t bg-muted/50 px-4 py-2.5 text-[13px] font-medium text-success"><CheckIcon className="size-4" /> Reviewed</div>
      ) : (
        onSend && (
          <div className="flex flex-wrap items-center gap-2 border-t bg-muted/50 px-4 py-3">
            <button type="button" onClick={() => onSend(CONFIRM_RESEARCH_TEXT)} className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-[13px] font-medium text-white hover:bg-primary-hover">
              <CheckIcon className="size-3.5" /> Looks right, plan it
            </button>
            <span className="text-[12.5px] text-muted-foreground">Or write a correction in the chat below.</span>
          </div>
        )
      )}
    </div>
  )
}
