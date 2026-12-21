"use client"

import { useCampaignReport } from "@/lib/data/metrics"
import { AgentAvatar } from "@/components/agent"

export function ReportView() {
  const report = useCampaignReport()
  const max = Math.max(1, ...report.byPersona.map((p) => p.signups))
  const best = report.ab.length > 1 ? [...report.ab].sort((a, b) => b.signups - a.signups) : []
  const lift = best.length > 1 && best[1].signups > 0 ? Math.round((best[0].signups / best[1].signups - 1) * 100) : 0
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[1100px] px-4 py-6 md:px-6">
        <h1 className="text-xl font-semibold">Reports</h1>
        <p className="mt-0.5 text-[13.5px] text-muted-foreground">Scout reads Meta Insights and the sign-up form and keeps these numbers up to date.</p>
        {report.kpis.length === 0 && report.byPersona.length === 0 && report.ab.length === 0 && <Empty>No results yet. Numbers appear once a campaign is running and Scout has read its first Insights.</Empty>}
        {report.kpis.length > 0 && <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {report.kpis.map((k) => (
            <div key={k.k} className="rounded-xl border bg-card p-4">
              <div className="text-[12.5px] text-muted-foreground">{k.k}</div>
              <div className="mt-1 text-2xl font-semibold">{k.v} <span className="text-[13px] font-normal text-faint">{k.goal}</span></div>
              <div className="mt-1 text-[12px] text-faint">{k.d}</div>
            </div>
          ))}
        </div>}
        {(report.byPersona.length > 0 || report.ab.length > 0) && <div className="mt-5 grid gap-4 lg:grid-cols-2">
          <div className="rounded-xl border bg-card p-4">
            <div className="text-[14px] font-semibold">Sign-ups by persona</div>
            {report.byPersona.length === 0 && <p className="mt-3 text-[13px] text-faint">No persona data yet.</p>}
            <div className="mt-4 flex flex-col gap-3">
              {report.byPersona.map((p) => (
                <div key={p.p} className="text-[13px]">
                  <div className="flex justify-between"><span>{p.p}</span><span className="text-muted-foreground">{p.signups} · {p.rate}% eng.</span></div>
                  <div className="mt-1 h-2 rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{ width: `${(p.signups / max) * 100}%` }} /></div>
                </div>
              ))}
            </div>
          </div>
          <div className="rounded-xl border bg-card p-4">
            <div className="text-[14px] font-semibold">A/B test</div>
            {report.ab.length === 0 && <p className="mt-3 text-[13px] text-faint">No A/B test has run yet.</p>}
            {report.ab.length > 0 && <table className="mt-3 w-full text-[13px]">
              <thead className="text-left text-[12px] text-faint"><tr><th className="py-1 font-medium">Variant</th><th className="font-medium">Reach</th><th className="font-medium">Clicks</th><th className="font-medium">Sign-ups</th></tr></thead>
              <tbody>{report.ab.map((a) => <tr key={a.v} className="border-t"><td className="py-2">{a.v}</td><td>{a.reach.toLocaleString()}</td><td>{a.clicks}</td><td className="font-semibold">{a.signups}</td></tr>)}</tbody>
            </table>}
            {lift > 0 && <div className="mt-3 flex gap-2 rounded-lg bg-muted p-3 text-[13px]">
              <AgentAvatar id="scout" size={22} />
              <p><b>Scout:</b> {best[0].v.split(" · ")[0]} leads with {lift}% more sign-ups than {best[1].v.split(" · ")[0]}.</p>
            </div>}
          </div>
        </div>}
      </div>
    </div>
  )
}

function Empty({ children }: { children: React.ReactNode }) {
  return <div className="mt-5 rounded-xl border border-dashed p-6 text-center text-[13.5px] text-muted-foreground">{children}</div>
}
