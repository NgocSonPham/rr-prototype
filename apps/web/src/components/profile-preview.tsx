"use client"

// A proposed Facebook Page or LinkedIn profile (a "profile kit", content_items
// kind = 'profile') drawn close to how the platform shows it, then the plain
// fields to copy into the platform by hand and the manual steps. Nothing here
// changes the real page: the owner applies an approved kit himself.

import * as React from "react"
import { ExternalLinkIcon, GlobeIcon, ImageIcon, MapPinIcon } from "lucide-react"
import { profileFields, type ProfileKit } from "../lib/data/content-items"
import { cn } from "../lib/utils"
import { FacebookPreview } from "./facebook-preview"
import { Checkbox } from "./ui/checkbox"
import { CopyButton } from "./views/inbox-renderers"

function initialsOf(name: string): string {
  return name.split(/\s+/).filter(Boolean).map((w) => w[0]!.toUpperCase()).join("").slice(0, 2)
}

const GRADIENT = "linear-gradient(135deg, var(--primary) 0%, color-mix(in oklab, var(--primary) 45%, #0f172a) 100%)"

function Cover({ url, note, ratio, label }: { url?: string; note?: string; ratio: string; label: string }) {
  return (
    <div className="relative w-full overflow-hidden" style={{ aspectRatio: ratio, background: url ? "#e4e6eb" : GRADIENT }}>
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt={label} className="h-full w-full object-cover" />
      ) : (
        note && (
          <div className="absolute inset-x-0 bottom-0 flex items-start gap-1.5 bg-black/35 px-3 py-1.5 text-[11.5px] leading-4 text-white">
            <ImageIcon className="mt-px size-3.5 shrink-0" aria-hidden />
            <span className="line-clamp-2">{label}: {note}</span>
          </div>
        )
      )}
    </div>
  )
}

function Photo({ url, name, className }: { url?: string; name: string; className: string }) {
  return url ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={url} alt="" className={cn("relative z-10 shrink-0 rounded-full object-cover ring-4 ring-white", className)} />
  ) : (
    <span className={cn("relative z-10 grid shrink-0 place-items-center rounded-full font-bold text-white ring-4 ring-white", className)} style={{ background: GRADIENT }}>{initialsOf(name) || "?"}</span>
  )
}

const FB_FONT = { fontFamily: '"Segoe UI Historic", "Segoe UI", Helvetica, Arial, sans-serif' }
const LI_FONT = { fontFamily: '-apple-system, system-ui, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", sans-serif' }

