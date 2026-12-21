"use client"

// "Pick files from Drive": opens the Google Picker for the workspace's Google
// connection and records the picked files for the crew (Brief & files tab,
// `google.drive.read`). Used in the Google Drive modal (choose the campaign)
// and in a campaign's Brief & files tab (that campaign).

import * as React from "react"
import { CheckCircle2Icon, FolderOpenIcon, Loader2Icon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { connectErrorText } from "@/lib/connect/catalog"
import { pickDriveFiles } from "@/lib/connect/picker"
import { useLiveRows } from "@/lib/data/realtime"

export function DrivePicker({
  workspaceId,
  campaignId,
  chooseCampaign,
  demo,
  compact,
}: {
  workspaceId: string | null
  /** Fixed campaign (Brief & files tab); with `chooseCampaign` the member picks one. */
  campaignId?: string | null
  chooseCampaign?: boolean
  demo?: boolean
  compact?: boolean
}) {
  const { rows: campaigns } = useLiveRows("campaigns")
  const own = campaigns.filter((c) => c.workspace_id === workspaceId).sort((a, b) => b.created_at.localeCompare(a.created_at))
  const [target, setTarget] = React.useState<string>("")
  const [busy, setBusy] = React.useState(false)
  const [message, setMessage] = React.useState<{ ok: boolean; text: string } | null>(null)

  async function onPick() {
    if (demo) return setMessage({ ok: false, text: "This is the demo data. Picking Drive files works in the live app with Google connected." })
    if (!workspaceId) return setMessage({ ok: false, text: connectErrorText("not_member") })
    setBusy(true)
    setMessage(null)
    const campaign = chooseCampaign ? target || null : (campaignId ?? null)
    const result = await pickDriveFiles(workspaceId, campaign)
    setBusy(false)
    if (!result.ok) return setMessage({ ok: false, text: connectErrorText(result.error) })
    if (result.picked === 0) return
    setMessage({
      ok: true,
      text:
        result.added === 0
          ? "Those files were already shared with the crew."
          : `${result.added} file${result.added === 1 ? "" : "s"} shared with the crew. They show under Brief & files.`,
    })
  }

  return (
    <div className={compact ? "" : "mb-5 rounded-xl border px-3 py-3"}>
      {!compact && (
        <>
          <h3 className="text-[13.5px] font-semibold">Files for the crew</h3>
          <p className="mt-0.5 text-[12.5px] text-muted-foreground">Pick the brief, manuscript or brand docs the crew may read. Google only lets us open the files you pick.</p>
        </>
      )}
      <div className={compact ? "flex flex-wrap items-center gap-2" : "mt-2.5 flex flex-wrap items-center gap-2"}>
        {chooseCampaign && (
          <select
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            aria-label="Campaign the files are for"
            className="h-8 min-w-0 max-w-full rounded-lg border bg-background px-2 text-[12.5px]"
          >
            <option value="">Every campaign in this project</option>
            {own.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        )}
        <Button size="sm" variant={compact ? "outline" : "default"} onClick={onPick} disabled={busy}>
          {busy ? <Loader2Icon className="animate-spin" /> : <FolderOpenIcon />}
          Pick files from Drive
        </Button>
      </div>
      {message && (
        <p role={message.ok ? "status" : "alert"} className={`mt-2 flex items-start gap-1.5 text-[12px] ${message.ok ? "text-success" : "text-destructive"}`}>
          {message.ok && <CheckCircle2Icon className="mt-0.5 size-3.5 shrink-0" />}
          {message.text}
        </p>
      )}
    </div>
  )
}
