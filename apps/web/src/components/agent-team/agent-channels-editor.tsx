"use client"

import * as React from "react"
import { GlobeIcon, MailIcon, SendIcon, ShieldCheckIcon } from "lucide-react"
import { cn } from "../../lib/utils"
import { ResizableSplitPane } from "../shell/resizable-split-pane"
import type {
  AgentChannelBinding,
  AgentChannelKind,
  EmailChannelConfig,
  TelegramChannelConfig,
} from "./agent-studio-types"
import { CocoWebsitesManager, type WebsiteStudioSubTab } from "./coco-website-studio"
import { useCocoWebsites } from "./coco-websites-store"

const CHANNEL_META: Readonly<
  Record<AgentChannelKind, { label: string; icon: React.ElementType; subtitle: string }>
> = {
  website: {
    label: "Website",
    icon: GlobeIcon,
    subtitle: "Embedded website chat widget",
  },
  email: {
    label: "Email",
    icon: MailIcon,
    subtitle: "Shared support inbox replies",
  },
  telegram: {
    label: "Telegram",
    icon: SendIcon,
    subtitle: "Telegram bot DMs & mentions",
  },
}

function channelIdentifier(channel: AgentChannelBinding): string {
  switch (channel.kind) {
    case "website":
      return channel.domain || "Not set"
    case "email":
      return channel.inboxAddress || "Not set"
    case "telegram":
      return channel.botHandle || "Not set"
  }
}

function replyModeSummary(channel: AgentChannelBinding): string {
  if (channel.replyMode === "auto_faq") return "Auto FAQ"
  if (channel.replyMode === "draft_go") return "Draft · GO"
  return "Ask GO"
}

function ToggleRow({
  label,
  description,
  checked,
  onToggle,
}: {
  label: string
  description: string
  checked: boolean
  onToggle: () => void
}) {
  return (
    <div className="flex items-start justify-between gap-3 py-2.5">
      <div className="min-w-0">
        <div className="text-[13px] font-medium text-foreground">{label}</div>
        <p className="mt-0.5 text-[12px] leading-relaxed text-muted-foreground">{description}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-label={label}
        aria-checked={checked}
        onClick={onToggle}
        className={cn(
          "relative mt-0.5 inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border transition-colors",
          checked ? "border-foreground bg-foreground" : "border-border-strong bg-muted",
        )}
      >
        <span
          className={cn(
            "block size-3.5 rounded-full bg-card transition-transform",
            checked ? "translate-x-4" : "translate-x-0.5",
          )}
        />
      </button>
    </div>
  )
}