/** A Facebook Page's header, Intro card, About and the pinned post, as a visitor sees it. */
export function FacebookPageProfilePreview({ kit, fallbackName }: { kit: ProfileKit; fallbackName: string }) {
  const name = kit.name ?? fallbackName
  return (
    <div className="flex flex-col gap-3" data-testid="facebook-profile-preview">
      <div className="mx-auto w-full max-w-[640px] overflow-hidden rounded-lg bg-white text-[#080809] shadow-[0_1px_2px_rgba(0,0,0,0.2)]" style={FB_FONT}>
        <Cover url={kit.coverImageUrl} note={kit.coverImageNote} ratio="2.7 / 1" label="Cover photo" />
        <div className="px-4 pb-3">
          <div className="relative z-10 -mt-10 flex flex-wrap items-end gap-3">
            <Photo url={kit.profileImageUrl} name={name} className="size-[88px] text-[26px]" />
            <div className="min-w-0 flex-1 pb-1">
              <div className="truncate text-[22px] leading-7 font-bold">{name}</div>
              <div className="text-[13px] text-[#65686c]">{kit.category ? `${kit.category} · ` : ""}0 followers</div>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap gap-2 text-[14px] font-semibold">
            {kit.cta && (
              <span className="inline-flex h-9 items-center gap-1.5 rounded-md bg-[#0866ff] px-3 text-white" title={kit.cta.url}>
                <ExternalLinkIcon className="size-4" aria-hidden />{kit.cta.label}
              </span>
            )}
            <span className="inline-flex h-9 items-center rounded-md bg-[#e2e5e9] px-3">👍 Like</span>
            <span className="inline-flex h-9 items-center rounded-md bg-[#e2e5e9] px-3">💬 Message</span>
          </div>
          {kit.profileImageNote && !kit.profileImageUrl && <p className="mt-2 text-[11.5px] text-[#65686c]">Profile photo: {kit.profileImageNote}</p>}
        </div>
        <div className="flex gap-4 border-t border-[#ced0d4] px-4 text-[14px] font-semibold text-[#65686c]">
          <span className="border-b-[3px] border-[#0866ff] py-2.5 text-[#0866ff]">Posts</span>
          <span className="py-2.5">About</span>
          <span className="py-2.5">Photos</span>
        </div>
        <div className="grid gap-3 bg-[#f0f2f5] p-3">
          <div className="rounded-lg bg-white p-3">
            <div className="text-[17px] font-bold">Intro</div>
            {kit.bio ? <p className="mt-2 text-center text-[15px] leading-5 whitespace-pre-wrap">{kit.bio}</p> : <p className="mt-2 text-[13px] text-[#65686c]">No intro yet.</p>}
            <div className="mt-3 flex flex-col gap-1.5 text-[14px]">
              {kit.category && <span className="flex items-center gap-2"><span aria-hidden>ℹ️</span><span><b>Page</b> · {kit.category}</span></span>}
              {kit.location && <span className="flex items-center gap-2"><MapPinIcon className="size-4 text-[#65686c]" aria-hidden />{kit.location}</span>}
              {kit.website && <span className="flex items-center gap-2"><GlobeIcon className="size-4 text-[#65686c]" aria-hidden /><span className="truncate text-[#0064d1]">{kit.website}</span></span>}
            </div>
          </div>
          {kit.about && (
            <div className="rounded-lg bg-white p-3">
              <div className="text-[17px] font-bold">About</div>
              <p className="mt-2 text-[15px] leading-5 whitespace-pre-wrap break-words">{kit.about}</p>
            </div>
          )}
        </div>
      </div>
      {kit.pinnedPost && (
        <div className="rounded-xl bg-[#f0f2f5] py-3">
          <div className="mb-2 text-center text-[12px] font-semibold text-[#65686c]">📌 Pinned post</div>
          <FacebookPreview post={{ pageName: name, pageInitials: initialsOf(name), text: kit.pinnedPost, ...(kit.profileImageUrl ? { avatarUrl: kit.profileImageUrl } : {}) }} />
        </div>
      )}
    </div>
  )
}

