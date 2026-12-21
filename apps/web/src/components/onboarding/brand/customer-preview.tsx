"use client"

import { IS_MOCK } from "@/lib/data/client"

import { useEffect, useState } from "react"
import { Eye, Globe } from "lucide-react"
import type { Project } from "./adapter"
import { gallery } from "./media"
import { AssetImage } from "./visual"
import { BrandEmblem, brandInitial, safeHex } from "./logo-engine"
import {
  findUploadedLogo,
  generateBrandCopy,
  WORKOPTIONAL_THEMES,
  themeByIndex,
  type BrandStudioState,
  type LogoSymbol,
  type LogoTreatment,
  type SocialChannel,
} from "./studio-engine"

const CHANNELS: { id: SocialChannel; label: string; glyph: string }[] = [
  { id: "fb", label: "Facebook", glyph: "f" },
  { id: "li", label: "LinkedIn", glyph: "in" },
  { id: "ig", label: "Instagram", glyph: "◎" },
]

const ROTATE_MS = 3500

export type CustomerPreviewProps = {
  artworkFont?: string
  project: Project
  studio: BrandStudioState
  /** Live override during an active interview question so typing/selecting reflects immediately. */
  draftOverride?: Partial<{
    offer: string
    audience: string
    voice: string
    goal: string
  }>
  compactHeading?: boolean
}

