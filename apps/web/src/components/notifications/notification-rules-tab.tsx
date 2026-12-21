"use client"

import * as React from "react"
import { BellIcon, MoonIcon, PlugIcon } from "lucide-react"
import {
  getOrgSignalBus,
  NOTIFICATION_CHANNELS,
  type NotificationChannel,
  type SignalLevel,
} from "../../lib/realtime-bus"
import { cn } from "../../lib/utils"
import { useOrgConnectors } from "../connectors/connectors-helpers"
import { ListSelect } from "../shell/list-controls"

const CHANNEL_HEADERS: Record<NotificationChannel, string> = {
  in_app: "In-app",
  push: "Push",
  telegram: "Telegram",
  email: "Email",
  slack: "Slack",
}

const LEVEL_LABELS: Record<SignalLevel, { label: string; dot: string }> = {
  critical: { label: "Critical", dot: "bg-destructive" },
  action_required: { label: "Action", dot: "bg-amber-500" },
  warning: { label: "Warning", dot: "bg-amber-400" },
  info: { label: "Info", dot: "bg-muted-foreground" },
}

const HOUR_OPTIONS = Array.from({ length: 24 }, (_, h) => ({
  value: String(h),
  label: `${String(h).padStart(2, "0")}:00`,
}))

const TZ_OPTIONS = [
  { value: "Asia/Ho_Chi_Minh", label: "Asia/Ho_Chi_Minh (ICT)" },
  { value: "Asia/Singapore", label: "Asia/Singapore (SGT)" },
  { value: "UTC", label: "UTC" },
  { value: "America/New_York", label: "America/New_York (ET)" },
] as const