/** A LinkedIn profile's top card, About and Featured, as a visitor sees it. */
export function LinkedInProfilePreview({ kit, fallbackName }: { kit: ProfileKit; fallbackName: string }) {
  const name = kit.name ?? fallbackName
  return (
    <div className="mx-auto flex w-full max-w-[640px] flex-col gap-2 rounded-xl bg-[#f4f2ee] p-2 text-[rgba(0,0,0,0.9)]" style={LI_FONT} data-testid="linkedin-profile-preview">
      <div className="overflow-hidden rounded-lg border border-[#e0dfdc] bg-white">
        <Cover url={kit.coverImageUrl} note={kit.coverImageNote} ratio="4 / 1" label="Banner" />
        <div className="px-4 pb-4">
          <Photo url={kit.profileImageUrl} name={name} className="-mt-14 size-[112px] text-[32px]" />
          <div className="mt-2 text-[22px] leading-7 font-semibold">{name}</div>
          {kit.headline && <div className="mt-0.5 text-[15px] leading-5">{kit.headline}</div>}
          <div className="mt-1 text-[13px] text-[rgba(0,0,0,0.6)]">
            {kit.location && <>{kit.location} · </>}
            <span className="font-semibold text-[#0a66c2]">Contact info</span>
          </div>
          {kit.website && <div className="mt-1 truncate text-[13px] font-semibold text-[#0a66c2]">{kit.website}</div>}
          <div className="mt-3 flex flex-wrap gap-2 text-[15px] font-semibold">
            {kit.cta && (
              <span className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[#0a66c2] px-4 text-[#0a66c2]" title={kit.cta.url}>
                {kit.cta.label}<ExternalLinkIcon className="size-3.5" aria-hidden />
              </span>
            )}
            <span className="inline-flex h-8 items-center rounded-full bg-[#0a66c2] px-4 text-white">Follow</span>
            <span className="inline-flex h-8 items-center rounded-full border border-[rgba(0,0,0,0.6)] px-4 text-[rgba(0,0,0,0.6)]">Message</span>
          </div>
          {kit.profileImageNote && !kit.profileImageUrl && <p className="mt-2 text-[11.5px] text-[rgba(0,0,0,0.6)]">Profile photo: {kit.profileImageNote}</p>}
        </div>
      </div>
      {(kit.about || kit.bio) && (
        <div className="rounded-lg border border-[#e0dfdc] bg-white p-4">
          <div className="text-[20px] font-semibold">About</div>
          <p className="mt-2 text-[14px] leading-5 whitespace-pre-wrap break-words">{kit.about ?? kit.bio}</p>
        </div>
      )}
      {kit.featured && kit.featured.length > 0 && (
        <div className="rounded-lg border border-[#e0dfdc] bg-white p-4">
          <div className="text-[20px] font-semibold">Featured</div>
          <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
            {kit.featured.map((f, i) => (
              <div key={`${f.title}-${i}`} className="flex w-[220px] shrink-0 flex-col overflow-hidden rounded-lg border border-[#e0dfdc]">
                <div className="h-[72px]" style={{ background: GRADIENT }} aria-hidden />
                <div className="p-2.5">
                  <div className="line-clamp-2 text-[14px] leading-5 font-semibold">{f.title}</div>
                  {f.description && <div className="mt-0.5 line-clamp-2 text-[12px] leading-4 text-[rgba(0,0,0,0.6)]">{f.description}</div>}
                  {f.url && <div className="mt-1 truncate text-[12px] text-[rgba(0,0,0,0.6)]">{f.url.replace(/^https?:\/\//, "")}</div>}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

/** The plain fields to copy (with the platform's limits) and the manual steps. */
export function ProfileFields({ kit, storageKey }: { kit: ProfileKit; storageKey?: string }) {
  const fields = profileFields(kit)
  const [done, setDone] = React.useState<Set<number>>(() => {
    if (!storageKey || typeof window === "undefined") return new Set()
    try {
      return new Set(JSON.parse(window.localStorage.getItem(storageKey) ?? "[]") as number[])
    } catch {
      return new Set()
    }
  })
  const toggle = (i: number, on: boolean) => {
    setDone((prev) => {
      const next = new Set(prev)
      if (on) next.add(i)
      else next.delete(i)
      if (storageKey) {
        try {
          window.localStorage.setItem(storageKey, JSON.stringify([...next]))
        } catch {
          /* ignore */
        }
      }
      return next
    })
  }
  return (
    <div className="flex flex-col gap-4" data-testid="profile-fields">
      <div>
        <div className="text-[13px] font-semibold">Fields to copy</div>
        {fields.length === 0 ? (
          <p className="mt-1 text-[12.5px] text-muted-foreground">This kit has no fields yet.</p>
        ) : (
          <div className="mt-2 divide-y rounded-xl border bg-card">
            {fields.map((f) => {
              const over = f.limit !== undefined && f.value.length > f.limit
              return (
                <div key={f.key} className="flex items-start gap-3 px-3 py-2.5">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 text-[12px]">
                      <span className="font-medium text-muted-foreground">{f.label}</span>
                      <span className={cn("tabular-nums", over ? "font-semibold text-destructive" : "text-faint")}>
                        {f.value.length}{f.limit !== undefined ? ` / ${f.limit}` : ""} chars{over ? " · too long" : ""}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[13px] leading-5 whitespace-pre-wrap break-words">{f.value}</p>
                  </div>
                  <CopyButton text={f.value} className="mt-0.5" label="Copy" />
                </div>
              )
            })}
          </div>
        )}
      </div>
      {kit.checklist && kit.checklist.length > 0 && (
        <div>
          <div className="text-[13px] font-semibold">Steps to do by hand</div>
          <ul className="mt-2 flex flex-col gap-1.5">
            {kit.checklist.map((step, i) => (
              <li key={`${i}-${step}`}>
                <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border bg-card px-3 py-2 text-[13px] leading-5">
                  <Checkbox checked={done.has(i)} onCheckedChange={(v) => toggle(i, v === true)} className="mt-0.5" aria-label={step} />
                  <span className={cn(done.has(i) && "text-muted-foreground line-through")}>{step}</span>
                </label>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

/** The kit's platform preview. */
export function ProfilePreview({ kit, fallbackName }: { kit: ProfileKit; fallbackName: string }) {
  return kit.platform === "linkedin" ? <LinkedInProfilePreview kit={kit} fallbackName={fallbackName} /> : <FacebookPageProfilePreview kit={kit} fallbackName={fallbackName} />
}
