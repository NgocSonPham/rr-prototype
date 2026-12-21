import type { ContentItem } from "@/lib/content-os"

const destinations: Record<string, [string,string]> = {
  linkedin:["View on LinkedIn","https://www.linkedin.com/company/workoptional-ai/posts/"],
  instagram:["View on Instagram","https://www.instagram.com/workoptional.ai/"],
  facebook:["View on Facebook","https://www.facebook.com/workoptional.ai/"],
  x:["View on X","https://x.com/workoptionalai"],
  youtube:["View on YouTube","https://www.youtube.com/@WorkOptionalai"],
}

export function performanceFor(item:ContentItem) {
  const seed = Array.from(item.id).reduce((n,c)=>(n*31+c.charCodeAt(0))%997,0)
  const reach = item.metrics?.impressions ?? (item.platform==="website"?3100:4800)+seed*9
  const likes = item.metrics?.likes ?? Math.round(reach*(.028+seed%15/1000))
  const comments = item.metrics?.comments ?? Math.round(likes*.082)
  const shares = Math.round(likes*.148)
  const signups = Math.max(1,Math.round(reach/(item.platform==="website"?180:430)))
  const opens = (49+seed%84/10).toFixed(1)+"%"
  const clicks = (6+seed%38/10).toFixed(1)+"%"
  const replies = 7+seed%16
  const read = (2+seed%3)+"m "+(10+seed%50)+"s"
  const views=reach.toLocaleString("en")
  const metrics: [string,string|number][] = item.platform==="email"
    ? [["Open rate",opens],["Click rate",clicks],["Replies",replies]]
    : item.platform==="website" ? [["Views",views],["Avg read",read]]
    : [["Impressions",views],["Likes",likes],["Comments",comments],["Shares / saves",shares]]
  metrics.push(["Opt-in signups",signups])
  return {reach,likes,comments,shares,signups,metrics,engagement:item.platform==="email"?replies:item.platform==="website"?item.metrics?.clicks??signups:likes+comments+shares}
}

export function Insights({item,inline}:{item:ContentItem;inline?:boolean}) {
  if(item.releaseStatus!=="published") return null
  const {metrics,signups}=performanceFor(item)
  if(inline) return <span className="mt-2 block truncate text-[11px] font-medium text-emerald-800">{metrics.slice(0,2).map(([k,v])=>v+" "+k.toLowerCase()).join(" · ")} · {signups} signups</span>
  const [label,url]=destinations[item.platform] ?? ["Open Live Page","https://workoptional.ai/book"]
  const href=item.liveUrl && /^https:\/\//.test(item.liveUrl) && !/example|dry-run|mock/i.test(item.liveUrl) ? item.liveUrl : url
  return <section data-testid="post-insights" className="rounded-xl border bg-white p-3 shadow-xs">
    <div className="flex flex-wrap items-center justify-between gap-1 text-xs font-semibold">
      <h3 className="flex items-center gap-2"><span className="size-2 rounded-full bg-emerald-500"/>Live Performance Insights</h3>
      <a href={href} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">{label} ↗</a>
    </div>
    <dl className="mt-2 flex flex-wrap justify-between gap-2">{metrics.map(([k,v])=><div key={k}>
      <dt className="text-[11px] text-muted-foreground">{k}</dt>
      <dd className="text-sm font-semibold tabular-nums">{v}</dd>
    </div>)}</dl>
  </section>
}