export function NotificationRulesTab({
  orgSlug,
  onOpenMyConnectors,
}: {
  orgSlug: string
  onOpenMyConnectors?: () => void
}) {
  const bus = React.useMemo(() => getOrgSignalBus(orgSlug), [orgSlug])
  const snapshot = React.useSyncExternalStore(
    React.useCallback((cb) => bus.subscribe("all", cb), [bus]),
    () => bus.getSnapshot(),
    () => bus.getSnapshot(),
  )
  const connectors = useOrgConnectors(orgSlug)

  const telegramConnected =
    connectors.personal.some((c) => c.providerId === "telegram" && c.status === "connected") ||
    connectors.company.some((c) => c.providerId === "telegram" && c.status === "connected")
  const slackConnected = connectors.company.some((c) => c.providerId === "slack" && c.status === "connected")
  const emailConnected =
    connectors.personal.some((c) => c.providerId === "gmail" && c.status === "connected") ||
    connectors.company.some((c) => c.providerId === "gmail" && c.status === "connected")

  const toggleChannel = (ruleId: string, channel: NotificationChannel, currentValue: boolean) => {
    if (channel === "in_app") return
    const rule = snapshot.rules.find((r) => r.id === ruleId)
    if (!rule) return
    bus.updateRule(ruleId, {
      channels: {
        ...rule.channels,
        [channel]: !currentValue,
      },
    })
  }

  return (
    <div data-testid="notification-rules-tab" className="mx-auto flex w-full max-w-2xl flex-col gap-4">
      {/* Routing Matrix */}
      <section className="overflow-hidden rounded-xl border border-border-strong/75 bg-card shadow-xs">
        <div className="border-b border-border/80 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <BellIcon className="size-4 text-foreground/65" strokeWidth={1.75} aria-hidden="true" />
            <h2 className="text-[14.5px] font-semibold text-foreground">Notification Rules</h2>
          </div>
          <p className="mt-0.5 text-[12.5px] text-muted-foreground">
            Choose which channels receive alerts for each topic and severity level. In-app feed is always active.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[540px] border-collapse text-left text-[12.5px]">
            <thead>
              <tr className="border-b border-border/80 bg-muted/30 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                <th className="px-5 py-2.5">Topic</th>
                <th className="px-3 py-2.5">Min level</th>
                {NOTIFICATION_CHANNELS.map((ch) => (
                  <th key={ch} className="px-2.5 py-2.5 text-center">
                    {CHANNEL_HEADERS[ch]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {snapshot.rules.map((rule) => {
                const lvl = LEVEL_LABELS[rule.level]
                return (
                  <tr key={rule.id} data-testid={`notif-rule-row-${rule.id}`} className="hover:bg-muted/20">
                    <td className="px-5 py-3 font-medium text-foreground">{rule.label}</td>
                    <td className="px-3 py-3">
                      <span className="inline-flex items-center gap-1.5 rounded-md bg-muted px-2 py-0.5 text-[11px] font-medium text-foreground/85">
                        <span className={cn("size-1.5 rounded-full", lvl.dot)} aria-hidden="true" />
                        {lvl.label}
                      </span>
                    </td>
                    {NOTIFICATION_CHANNELS.map((ch) => {
                      const checked = ch === "in_app" ? true : Boolean(rule.channels[ch])
                      const locked = ch === "in_app"
                      return (
                        <td key={ch} className="px-2.5 py-3 text-center">
                          <input
                            type="checkbox"
                            aria-label={`${rule.label} via ${CHANNEL_HEADERS[ch]}`}
                            data-testid={`notif-rule-${rule.id}-${ch}`}
                            checked={checked}
                            disabled={locked}
                            onChange={() => toggleChannel(rule.id, ch, checked)}
                            className="size-4 cursor-pointer rounded border-border-strong accent-foreground disabled:cursor-default disabled:opacity-60"
                          />
                        </td>
                      )
                    })}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Quiet Hours Card */}
      <section
        data-testid="quiet-hours-card"
        className="rounded-xl border border-border-strong/75 bg-card p-5 shadow-xs space-y-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <MoonIcon className="mt-0.5 size-4 shrink-0 text-foreground/65" strokeWidth={1.75} aria-hidden="true" />
            <div>
              <h2 className="text-[14.5px] font-semibold text-foreground">Quiet hours</h2>
              <p className="mt-0.5 text-[12.5px] text-muted-foreground">
                Silence external Push, Telegram, Email, and Slack alerts overnight while keeping the In-app inbox updated.
              </p>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={snapshot.quietHours.enabled}
            aria-label="Enable quiet hours"
            data-testid="quiet-hours-toggle"
            onClick={() => bus.updateQuietHours({ enabled: !snapshot.quietHours.enabled })}
            className={cn(
              "relative inline-flex h-5.5 w-9.5 shrink-0 cursor-pointer items-center rounded-full border transition-colors",
              snapshot.quietHours.enabled
                ? "border-foreground bg-foreground"
                : "border-border-strong bg-border-strong/75",
            )}
          >
            <span
              className={cn(
                "block size-4 rounded-full bg-background shadow-2xs transition-transform",
                snapshot.quietHours.enabled ? "translate-x-4.5" : "translate-x-0.5",
              )}
            />
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="flex flex-col gap-1.5">
            <span className="text-[12px] font-medium text-muted-foreground">Start</span>
            <ListSelect
              ariaLabel="Quiet hours start"
              testId="quiet-hours-start"
              value={String(snapshot.quietHours.startHour)}
              disabled={!snapshot.quietHours.enabled}
              onChange={(val) => bus.updateQuietHours({ startHour: Number(val) })}
              options={HOUR_OPTIONS}
              className="w-full"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-[12px] font-medium text-muted-foreground">End</span>
            <ListSelect
              ariaLabel="Quiet hours end"
              testId="quiet-hours-end"
              value={String(snapshot.quietHours.endHour)}
              disabled={!snapshot.quietHours.enabled}
              onChange={(val) => bus.updateQuietHours({ endHour: Number(val) })}
              options={HOUR_OPTIONS}
              className="w-full"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-[12px] font-medium text-muted-foreground">Timezone</span>
            <ListSelect
              ariaLabel="Quiet hours timezone"
              testId="quiet-hours-tz"
              value={snapshot.quietHours.timezone}
              disabled={!snapshot.quietHours.enabled}
              onChange={(val) => bus.updateQuietHours({ timezone: val })}
              options={TZ_OPTIONS}
              className="w-full"
            />
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-border/70 pt-3.5">
          <div>
            <p className="text-[13px] font-medium text-foreground">Allow Critical alerts during quiet hours</p>
            <p className="text-[12px] text-muted-foreground">
              Loop alerts and expired connector tokens can still wake external channels.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={snapshot.quietHours.allowCriticalOverride}
            aria-label="Allow Critical alerts during quiet hours"
            data-testid="quiet-hours-critical-toggle"
            onClick={() =>
              bus.updateQuietHours({ allowCriticalOverride: !snapshot.quietHours.allowCriticalOverride })
            }
            className={cn(
              "relative inline-flex h-5.5 w-9.5 shrink-0 cursor-pointer items-center rounded-full border transition-colors",
              snapshot.quietHours.allowCriticalOverride
                ? "border-foreground bg-foreground"
                : "border-border-strong bg-border-strong/75",
            )}
          >
            <span
              className={cn(
                "block size-4 rounded-full bg-background shadow-2xs transition-transform",
                snapshot.quietHours.allowCriticalOverride ? "translate-x-4.5" : "translate-x-0.5",
              )}
            />
          </button>
        </div>
      </section>

      {/* Connected Alert Channels */}
      <section className="rounded-xl border border-border-strong/75 bg-card p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <PlugIcon className="size-4 text-foreground/65" strokeWidth={1.75} aria-hidden="true" />
            <h2 className="text-[14px] font-semibold text-foreground">Connected alert channels</h2>
          </div>
          {onOpenMyConnectors && (
            <button
              type="button"
              onClick={onOpenMyConnectors}
              className="cursor-pointer text-[12px] font-medium text-foreground underline underline-offset-4 hover:text-primary"
            >
              Manage in My Connectors
            </button>
          )}
        </div>

        <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          {(
            [
              { label: "Telegram", connected: telegramConnected, hint: "Personal or Company bot" },
              { label: "Email", connected: emailConnected, hint: "Personal Gmail or Company" },
              { label: "Slack", connected: slackConnected, hint: "Company #launch-ops" },
            ] as const
          ).map((ch) => (
            <div
              key={ch.label}
              className="rounded-lg border border-border/80 bg-muted/25 px-3 py-2.5 text-[12px]"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-foreground">{ch.label}</span>
                <span
                  className={cn(
                    "inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10.5px] font-medium",
                    ch.connected
                      ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                      : "bg-muted text-muted-foreground",
                  )}
                >
                  <span
                    className={cn("size-1.5 rounded-full", ch.connected ? "bg-emerald-500" : "bg-muted-foreground/70")}
                    aria-hidden="true"
                  />
                  {ch.connected ? "Ready" : "Not linked"}
                </span>
              </div>
              <p className="mt-1 text-[11px] text-muted-foreground">{ch.hint}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}
