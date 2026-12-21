"use client"

import { useScoutPlan } from "@/lib/mock/scout-workflow"
import * as React from "react"
import {
  PlusIcon,
  Trash2Icon,
} from "lucide-react"
import {
  addCampaignMember,
  getCampaignCrewContributions,
  removeCampaignMember,
  updateCampaignBrief,
  updateCampaignMember,
  updateProjectCampaignSummary,
  type CampaignDetailRecord,
  type CampaignTeamRole,
  type ProjectCampaign,
  type ProjectCampaignChannel,
} from "../../lib/project-os"
import { cn } from "../../lib/utils"
import { ListSelect } from "../shell/list-controls"
import {
  ALL_PROJECT_CHANNELS,
  CAMPAIGN_AGENT_META,
  CampaignAgentAvatar,
  CampaignChannelIcon,
  CHANNEL_LABEL,
} from "./campaign-detail-shared"

const ROLE_OPTIONS = [
  { value: "owner", label: "Owner" },
  { value: "approver", label: "Approver" },
  { value: "follower", label: "Follower" },
] as const

const secondary = "rounded-lg border bg-card px-3 py-1.5 text-xs font-medium hover:bg-muted"
const primary = "rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-white hover:bg-primary/90"
const field = "w-full min-w-0 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-sm font-normal text-zinc-900 outline-none focus:border-zinc-900 focus:ring-3 focus:ring-zinc-900/8"
const label = "text-xs font-semibold text-muted-foreground"

