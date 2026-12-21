"use client"

import * as React from "react"
import { cn } from "@/lib/utils"
import type { WebsiteAgentData } from "@/lib/data/website-agents"
import { Btn, Card, CardTitle, Pill, Sub } from "./ui"
import type { WebsiteRoute } from "./routes"

/** Sync.html: a new bundle from the client's AI tool, compared with v3 live. */
export function SyncScreen({ data, go }: { data: WebsiteAgentData; go: (r: WebsiteRoute) => void }) {
  const s = data.sync
  const [choice, setChoice] = React.useState(0)
  const [selected, setSelected] = React.useState(0)
  const diff = data.live?.diff ?? (data.demo && !data.demo.site ? [] : undefined)
  const item = diff?.[selected] ?? diff?.[0]
  if (diff) {
    return (
      <>
        <div>
          <h1 className="m-0 text-[17px] font-semibold">{s.title}</h1>
          <Sub className="mt-1">{s.summary}</Sub>
        </div>
        <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
          <Card className="gap-0 p-1.5">
            {diff.map((entry, index) => (
              <button key={`${entry.tag}-${entry.title}-${index}`} onClick={() => setSelected(index)}
                className={cn("flex items-start gap-2 rounded-lg px-2.5 py-[9px] text-left", entry === item && "bg-accent")}>
                <Pill tone={entry.icon === "+" ? "ok" : entry.icon === "−" ? "bad" : "info"} className="w-3.5 justify-center">{entry.icon}</Pill>
                <span className="min-w-0 flex-1 break-words text-[13px] font-medium">{entry.title}</span>
                <Pill>{entry.tag}</Pill>
              </button>
            ))}
            {diff.length === 0 && <Sub className="px-2.5 py-2">No changes to show.</Sub>}
          </Card>
          {item && <Card>
            <div className="flex items-center gap-2">
              <Pill tone={item.icon === "+" ? "ok" : item.icon === "−" ? "bad" : "info"}>{item.icon}</Pill>
              <CardTitle className="min-w-0 flex-1 break-words">{item.title}</CardTitle>
              <span className="text-[12px] text-faint">{item.tag}</span>
            </div>
            <div className="overflow-hidden rounded-[10px] border text-[12.5px] leading-[1.55]">
              {item.before !== undefined && <div className="bg-warning-soft px-2.5 py-2 whitespace-pre-wrap [overflow-wrap:anywhere]"><b>Live</b><br />{item.before || "—"}</div>}
              {item.after !== undefined && <div className="bg-success-soft px-2.5 py-2 whitespace-pre-wrap [overflow-wrap:anywhere]"><b>Draft</b><br />{item.after || "—"}</div>}
            </div>
          </Card>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {data.publish.version && <Btn onClick={() => go("versions")}>Review {data.publish.version} draft</Btn>}
          <Btn variant="secondary" onClick={() => go("overview")}>Back to overview</Btn>
        </div>
      </>
    )
  }
  return (
    <>
      <div>
        <h1 className="m-0 text-[17px] font-semibold">{s.title}</h1>
        <Sub className="mt-1">{s.summary}</Sub>
      </div>

      <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
        <Card className="gap-0 p-1.5">
          {s.changes.map((ch) => (
            <div key={ch.title} className={cn("flex items-start gap-2 rounded-lg px-2.5 py-[9px]", ch.selected && "bg-accent")}>
              <Pill tone={ch.tone} className="w-3.5 justify-center text-center">{ch.icon}</Pill>
              <div className="min-w-0 flex-1">
                <div className="text-[13px] font-medium">{ch.title}</div>
                <Sub className="text-[12px]">{ch.detail}</Sub>
                {ch.note && <div className="text-[12px] text-warning">{ch.note}</div>}
              </div>
              <Pill>{ch.tag}</Pill>
            </div>
          ))}
        </Card>

        <Card>
          <div className="flex items-center gap-2">
            <Pill tone="ok">+</Pill>
            <CardTitle className="flex-1">{s.detail.title}</CardTitle>
            <span className="text-[12px] text-faint">{s.detail.shown}</span>
          </div>
          <div className="overflow-hidden rounded-[10px] border text-[12.5px] leading-[1.55]">
            {s.detail.rows.map((row, i) => (
              <div key={row.question} className={cn("px-2.5 py-2", row.clash ? "bg-warning-soft" : "bg-success-soft", i > 0 && "border-t")}>
                <b className="font-semibold">{row.question}</b>
                <br />
                {row.answer}
                {row.clash && <div className="mt-1.5 text-warning">{row.clash}</div>}
              </div>
            ))}
          </div>
          <div className="mt-1 text-[13px] font-semibold">{s.detail.question}</div>
          {s.detail.options.map((option, i) => (
            <label key={option} className="flex items-center gap-2 text-[13px]">
              <input type="radio" name="faq-line" checked={choice === i} onChange={() => setChoice(i)} />
              {option}
            </label>
          ))}
          <div className="text-[12px] text-faint">{s.detail.note}</div>
        </Card>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Btn onClick={() => go("tests")}>Create v4 draft and run QA</Btn>
        <Btn variant="secondary" onClick={() => go("overview")}>Skip this bundle</Btn>
        <Sub className="text-[12px]">{s.footer}</Sub>
      </div>
    </>
  )
}

/** Import.html: the first bundle after Create, with what landed and what to read. */
export function FirstSyncScreen({ data, go }: { data: WebsiteAgentData; go: (r: WebsiteRoute) => void }) {
  const f = data.firstSync
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="m-0 text-[20px] font-semibold">{f.title}</h1>
          <Sub className="mt-1">{f.summary}</Sub>
        </div>
        <Pill tone="warn">{f.warnings}</Pill>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {f.stats.map((s) => (
          <Card key={s.label} className="gap-0.5 p-3">
            <div className="text-[20px] font-semibold">{s.value}</div>
            <Sub className="text-[12px]">{s.label}</Sub>
          </Card>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <Card>
          <div className="flex justify-between gap-1.5">
            <CardTitle>Voice and business, from {f.voiceFrom}</CardTitle>
            <Pill>Into template slot</Pill>
          </div>
          <div className="rounded-[10px] bg-background px-3 py-3 text-[13px] leading-[1.55]">{f.voice}</div>
          <div className="text-[12px] text-faint">{f.guardrails}</div>
          <CardTitle>Skills</CardTitle>
          <div className="flex flex-col">
            {f.skills.map((s) => (
              <div key={s.name} className="flex items-center justify-between gap-2 border-b py-1.5 text-[13px] last:border-b-0">
                <span className="font-mono text-[12.5px]">{s.name}</span>
                <Pill tone={s.tone}>{s.status}</Pill>
              </div>
            ))}
          </div>
        </Card>

        <Card>
          <CardTitle>Warnings</CardTitle>
          {f.warningsList.map((w) => (
            <div key={w.title} className={cn("rounded-[10px] px-3 py-2.5", w.tone === "bad" ? "bg-danger-soft" : "bg-warning-soft")}>
              <div className={cn("text-[13px] font-semibold", w.tone === "bad" ? "text-destructive" : "text-warning")}>{w.title}</div>
              <Sub className="text-[12.5px]">{w.detail}</Sub>
            </div>
          ))}
        </Card>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Btn onClick={() => go("tests")}>Create draft v1 and run QA</Btn>
        <Btn variant="secondary" onClick={() => go("create")}>Cancel</Btn>
      </div>
    </>
  )
}