import { approvedCampaignContent, useContentItems, type ContentPlatform } from "@/lib/content-os"
import { AssetImg, PlatformChip } from "../content-os/shared"
import { FullPreview } from "../content-os/content-post-editor-view"
import { performanceFor } from "../content-os/post-insights"

export function CampaignInsights({orgSlug,projectId,campaignId}:{orgSlug:string;projectId:string;campaignId:string}) {
  const posts=approvedCampaignContent(useContentItems(orgSlug,projectId),campaignId).filter(p=>p.releaseStatus==="published")
    .map(post=>({post,...performanceFor(post)})).sort((a,b)=>b.signups-a.signups || b.reach-a.reach)
  const channels = new Set<ContentPlatform>(posts.map(p=>p.post.platform))
  function totals(rows:typeof posts){
    return [rows.length,...(["reach","engagement","signups"] as const).map(key=>rows.reduce((sum,row)=>sum+row[key],0))]
  }
  const labels=["Published","Reach","Engagements","Opt-in signups"]
  return <>
    <section className="rounded-2xl border bg-card p-4 shadow-xs">
      <h2 className="font-semibold">Campaign Analytics</h2>
      <div data-testid="campaign-funnel-grid" className="my-4 grid grid-cols-2 gap-2 sm:grid-cols-4">{totals(posts).map((value,i)=>
        <div key={i} className="rounded-xl bg-muted/50 p-3 text-xs text-muted-foreground">{labels[i]}<strong className="mt-1 block text-xl text-foreground">{value.toLocaleString("en")}</strong></div>)}</div>
      <h3 className="text-sm font-semibold">Channel Performance Breakdown</h3>
      <div className="overflow-x-auto"><table className="mt-3 w-full text-right text-xs tabular-nums">
        <thead className="text-muted-foreground"><tr><th className="text-left">Channel</th>{labels.map(k=><th key={k} className="pl-4 font-medium">{k}</th>)}</tr></thead>
        <tbody>{Array.from(channels).map(channel=><tr className="border-b last:border-0" key={channel}>
          <th className="py-2 text-left"><PlatformChip platform={channel}/></th>
          {totals(posts.filter(p=>p.post.platform===channel)).map((value,i)=><td key={i}>{value.toLocaleString("en")}</td>)}
        </tr>)}</tbody></table></div>
    </section>
    <section className="divide-y rounded-2xl border bg-card px-4 shadow-xs">
      <h3 className="py-4 text-sm font-semibold">Top Performing Posts · Ranked by signups</h3>
      {!posts.length && <p className="py-4 text-sm text-muted-foreground">Publish a post to see results here.</p>}
      {posts.slice(0,5).map(({post,metrics})=><div key={post.id} data-post-id={post.id} className="flex flex-wrap items-center gap-3 py-3">
        {post.mediaUrl && <AssetImg src={post.mediaUrl} alt="" className="size-14 rounded-lg object-cover"/>}
        <div className="min-w-0 flex-1 basis-40"><PlatformChip platform={post.platform}/><p className="mt-1 truncate text-sm font-medium">{post.title}</p></div>
        <div className="flex flex-wrap gap-x-4 gap-y-1">{metrics.map(([k,v])=><span key={k} className="text-[11px] text-muted-foreground">{k}<strong className="block text-sm text-foreground">{v}</strong></span>)}</div>
        <FullPreview item={post} label="View post →"/>
      </div>)}
    </section>
  </>
}