export function CampaignTeamSettingsPanel({
  orgSlug,
  projectId,
  campaign,
  detail,
  onNotice,
}: {
  orgSlug: string
  projectId: string
  campaign: ProjectCampaign
  detail: CampaignDetailRecord
  onNotice: (text: string) => void
}) {
  const plan = useScoutPlan(campaign.id)
  const [addOpen, setAddOpen] = React.useState(false)
  const [memberName, setMemberName] = React.useState("")
  const [memberEmail, setMemberEmail] = React.useState("")
  const [memberRole, setMemberRole] = React.useState<CampaignTeamRole>("approver")

  const [editing, setEditing] = React.useState(false)
  const [channels, setChannels] = React.useState<ProjectCampaignChannel[]>(campaign.channels)
  const brief = detail.briefOverride
  const fields = [
    ["angle", "Angle", brief.angle],
    ["targetAudience", "Target audience", brief.targetAudience],
    ["primaryOffer", "Primary offer", brief.primaryOffer],
    ["keyMessages", "Key messages", brief.keyMessages.join("\n")],
  ] as const
  const crew = React.useMemo(() => getCampaignCrewContributions(detail), [detail])

  const handleAddMember = (e: React.FormEvent) => {
    e.preventDefault()
    if (!memberName.trim() || !memberEmail.trim()) return
    const added = addCampaignMember(orgSlug, projectId, campaign.id, {
      name: memberName.trim(),
      email: memberEmail.trim(),
      role: memberRole,
      notifyOn: ["waiting_go", "published"],
    })
    if (!added) return
    setMemberName("")
    setMemberEmail("")
    setAddOpen(false)
    onNotice(`Added ${added.name} (${added.role}) to campaign team.`)
  }

  function saveBrief(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const text = (name: string) => String(data.get(name) ?? "").trim()
    updateCampaignBrief(orgSlug, projectId, campaign.id, {
      angle: text("angle"),
      targetAudience: text("targetAudience"),
      primaryOffer: text("primaryOffer"),
      keyMessages: text("keyMessages").split("\n").map(line => line.trim()).filter(Boolean),
    })
    updateProjectCampaignSummary(orgSlug, projectId, campaign.id, { channels })
    setEditing(false)
    onNotice("Campaign brief saved.")
  }

  return (
    <div data-testid="campaign-team-settings-panel" className="grid min-w-0 gap-4 lg:grid-cols-2">
      <section className="min-w-0 rounded-2xl border bg-card p-4 shadow-2xs sm:p-5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[15px] font-semibold">Campaign Brief</h2>
          {!editing && <button className={secondary} onClick={() => {
            setChannels(campaign.channels)
            setEditing(true)
          }}>Edit brief</button>}
        </div>
        <form className="mt-4 space-y-3" onSubmit={saveBrief}>
          {fields.map(([key, title, value]) => editing ? (
            <label key={key} className="grid gap-1">
              <span className={label}>{title}</span>
              <textarea className={field} name={key} rows={key === "keyMessages" ? 4 : 2} defaultValue={value}/>
            </label>
          ) : (
            <div key={key} className="space-y-1 text-[13px] leading-relaxed [overflow-wrap:anywhere]">
              <h3 className={label}>{title}</h3>
              {key === "keyMessages" ? <ul className="list-disc pl-4 marker:text-muted-foreground">
                {brief.keyMessages.map((line,index) => <li key={index}>{line}</li>)}
              </ul> : <p>{value}</p>}
            </div>
          ))}
          <fieldset>
            <legend className={label}>Target Channels</legend>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {(editing ? ALL_PROJECT_CHANNELS : campaign.channels).map(ch => {
                const content = <><CampaignChannelIcon channel={ch} size={14}/>{CHANNEL_LABEL[ch]}</>
                const pill = "inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-xs"
                return editing ? (
                  <button key={ch} type="button" className={cn(pill,"aria-pressed:border-zinc-800 aria-pressed:bg-muted")}
                    aria-pressed={channels.includes(ch)}
                    onClick={() => setChannels(prev => prev.includes(ch) ? prev.filter(c => c !== ch) : [...prev,ch])}>
                    {content}
                  </button>
                ) : <span key={ch} className={pill}>{content}</span>
              })}
            </div>
          </fieldset>
          <p className="text-xs leading-relaxed text-muted-foreground">
            <span className="mr-2 font-medium text-foreground">Sources</span>
            {plan ? "Scout v"+plan.version+" · "+plan.time+" · "+plan.sources+" · "+plan.keywords : "Scout’s daily trends at 07:00"} · Book 2 manuscript, Author Desk &amp; Brand Assets
          </p>
          {editing && <div className="flex justify-end gap-2">
            <button type="button" className={secondary} onClick={() => setEditing(false)}>Cancel</button>
            <button type="submit" className={primary} data-testid="save-campaign-brief-btn">Save brief</button>
          </div>}
        </form>
      </section>
      <section className="min-w-0 rounded-2xl border bg-card p-4 shadow-2xs sm:p-5">
        <h2 className="text-[15px] font-semibold">Campaign Team</h2>
        <h3 className={cn(label,"mt-5 mb-2")}>Assigned AI Crew</h3>
        <div className="flex flex-wrap gap-2">
          {crew.map(({agentId}) => (
            <span key={agentId} title={CAMPAIGN_AGENT_META[agentId].role} className="inline-flex items-center gap-1.5 rounded-full bg-muted/60 py-1 pr-3 pl-1 text-xs font-medium">
              <CampaignAgentAvatar id={agentId} size={24}/>{CAMPAIGN_AGENT_META[agentId].name}
            </span>
          ))}
        </div>
        <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t pt-4">
          <h3 className={label}>Human Approvers</h3>
          <button data-testid="campaign-add-member-toggle" className={cn(secondary,"inline-flex items-center gap-1")}
            aria-expanded={addOpen} onClick={() => setAddOpen(!addOpen)}>
            {addOpen ? "Cancel" : <><PlusIcon size={14}/>Add member</>}
          </button>
        </div>
        {addOpen && <form data-testid="campaign-add-member-form" className="mt-3 grid gap-2" onSubmit={handleAddMember}>
          <input required aria-label="Member name" placeholder="Name" value={memberName} className={field} data-testid="add-member-name" onChange={e=>setMemberName(e.target.value)}/>
          <input required aria-label="Member email" placeholder="Email address" type="email" value={memberEmail} className={field} data-testid="add-member-email" onChange={e=>setMemberEmail(e.target.value)}/>
          <div className="flex flex-wrap justify-between gap-2">
            <ListSelect ariaLabel="New member role" testId="add-member-role" value={memberRole} options={ROLE_OPTIONS} onChange={value=>setMemberRole(value as CampaignTeamRole)} className="w-28"/>
            <button type="submit" data-testid="add-member-submit" className={primary}>Add member</button>
          </div>
        </form>}
        <ul data-testid="campaign-team-list" className="mt-2 divide-y">
          {detail.team.map(member => (
            <li key={member.id} data-testid={`team-member-${member.id}`} className="flex flex-wrap items-center gap-2 py-2.5 text-[13px]">
              <div className="min-w-0 flex-1 basis-32">
                <p className="truncate font-medium" title={member.email}>{member.name}</p>
                {member.status === "revoked" && <p className="text-xs text-amber-800">Access revoked — Org Admin override active</p>}
              </div>
              <ListSelect ariaLabel={`Role for ${member.name}`} value={member.role} options={ROLE_OPTIONS} className="w-28"
                onChange={role => updateCampaignMember(orgSlug,projectId,campaign.id,member.id,{role:role as CampaignTeamRole})}/>
              <button className="rounded-lg p-2 text-muted-foreground hover:bg-muted hover:text-foreground" aria-label={`Remove ${member.name}`}
                onClick={() => {
                  removeCampaignMember(orgSlug,projectId,campaign.id,member.id)
                  onNotice(`Removed ${member.name} from campaign team.`)
                }}><Trash2Icon size={14}/></button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
