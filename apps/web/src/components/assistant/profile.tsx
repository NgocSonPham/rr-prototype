"use client"
import { useState, useRef } from "react"
import { ArrowRight, Bot, ClipboardCheck, Lightbulb, MessageCircle, NotebookPen, Sun } from "lucide-react"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { colors, Portrait } from "./portrait"
import { useAssistant, type Profile } from "./state"
import { cleanName, validName } from "@/app/api/assistant/intent"

function useProfile(initial: Profile) {
  const { save } = useAssistant()!
  const [form, set] = useState(initial)
  const [busy, pending] = useState(false)
  const [error, fail] = useState("")
  const name = cleanName(form.name)
  const valid = validName(name)
  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!valid || busy) return
    pending(true)
    try {
      await save({ ...form, name })
    } catch (e) {
      fail((e as Error).message)
    } finally {
      pending(false)
    }
  }
  return {
    form,
    set,
    busy,
    submit,
    valid,
    error: form.name && !valid ? "Use 1–32 characters. Start with a letter or number." : error,
  }
}

export function Welcome() {
  const { name } = useAssistant()!
  const [step, move] = useState(0)
  const heading = useRef<HTMLHeadingElement>(null)
  const { form, set, submit, valid, error, busy } = useProfile({ name: "", avatar: 0, bio: "", revision: 0 })
  const scenes = [
    [
      "MEET YOUR ASSISTANT",
      "Hi, " + name + ". I’m here for you.",
      "Bring me a question, a half-formed idea, or a day that feels a little too full. We can start anywhere.",
      MessageCircle,
      Bot,
      "Let’s get started",
    ],
    [
      "THINK TOGETHER",
      "A thought is enough.",
      "Jot it down privately or brainstorm with me. You choose which notes to share and which ideas to take further.",
      NotebookPen,
      Lightbulb,
      "What else?",
    ],
    [
      "YOUR DAILY BRIEF",
      "Start with what changed.",
      "I’ll bring you one useful update with its source. You can ask for ideas or a plan. You decide what happens next.",
      Sun,
      ClipboardCheck,
      "One last thing",
    ],
    [
      "MAKE IT YOURS",
      "What would you like to call me?",
      "Pick a name you like. You can change it anytime in chat or in my profile.",
      Bot,
      MessageCircle,
      "",
    ],
  ] as const
  const [tag, title, copy, Left, Right, next] = scenes[step]
  function go(index: number) {
    move(index)
    requestAnimationFrame(() => heading.current?.focus())
  }
  return (
    <main className="rr-personal">
      <div className="personal-home" style={{ padding: 0 }}>
        <div className="welcome" style={{ minHeight: "100dvh" }}>
          {step > 0 && (
            <button className="go-back" disabled={busy} onClick={() => go(step - 1)}>
              ← Back
            </button>
          )}
          <div className="story-top" role="img" aria-label={"Step " + (step + 1) + " of 4"}>
            {scenes.map(([key], i) => (
              <span key={key} className={i <= step ? "read" : ""} />
            ))}
          </div>
          <div key={tag} className={"scene " + (!next ? "naming" : "")}>
            <div className="art" aria-hidden>
              <span className="spark">✦</span>
              <span className="spark last">✦</span>
              <span className="float-icon">
                <Left />
              </span>
              <Portrait />
              <span className="float-icon right">
                <Right />
              </span>
            </div>
            <div className="overline">{tag}</div>
            <h2 tabIndex={-1} ref={heading} className="outline-none wrap-anywhere">
              {title}
            </h2>
            <p>{copy}</p>
            {step === 1 && (
              <div className="example">
                <Lightbulb />
                Example · When will my order arrive? Turn that customer question into a short delivery video.
              </div>
            )}
            {step === 2 && (
              <div className="example">
                <Sun />
                Example · Delivery came up in 5 customer chats today, up from 2 yesterday. Draft a delivery FAQ?
              </div>
            )}
            <div>
              {next ? (
                <button className="primary continue" onClick={() => go(step + 1)}>
                  {next}
                  <ArrowRight />
                </button>
              ) : (
                <form id="nameForm" onSubmit={submit}>
                  <input
                    id="firstName"
                    aria-label="Assistant name"
                    required
                    autoComplete="off"
                    placeholder="Name your assistant"
                    value={form.name}
                    onChange={(e) => set({ ...form, name: e.target.value })}
                  />
                  <div className="choices">
                    {["Ikigai", "Nova"].map((n) => (
                      <button key={n} type="button" onClick={() => set({ ...form, name: n })}>
                        {n}
                      </button>
                    ))}
                  </div>
                  <div className="name-error" role="status">
                    {error}
                  </div>
                  <button className="primary continue" disabled={!valid || busy}>
                    Meet my assistant <ArrowRight />
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      </div>
    </main>
  )
}

export function ProfileDialog({ profile }: { profile: Profile }) {
  const { edit } = useAssistant()!
  const { form, set, busy, error, valid, submit } = useProfile(profile)
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!busy) edit(open)
      }}
    >
      <DialogContent className="rr-personal" aria-describedby={undefined}>
        <DialogTitle>Assistant profile</DialogTitle>
        <form id="agentForm" onSubmit={submit}>
          <div className="avatar-row">
            {colors.map(([label], index) => (
              <button
                key={label}
                type="button"
                aria-label={label}
                aria-pressed={form.avatar === index}
                onClick={() => set({ ...form, avatar: index })}
              >
                <Portrait index={index} />
              </button>
            ))}
          </div>
          <label>
            Name
            <input required value={form.name} onChange={(e) => set({ ...form, name: e.target.value })} />
          </label>
          <label>
            Bio
            <textarea
              rows={3}
              maxLength={240}
              value={form.bio}
              onChange={(e) => set({ ...form, bio: e.target.value })}
            />
          </label>
          <small>{form.bio.length}/240</small>
          <p role="alert">{error}</p>
          <footer>
            <button type="button" disabled={busy} onClick={() => edit(false)}>
              Cancel
            </button>
            <button className="primary" disabled={busy || !valid}>
              Save
            </button>
          </footer>
        </form>
      </DialogContent>
    </Dialog>
  )
}
