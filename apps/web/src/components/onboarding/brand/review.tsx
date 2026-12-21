import { Guide } from "./guide"
import { Assets } from "./assets"
import { Palette } from "./palette"
import { useState, type ReactNode } from "react"
import { ArrowRight, ChevronDown, LockKeyhole } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { labels, type Field, type PanelProps } from "./adapter"
import { ProjectPoster } from "./visual"

const kit: Field[] = ["name", "description", "color", "voice", "language", "audience", "avoid"]
const brain: Field[] = ["contact", "hours"]

const selections = {

  language: ["English", "French", "Vietnamese"],
}

type HoursConflict = { value: string; source: string }

function Editable({ field, p, update, attempt }: PanelProps & { field: Field; attempt?: boolean }) {
  const entry = p.profile[field]
  const edit = (value: string, source = "Edited by you") =>
    update({ profile: { ...p.profile, [field]: { value, source, edited: true, version: p.version } } })
  const raw = entry?.value || ""
  const languageNames: Record<string, string> = {
    en: "English",
    vi: "Vietnamese",
    fr: "French",
    zh: "Chinese",
    ja: "Japanese",
    es: "Spanish",
    ko: "Korean",
  }
  const value =
    field === "language" && Object.hasOwn(languageNames, raw.toLowerCase())
      ? languageNames[raw.toLowerCase()]
      : raw
  const invalid = !!attempt && (field === "name" || field === "description") && !value.trim()
  const options = field === "language" ? selections[field] : null
  const source = entry?.source
  return (
    <label className="editor-field">
      <span className="flex items-center justify-between gap-2">
        {labels[field]}
        <small title={source} className="flex min-w-0 items-center gap-1 truncate">
          {entry?.edited && <LockKeyhole size={11} />}
          <span className="truncate">
            {!value
              ? field === "name" || field === "description"
                ? "Required"
                : "Optional"
              : source?.startsWith("https://")
                ? source.split("/")[2]
                : source}
          </span>
        </small>
      </span>
      {options ? (
        <span className="relative block">
          <select value={value} onChange={(e) => edit(e.target.value)}>
            {!value && <option value="">Choose one</option>}
            {value && !options.includes(value) && <option value={value}>{value}</option>}
            {options.map((o) => (
              <option key={o}>{o}</option>
            ))}
          </select>
          <ChevronDown
            aria-hidden="true"
            size={15}
            className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-stone-500"
          />
        </span>
      ) : field === "description" || field === "avoid" || field === "audience" ? (
        <Textarea
          rows={2}
          aria-invalid={invalid}
          maxLength={field === "description" ? 400 : 90}
          value={value}
          onChange={(e) => edit(e.target.value)}
          placeholder={
            field === "avoid"
              ? "Claims or phrases to avoid"
              : field === "audience"
                ? "Who you want to reach"
                : "Describe your business in your own words"
          }
        />
      ) : (
        <Input
          type="text"
          aria-invalid={invalid}
          maxLength={field === "ctaLink" ? 2048 : 400}
          value={value}
          onChange={(e) => edit(e.target.value)}
          placeholder={field === "name" ? "Your brand name" : field === "voice" ? "Describe your tone" : field === "ctaLink" ? "https://…" : "Optional"}
        />
      )}
    </label>
  )
}