function EmailChannelForm({
  channel,
  onChange,
}: {
  channel: EmailChannelConfig
  onChange: (next: EmailChannelConfig) => void
}) {
  return (
    <div className="space-y-4" data-testid="channel-form-email">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="ch-email-inbox" className="block text-[12.5px] font-semibold text-foreground">
            Inbox address
          </label>
          <input
            id="ch-email-inbox"
            aria-label="Inbox address"
            type="email"
            value={channel.inboxAddress}
            onChange={(e) => onChange({ ...channel, inboxAddress: e.target.value })}
            className="h-9 rounded-lg border border-border-strong/80 bg-background/60 px-3 text-[13px] text-foreground focus:border-primary/50 focus:bg-card focus:outline-none"
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="ch-email-sender" className="block text-[12.5px] font-semibold text-foreground">
            Sender display name
          </label>
          <input
            id="ch-email-sender"
            aria-label="Sender display name"
            type="text"
            value={channel.senderName}
            onChange={(e) => onChange({ ...channel, senderName: e.target.value })}
            className="h-9 rounded-lg border border-border-strong/80 bg-background/60 px-3 text-[13px] text-foreground focus:border-primary/50 focus:bg-card focus:outline-none"
          />
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="ch-email-signature" className="block text-[12.5px] font-semibold text-foreground">
          Email signature
        </label>
        <textarea
          id="ch-email-signature"
          aria-label="Email signature"
          rows={3}
          value={channel.signature}
          onChange={(e) => onChange({ ...channel, signature: e.target.value })}
          className="w-full rounded-lg border border-border-strong/80 bg-background/60 px-3 py-2 text-[13px] leading-relaxed text-foreground focus:border-primary/50 focus:bg-card focus:outline-none"
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <span className="block text-[12.5px] font-semibold text-foreground">Reply mode</span>
        <div
          role="radiogroup"
          aria-label="Email reply mode"
          className="inline-grid w-full max-w-sm grid-cols-2 gap-1 rounded-lg border border-border-strong/75 bg-muted/40 p-0.5"
        >
          {(
            [
              { id: "draft_go", label: "Draft · GO approval" },
              { id: "auto_faq", label: "Auto-reply FAQ" },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              role="radio"
              aria-checked={channel.replyMode === opt.id}
              onClick={() => onChange({ ...channel, replyMode: opt.id })}
              className={cn(
                "h-7.5 cursor-pointer rounded-md text-[12px] font-medium transition-colors",
                "outline-none focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/35",
                channel.replyMode === opt.id
                  ? "bg-card text-foreground shadow-2xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <div className="border-t border-border/70 pt-1">
        <ToggleRow
          label="Hand off high-intent buyers to Cleo"
          description="Route partnership, bulk-order, and warm buyer threads to Cleo with full email context."
          checked={channel.handoffToCleo}
          onToggle={() => onChange({ ...channel, handoffToCleo: !channel.handoffToCleo })}
        />
      </div>
    </div>
  )
}

function TelegramChannelForm({
  channel,
  onChange,
}: {
  channel: TelegramChannelConfig
  onChange: (next: TelegramChannelConfig) => void
}) {
  return (
    <div className="space-y-4" data-testid="channel-form-telegram">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="ch-telegram-handle" className="block text-[12.5px] font-semibold text-foreground">
            Bot handle
          </label>
          <input
            id="ch-telegram-handle"
            aria-label="Bot handle"
            type="text"
            value={channel.botHandle}
            onChange={(e) => onChange({ ...channel, botHandle: e.target.value })}
            className="h-9 rounded-lg border border-border-strong/80 bg-background/60 px-3 font-mono text-[13px] text-foreground focus:border-primary/50 focus:bg-card focus:outline-none"
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <span className="block text-[12.5px] font-semibold text-foreground">Trigger mode</span>
          <div
            role="radiogroup"
            aria-label="Telegram trigger mode"
            className="grid grid-cols-2 gap-1 rounded-lg border border-border-strong/75 bg-muted/40 p-0.5"
          >
            {(
              [
                { id: "dm_and_mention", label: "DM & @mention" },
                { id: "dm_only", label: "DM only" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={channel.triggerMode === opt.id}
                onClick={() => onChange({ ...channel, triggerMode: opt.id })}
                className={cn(
                  "h-8 cursor-pointer rounded-md text-[12px] font-medium transition-colors",
                  "outline-none focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/35",
                  channel.triggerMode === opt.id
                    ? "bg-card text-foreground shadow-2xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="ch-telegram-welcome" className="block text-[12.5px] font-semibold text-foreground">
          Welcome message
        </label>
        <textarea
          id="ch-telegram-welcome"
          aria-label="Welcome message"
          rows={2}
          value={channel.welcomeMessage}
          onChange={(e) => onChange({ ...channel, welcomeMessage: e.target.value })}
          className="w-full rounded-lg border border-border-strong/80 bg-background/60 px-3 py-2 text-[13px] leading-relaxed text-foreground focus:border-primary/50 focus:bg-card focus:outline-none"
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <span className="block text-[12.5px] font-semibold text-foreground">Reply mode</span>
        <div
          role="radiogroup"
          aria-label="Telegram reply mode"
          className="inline-grid w-full max-w-sm grid-cols-2 gap-1 rounded-lg border border-border-strong/75 bg-muted/40 p-0.5"
        >
          {(
            [
              { id: "auto_faq", label: "Auto-reply FAQ" },
              { id: "ask_go", label: "Ask (GO) first" },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              role="radio"
              aria-checked={channel.replyMode === opt.id}
              onClick={() => onChange({ ...channel, replyMode: opt.id })}
              className={cn(
                "h-7.5 cursor-pointer rounded-md text-[12px] font-medium transition-colors",
                "outline-none focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/35",
                channel.replyMode === opt.id
                  ? "bg-card text-foreground shadow-2xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <div className="border-t border-border/70 pt-1">
        <ToggleRow
          label="Hand off high-intent buyers to Cleo"
          description="Pass warm Telegram conversations to Cleo when buying intent or bulk interest is detected."
          checked={channel.handoffToCleo}
          onToggle={() => onChange({ ...channel, handoffToCleo: !channel.handoffToCleo })}
        />
      </div>
    </div>
  )
}

export function AgentChannelsEditor({
  orgSlug = "workoptional",
  canAdmin = true,
  channels,
  onChangeChannels,
  initialSelectedKind = "website",
  initialWebsiteProfileId = null,
  initialWebsiteSubTab = "look",
}: {
  orgSlug?: string
  canAdmin?: boolean
  channels: readonly AgentChannelBinding[]
  onChangeChannels: (updater: (prev: AgentChannelBinding[]) => AgentChannelBinding[]) => void
  initialSelectedKind?: AgentChannelKind
  initialWebsiteProfileId?: string | null
  initialWebsiteSubTab?: WebsiteStudioSubTab
}) {
  const websites = useCocoWebsites(orgSlug)
  const [selectedKind, setSelectedKind] = React.useState<AgentChannelKind>(initialSelectedKind)
  const [selectedWebsiteId, setSelectedWebsiteId] = React.useState<string | null>(initialWebsiteProfileId)
  const activeChannel = channels.find((c) => c.kind === selectedKind) ?? channels[0]

  const totalWebsiteDomains = React.useMemo(
    () => websites.reduce((sum, w) => sum + w.domains.length, 0),
    [websites],
  )
  const liveWebsitesCount = React.useMemo(
    () => websites.filter((w) => w.status === "live").length,
    [websites],
  )

  const updateChannel = (next: AgentChannelBinding) => {
    onChangeChannels((prev) => prev.map((c) => (c.kind === next.kind ? next : c)))
  }

  const inWebsiteStudio = selectedKind === "website" && selectedWebsiteId !== null

  return (
    <div
      id="agent-panel-channels"
      role="tabpanel"
      aria-labelledby="agent-tab-channels"
      className="flex flex-1 flex-col gap-3 lg:h-full lg:min-h-0 lg:overflow-hidden"
    >
      {/* Top Security Notice (+ compact Channel switcher bar when inside Website Studio) */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 rounded-xl border border-border-strong/75 bg-card px-4 py-2.5 text-[12.5px] text-muted-foreground shadow-xs">
        <div className="flex min-w-0 items-center gap-2.5">
          <ShieldCheckIcon className="size-4 shrink-0 text-foreground/65" strokeWidth={1.75} aria-hidden="true" />
          <p className="leading-snug">
            Only <strong className="font-medium text-foreground">Public</strong> and matching{" "}
            <strong className="font-medium text-foreground">Channel-specific</strong> Brain items are loaded on external
            channels. <strong className="font-medium text-foreground">Internal</strong> items are strictly blocked.
          </p>
        </div>

        {inWebsiteStudio && (
          <div role="tablist" aria-label="External channels" className="flex shrink-0 items-center gap-1 rounded-lg border border-border-strong/70 bg-muted/40 p-0.5">
            {channels.map((ch) => {
              const meta = CHANNEL_META[ch.kind]
              const Icon = meta.icon
              const selected = activeChannel?.kind === ch.kind
              return (
                <button
                  key={ch.kind}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  data-testid={`channel-select-${ch.kind}`}
                  onClick={() => {
                    setSelectedKind(ch.kind)
                    if (ch.kind !== "website") setSelectedWebsiteId(null)
                  }}
                  className={cn(
                    "inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md px-2.5 text-[12px] font-medium transition-colors",
                    selected ? "bg-card text-foreground shadow-2xs" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <Icon className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
                  <span>
                    {meta.label}
                    {ch.kind === "website" ? ` (${websites.length})` : ""}
                  </span>
                </button>
              )
            })}
          </div>
        )}
      </div>

      {inWebsiteStudio ? (
        <div className="flex min-h-0 flex-1 flex-col lg:overflow-hidden">
          <CocoWebsitesManager
            orgSlug={orgSlug}
            canAdmin={canAdmin}
            selectedProfileId={selectedWebsiteId}
            onSelectProfile={setSelectedWebsiteId}
            initialSubTab={initialWebsiteSubTab}
          />
        </div>
      ) : (
        <ResizableSplitPane
          storageKey="coco-channels"
          defaultLeftPercent={27}
          minLeftPx={220}
          minRightPx={360}
          left={
            <div className="pb-4">
              <div
                role="tablist"
                aria-label="External channels"
                className="divide-y divide-border/70 overflow-hidden rounded-xl border border-border-strong/75 bg-card shadow-xs"
              >
                {channels.map((ch) => {
                  const meta = CHANNEL_META[ch.kind]
                  const Icon = meta.icon
                  const selected = activeChannel?.kind === ch.kind
                  const isWebsite = ch.kind === "website"
                  const isOn = isWebsite ? liveWebsitesCount > 0 : ch.enabled
                  return (
                    <button
                      key={ch.kind}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      data-testid={`channel-select-${ch.kind}`}
                      onClick={() => {
                        setSelectedKind(ch.kind)
                        if (!isWebsite) setSelectedWebsiteId(null)
                      }}
                      className={cn(
                        "flex w-full cursor-pointer items-start gap-3 px-4 py-3.5 text-left transition-colors",
                        "outline-none focus:outline-none focus-visible:bg-muted/70",
                        selected ? "bg-muted/55" : "hover:bg-muted/30",
                      )}
                    >
                      <div className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg border border-border-strong/70 bg-background/80 text-foreground/75">
                        <Icon className="size-4" strokeWidth={1.75} aria-hidden="true" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[13.5px] font-semibold text-foreground">
                            {meta.label}
                            {isWebsite ? ` (${websites.length})` : ""}
                          </span>
                          <span className="inline-flex items-center gap-1.5 text-[11.5px] text-muted-foreground">
                            <span
                              className={cn(
                                "size-1.5 rounded-full",
                                isOn ? "bg-emerald-500" : "bg-border-strong",
                              )}
                              aria-hidden="true"
                            />
                            {isWebsite
                              ? liveWebsitesCount > 0
                                ? `${liveWebsitesCount} live`
                                : "Draft"
                              : ch.enabled
                                ? "On"
                                : "Off"}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate font-mono text-[11.5px] text-muted-foreground">
                          {isWebsite
                            ? `${websites.length} ${websites.length === 1 ? "site" : "sites"} · ${totalWebsiteDomains} domains`
                            : channelIdentifier(ch)}
                        </p>
                        <p className="mt-0.5 text-[11.5px] text-faint">
                          {isWebsite ? "Multi-website studio" : replyModeSummary(ch)}
                        </p>
                      </div>
                    </button>
                  )
                })}
              </div>
            </div>
          }
          right={
            activeChannel ? (
              <div className="pb-4">
                {activeChannel.kind === "website" ? (
                  <CocoWebsitesManager
                    orgSlug={orgSlug}
                    canAdmin={canAdmin}
                    selectedProfileId={selectedWebsiteId}
                    onSelectProfile={setSelectedWebsiteId}
                    initialSubTab={initialWebsiteSubTab}
                  />
                ) : (
                  <section className="rounded-xl border border-border-strong/75 bg-card p-5 shadow-xs space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/80 pb-4">
                      <div>
                        <h2 className="text-[15px] font-semibold text-foreground">
                          {CHANNEL_META[activeChannel.kind].label} channel
                        </h2>
                        <p className="mt-0.5 text-[12.5px] text-muted-foreground">
                          {CHANNEL_META[activeChannel.kind].subtitle}
                        </p>
                      </div>
                      <div className="flex items-center gap-2.5">
                        <span className="text-[12.5px] font-medium text-foreground">
                          {activeChannel.enabled ? "Enabled" : "Disabled"}
                        </span>
                        <button
                          type="button"
                          role="switch"
                          aria-label={`Enable ${CHANNEL_META[activeChannel.kind].label} channel`}
                          aria-checked={activeChannel.enabled}
                          onClick={() => updateChannel({ ...activeChannel, enabled: !activeChannel.enabled })}
                          className={cn(
                            "relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border transition-colors",
                            activeChannel.enabled ? "border-foreground bg-foreground" : "border-border-strong bg-muted",
                          )}
                        >
                          <span
                            className={cn(
                              "block size-3.5 rounded-full bg-card transition-transform",
                              activeChannel.enabled ? "translate-x-4" : "translate-x-0.5",
                            )}
                          />
                        </button>
                      </div>
                    </div>

                    {activeChannel.kind === "email" && (
                      <EmailChannelForm channel={activeChannel} onChange={updateChannel} />
                    )}
                    {activeChannel.kind === "telegram" && (
                      <TelegramChannelForm channel={activeChannel} onChange={updateChannel} />
                    )}
                  </section>
                )}
              </div>
            ) : null
          }
        />
      )}
    </div>
  )
}