export function CustomerPreview({
  artworkFont,
  project,
  studio,
  draftOverride,
  compactHeading = false,
}: CustomerPreviewProps) {
  const [channel, setChannel] = useState<SocialChannel>("fb")
  const [hovered,setHovered] = useState(false)
  const [restart,setRestart] = useState(0)
  const [reduced, setReduced] = useState(() => {
    if (typeof window === "undefined") return false
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches
  })

  useEffect(() => {
    if (typeof window === "undefined") return
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)")
    const onChange = () => {
      setReduced(mq.matches)
    }
    mq.addEventListener("change", onChange)
    return () => mq.removeEventListener("change", onChange)
  }, [])

  useEffect(() => {
    if (hovered || reduced || artworkFont) return
    const timer = window.setInterval(() => {
      if (document.hidden) return
      setChannel((prev) => {
        const index = CHANNELS.findIndex(({ id }) => id === prev)
        return CHANNELS[(index + 1) % CHANNELS.length].id
      })
    }, ROTATE_MS)
    return () => window.clearInterval(timer)
  }, [hovered, reduced, artworkFont, restart])

  const theme = IS_MOCK ? WORKOPTIONAL_THEMES[studio.themeIndex] : themeByIndex(studio.themeIndex)
  const name = project.profile.name?.value?.trim() || project.name || "Your brand"
  const primary = safeHex(project.profile.color?.value, theme.primary)
  const accent = safeHex(project.profile.color?.accents?.[0], theme.accent)
  const paper = theme.paper
  const { logos, images } = gallery(project)
  const uploadedLogo = findUploadedLogo(logos, studio)
  const activeTrial =
    studio.activeTrialIndex != null && studio.logoTrials?.[studio.activeTrialIndex]
      ? studio.logoTrials[studio.activeTrialIndex]
      : null
  const showConcept = !uploadedLogo && studio.logoMode === "concept" && !!studio.logoSymbol
  const emblemSymbol: LogoSymbol = activeTrial?.symbol ?? studio.logoSymbol ?? "spark"
  const emblemTreatment: LogoTreatment = activeTrial?.treatment ?? studio.logoTreatment ?? theme.defaultTreatment
  const emblemFrame: 0 | 1 | 2 = activeTrial?.frame ?? 0

  const copy = generateBrandCopy({
    name,
    offer: draftOverride?.offer !== undefined ? draftOverride.offer : project.profile.description?.value,
    audience: draftOverride?.audience !== undefined ? draftOverride.audience : project.profile.audience?.value,
    voice: draftOverride?.voice !== undefined ? draftOverride.voice : project.profile.voice?.value,
    goal: draftOverride?.goal !== undefined ? draftOverride.goal : studio.goal || project.direction?.action,
    tagline: studio.tagline || project.direction?.promise,
    themeIndex: studio.themeIndex,
    customDrafts: studio.socialDrafts,
    emailDraft: studio.emailDraft,
    heroDraft: studio.heroDraft,
  })

  const postText = copy.channels[channel]
  const isInsta = channel === "ig"
  const isLinkedIn = channel === "li"
  const channelLabel = CHANNELS.find((c) => c.id === channel)?.label ?? "Facebook"

  const avatar = uploadedLogo ? (
    <span className={`studio-avatar studio-avatar-img ${isLinkedIn ? "is-square" : ""}`}>
      <AssetImage project={project} file={uploadedLogo} contain />
    </span>
  ) : showConcept ? (
    <span className="studio-avatar-emblem">
      <BrandEmblem
        symbol={emblemSymbol}
        treatment={emblemTreatment}
        color={primary}
        name={name}
        frame={emblemFrame}
        className="studio-emblem"
        ariaHidden
      />
    </span>
  ) : (
    <span
      className={`studio-monogram ${isLinkedIn ? "is-square" : ""}`}
      style={{ background: primary, fontFamily: theme.fontStack }}
      aria-hidden="true"
    >
      {brandInitial(name)}
    </span>
  )

  const artBlock = (
    <div
      className={`studio-art art-${studio.themeIndex}`}
      style={
        {
          "--studio-paper": paper,
          "--studio-accent": accent,
          "--studio-main": primary,
          "--studio-face": artworkFont || theme.fontStack,
        } as React.CSSProperties
      }
    >
      {images[0] ? (
        <div className="studio-art-photo">
          <AssetImage project={project} file={images[0]} />
          <div className="studio-art-scrim" aria-hidden="true" style={{background:"linear-gradient(90deg,rgba(7,17,36,.95),rgba(7,17,36,.78) 58%,transparent),linear-gradient(145deg,"+primary+"52, transparent)"}}/>
        </div>
      ) : (
        <div className="studio-bloom" aria-hidden="true">
          {Array.from({ length: 12 }, (_, i) => (
            <i key={i} style={{ "--angle": `${i * 30}deg` } as React.CSSProperties} />
          ))}
        </div>
      )}
      {uploadedLogo ? (
        <span className="studio-art-logo">
          <AssetImage project={project} file={uploadedLogo} contain />
        </span>
      ) : showConcept ? (
        <span className="studio-art-logo-svg">
          <BrandEmblem
            symbol={emblemSymbol}
            treatment={emblemTreatment}
            color={primary}
            name={name}
            frame={emblemFrame}
            className="studio-emblem"
            ariaHidden
          />
        </span>
      ) : null}
      <div className={`studio-headline ${name.length > 22 ? "is-long" : ""} ${images[0] ? "on-photo" : ""}`}>
        <span>{studio.tagline || project.direction?.promise || "Hello from"}</span>
        {name}
      </div>
    </div>
  )

  if (artworkFont) return artBlock
  const textBlock = <div className="studio-posttext">{postText}</div>

  return (
    <aside onMouseEnter={()=>setHovered(true)} onMouseLeave={()=>setHovered(false)} className="studio-feed" aria-label="Customer preview across channels">
      <strong className={`studio-customer ${compactHeading ? "is-compact" : ""}`}>
        How customers will see you
      </strong>
      <div className="studio-switches" role="group" aria-label="Preview channel">
        {CHANNELS.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={channel === item.id}
            onClick={() => {
              setRestart(n=>n+1)
              setChannel(item.id)
            }}
          >
            <b className={`ch-${item.id}`} aria-hidden="true">
              {item.glyph}
            </b>
            {item.label}
          </button>
        ))}
      </div>

      <div className={`studio-post ch-post-${channel}`}>
        <div className="studio-byline">
          {avatar}
          <div className="min-w-0 flex-1">
            <strong title={name}>{name}</strong>
            {!isInsta && (
              <small>
                {isLinkedIn ? "Company post" : "Just now"} · <Globe size={12} aria-hidden="true" />
              </small>
            )}
          </div>
          <span className="studio-dots" aria-hidden="true">
            •••
          </span>
        </div>

        {textBlock}
        {artBlock}

        <div className="studio-reactions" aria-hidden="true">
          {isInsta ? (
            <span>♡ &nbsp; ◯ &nbsp; ↗</span>
          ) : isLinkedIn ? (
            <span className="studio-react-row">
              <span>Like</span>
              <span>Comment</span>
              <span>Repost</span>
              <span>Send</span>
            </span>
          ) : (
            <span className="studio-react-row">
              <span>Like</span>
              <span>Comment</span>
              <span>Share</span>
            </span>
          )}
        </div>
      </div>

      <small className="studio-cap">
        <Eye size={13} aria-hidden="true" /> Preview only · Not published to {channelLabel}
      </small>
    </aside>
  )
}