export function Review({
  p,
  update,
  conflicts = [],
  kicker,
  notices,
  company = false,
}: PanelProps & { company?: boolean; conflicts?: HoursConflict[]; kicker?: string; notices?: ReactNode }) {
  const [tab, setTab] = useState("Brand Kit")
  const [attempt, setAttempt] = useState(false)
  const [conflictAttempt, setConflictAttempt] = useState(false)
  const name = p.profile.name?.value.trim() || ""
  const product = p.profile.title?.value.trim()
  const productFields: Field[] = ["title", "offer", "launchDate", "price", "ctaLink", "tagline", "subtitle", "authors"]
  const hasBusiness = company || conflicts.length > 0 || !!p.profile.hours?.value
  const description = p.profile.description?.value.trim() || ""
  const missing = !name || !description
  const [channel, setChannel] = useState("Social post")
  const direction = p.direction ?? {}
  const warm = p.profile.voice?.value === "Warm and personal"
  const english = !p.profile.language?.value || /^(en|English)$/i.test(p.profile.language.value)
  const intro = product || (english && warm ? "Meet " + name + "." : name)
  const line = direction.promise?.trim()
  const action = direction.action?.trim()
  const caption = [
    channel === "Social post" ? intro : line || name,
    channel === "Social post" ? line : undefined,
    product && description.startsWith(product) ? p.profile.subtitle?.value || p.profile.offer?.value : description,
    product && p.profile.launchDate?.value && !description.includes(p.profile.launchDate.value) ? p.profile.launchDate.value : undefined,
    p.profile.ctaLink?.value,
    direction.proof?.trim(),
    action,
  ]
    .filter(Boolean)
    .join("\n\n")
  const hours = p.profile.hours
  const hoursOptions: HoursConflict[] = [...conflicts, { value: "", source: "Leave hours out" }]
  const conflict =
    conflicts.length > 0 &&
    !hoursOptions.some(
      (option) => !!hours?.edited && hours.value === option.value && hours.source === option.source,
    )

  const chooseHours = (option: HoursConflict) =>
    update({
      profile: {
        ...p.profile,
        hours: { value: option.value, source: option.source, edited: true, version: p.version },
      },
    })

  return (
    <div className="panel compact-review">
      {kicker && <span className="intake-kicker">{kicker}</span>}
      <h1>Make it yours.</h1>
      <p className="lede">
        {company
          ? "See how your brand looks and sounds. Start with what you know and fill in the rest later."
          : "Edit the brand details before confirming. A lock marks your changes."}
      </p>
      {notices}
      {conflict && (
        <div className="warning">
          Opening hours differ. Choose a source in{" "}
          <button type="button" onClick={() => setTab("Business details")} className="underline">
            Business details
          </button>{" "}
          or leave hours out.
        </div>
      )}
      <div className="reviewGrid">
        <div>
          <div className="tabs">
            {(company
              ? ["Brand Kit", "Messaging", "Assets", "Business details"]
              : ["Brand Kit", "Product", "Assets", ...(hasBusiness ? ["Business details"] : [])]
            ).map((t) => (
              <button type="button" key={t} aria-pressed={tab === t} onClick={() => setTab(t)}>
                {t}
              </button>
            ))}
          </div>
          <div key={tab} className="arrival grid gap-5">
            {tab === "Brand Kit" && (
              <div className="brand-form">
                {kit.map((field) =>
                  field === "color" ? (
                    <Palette key={field} p={p} update={update} />
                  ) : (
                    <Editable key={field} attempt={attempt} p={p} update={update} field={field} />
                  ),
                )}
              </div>
            )}
            {company && tab === "Messaging" && (
              <>
                <p>Give your team a clear message to share. Try a line below and see it in your sample.</p>
                {[
                  [
                    "promise",
                    "What makes your brand different?",
                    "e.g. Seasonal flowers picked the morning they arrive",
                  ],
                  ["proof", "What backs that up?", "A detail or result you can stand behind"],
                  ["action", "What should people do next?", "e.g. Explore this week’s bouquets"],
                ].map(([key, label, hint]) => (
                  <label key={key} className="editor-field">
                    {label}
                    <Textarea
                      rows={2}
                      maxLength={180}
                      placeholder={hint}
                      value={direction[key] ?? ""}
                      onChange={(e) => update({ direction: { ...direction, [key]: e.target.value } })}
                    />
                  </label>
                ))}
              </>
            )}
            {tab === "Product" && (
              <>
                <p className="text-sm">Check the launch details against your sources. Clear anything you can’t confirm.</p>
                <div className="brand-form">
                  {productFields.map((field) => <Editable key={field} field={field} p={p} update={update} />)}
                  {!hasBusiness && <Editable field="contact" p={p} update={update} />}
                </div>
              </>
            )}
            {tab === "Assets" && <Assets company={company} p={p} update={update} />}
            {tab === "Business details" && (
              <>
                <p>Check the contact details and opening hours. Leave out anything you can’t verify.</p>
                {brain.map((field) => (
                  <Editable key={field} field={field} p={p} update={update} />
                ))}
                {conflicts.length > 0 && (
                  <div className="grid gap-2">
                    <strong>Which hours should we keep?</strong>
                    {hoursOptions.map((option, i) => {
                      const selected =
                        !!hours?.edited && hours.value === option.value && hours.source === option.source
                      return (
                        <button
                          type="button"
                          className="option"
                          key={option.source + ":" + option.value + ":" + i}
                          aria-pressed={selected}
                          onClick={() => chooseHours(option)}
                        >
                          {option.value || "Leave hours out"}{" "}
                          <small>{option.value ? option.source : ""}</small>
                        </button>
                      )
                    })}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
        <aside className="previewBox">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="intake-kicker">Live preview</span>
            {company && <Guide p={p} update={update} caption={caption} channel={channel} />}
          </div>
          <ProjectPoster p={p} profile={p.profile} />
          <div className="paper">
            {company ? (
              <div className="tabs" aria-label="Sample content">
                {["Social post", "Email"].map((option) => (
                  <button
                    key={option}
                    type="button"
                    aria-pressed={option === channel}
                    onClick={() => setChannel(option)}
                  >
                    {option}
                  </button>
                ))}
              </div>
            ) : (
              <strong>Sample caption</strong>
            )}
            {company && channel === "Email" && <small>Subject and opening lines</small>}
            <p className="mt-2 whitespace-pre-line">
              {missing ? "Add a name and description to preview your copy." : caption}
            </p>
          </div>
          {!company && <small className="text-balance">Review the Product tab before confirming dates, prices and links.</small>}
        </aside>
      </div>
      <div className="dock">
        {attempt && missing ? (
          <span role="alert" className="text-red-700">
            Add your name and description.
          </span>
        ) : conflictAttempt && conflict ? (
          <span role="alert" className="text-red-700">
            Choose opening hours or leave them out in Business details.
          </span>
        ) : (
          <span>
            {company
              ? "Your images will appear in Company Assets. Client projects stay separate."
              : "Confirming saves a private version only."}
          </span>
        )}
        <Button
          type="button"
          className="primary"
          onClick={() => {
            if (missing) {
              setConflictAttempt(false)
              setTab("Brand Kit")
              setAttempt(true)
              window.scrollTo(0, 0)
              return
            }
            if (conflict) {
              setAttempt(false)
              setTab("Business details")
              setConflictAttempt(true)
              return
            }
            update({ step: "crew" })
          }}
        >
          {company ? "Save Brand Kit" : "Confirm brand"} <ArrowRight />
        </Button>
      </div>
    </div>
  )
}
