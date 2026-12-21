"use client"
import type * as React from "react"
import { useRef, useState } from "react"
import { AgentArt } from "../agent-art"
import { FIXED_AGENT_TEAM } from "../shell/agent-team"
import { OnboardingHeader } from "./onboarding-header"
import { ArrowRight } from "lucide-react"
import { AgentAvatar } from "@/components/agent"
import "./brand/brand.css"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { type Company, slugify, validOrg } from "@/lib/entry-path"
import { IS_MOCK } from "@/lib/data/client"
import { runDemo } from "@/lib/mock/demo-runner"
import { CompanyNameConflict, createCompany, directory } from "@/lib/data/entry"

export function CreateCompany({
  uid,
  orgs,
  initialName,
  onReady,
}: {
  uid: string
  orgs: Company[]
  initialName?:string
  onReady: (orgs: Company[], org: Company) => void
}) {
  const [name, setName] = useState(initialName ?? (IS_MOCK ? "WorkOptional.ai" : ""))
  const attempt = useRef("")
  const [busy, setBusy] = useState("")
  const [saved, setSaved] = useState("")
  const [error, setError] = useState("")
  const pending = useRef(false)

  async function submit(event: React.SyntheticEvent) {
    event.preventDefault()
    if (pending.current || busy) return
    const trimmed = name.trim() || (IS_MOCK ? "WorkOptional.ai" : "")
    if (!trimmed) return setError("Enter your company name.")
    const base = slugify(trimmed)
    const alternative = () =>
      (validOrg(base) ? base.slice(0, 44).replace(/-$/, "") : "company") +
      "-" +
      crypto.randomUUID().slice(0, 8)
    attempt.current ||= validOrg(base) ? base : alternative()
    setError("")
    pending.current = true
    try {
      if (IS_MOCK) {
        await runDemo(["Creating your company…", "Preparing your Brand Kit…"], setBusy)
        const [demo] = await directory(uid)
        const company = { ...demo, name: trimmed }
        onReady([company], company)
        return
      }
      setBusy("Creating your company")
      let id = saved
      if (!id) {
        for (let i = 0; i < 4; i++) {
          try {
            id = await createCompany(trimmed, attempt.current)
            break
          } catch (error) {
            if (error instanceof CompanyNameConflict) {
              attempt.current = alternative()
              continue
            }
            const rows = await directory(uid).catch(() => [])
            const match = rows.find(
              (row) =>
                row.slug === attempt.current &&
                row.name === trimmed &&
                row.canCreate &&
                !orgs.some((org) => org.id === row.id),
            )
            if (!match) throw error
            id = match.id
            break
          }
        }
        if (!id) throw Error("We couldn’t create your company. Please try again.")
        setSaved(id)
        window.history.replaceState(null, "", "/" + attempt.current)
      }
      setBusy("Checking your access")
      const rows = await directory(uid)
      const verified = rows.find((row) => row.id === id && row.slug === attempt.current)
      if (!verified) {
        setError("We could not verify your company. Please try again")
        return
      }
      onReady(rows, verified)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again")
    } finally {
      pending.current = false
      setBusy("")
    }
  }
  return (
    <div className="rr-intake">
      <OnboardingHeader step={1}/>
      <main className="mx-auto w-full max-w-[1160px] px-5 md:px-9">
          {orgs.length > 0 && (
            <a
              href="/app?companies=1"
              aria-disabled={busy ? "true" : undefined}
              onClick={(event) => {
                if (busy) event.preventDefault()
              }}
            >
              <span>← All companies</span>
            </a>
          )}
        <section className="split source-split">
          <div className="copy source-form arrival">
            <span className="intake-kicker">Your marketing team</span>
            <h1>What’s your company called?</h1>
            <p className="lede">
              Just your company name is enough to start. You’ll shape your Brand Kit right after.
            </p>
              <form className="flex flex-col gap-3" onSubmit={submit}>
                <label className="source-field">
                  Company name
                  <Input
                    readOnly={Boolean(busy || saved)}
                    required={!IS_MOCK}
                    placeholder="e.g. Northwind Studio"
                    autoComplete="organization"
                    maxLength={90}
                    value={name}
                    onChange={(event) => {
                      attempt.current = ""
                      setName(event.target.value)
                      setError("")
                    }}
                  />
                </label>
                {error && (
                  <p role="alert" className="warning">
                    {error}
                  </p>
                )}
                <Button className="primary source-submit" type="submit" disabled={(!IS_MOCK && !name.trim()) || Boolean(busy)} aria-busy={Boolean(busy)}>
                  {busy ? <span role="status">{IS_MOCK ? busy : "Preparing your Brand Kit…"}</span> : saved ? "Try again" : "Continue to Brand Kit"}
                  <ArrowRight />
                </Button>
              </form>
          </div>
          <aside className="showcase studio-team" aria-hidden="true">
            <div className="studio-wheel">
              {FIXED_AGENT_TEAM.slice(1).map((agent, i) => (
                <div
                  className="studio-ray"
                  key={agent.id}
                  style={{ transform: "rotate(" + (i * 360 / 7 - 90) + "deg)" }}
                >
                  <i style={{ animationDelay: i * 0.72 + "s" }} />
                  <div style={{ transform: "rotate(" + (90 - i * 360 / 7) + "deg)" }}>
                    <AgentArt id={agent.id} size={56} />
                  </div>
                </div>
              ))}
            </div>
            <div className="orbit" aria-hidden="true" />
            <div className="chief-portrait">
              <AgentAvatar id="chief" size={82} />
            </div>
          </aside>
        </section>
      </main>
    </div>
  )
}
