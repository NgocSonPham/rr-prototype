// Chief's audience research: the body of a `kind = 'research'` chat message,
// posted after the interview and before the plan.

export type ResearchEvidence = { text: string; quote: string; source: string }
export type ResearchSegment = {
  name: string
  description: string
  language: string
  job: string
  pains: ResearchEvidence[]
  objections: ResearchEvidence[]
  where: { name: string; url: string }[]
  hook: string
  proof: string
}
export type ResearchCardData = {
  summary: string
  segments: ResearchSegment[]
  queries: { query: string; results: number }[]
  sources: { url: string; title: string }[]
  gaps: string[]
}

const str = (value: unknown): string => (typeof value === "string" ? value : "")
const arr = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])
const rec = (value: unknown): Record<string, unknown> => (typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {})

const evidence = (value: unknown): ResearchEvidence[] =>
  arr(value)
    .map((e) => ({ text: str(rec(e).text), quote: str(rec(e).quote), source: str(rec(e).source) }))
    .filter((e) => e.text)

/** The research in a message body, or null when the body is not one. */
export function parseResearch(body: string | null | undefined): ResearchCardData | null {
  if (!body || !body.trimStart().startsWith("{")) return null
  let raw: Record<string, unknown>
  try {
    raw = rec(JSON.parse(body))
  } catch {
    return null
  }
  if (!Array.isArray(raw.segments)) return null
  return {
    summary: str(raw.summary),
    segments: arr(raw.segments).map((item) => {
      const s = rec(item)
      return {
        name: str(s.name),
        description: str(s.description),
        language: str(s.language),
        job: str(s.job),
        pains: evidence(s.pains),
        objections: evidence(s.objections),
        where: arr(s.where).map((w) => ({ name: str(rec(w).name), url: str(rec(w).url) })).filter((w) => w.name),
        hook: str(s.hook),
        proof: str(s.proof),
      }
    }),
    queries: arr(raw.queries).map((q) => ({ query: str(rec(q).query), results: Number(rec(q).results) || 0 })).filter((q) => q.query),
    sources: arr(raw.sources).map((x) => ({ url: str(rec(x).url), title: str(rec(x).title) })).filter((x) => x.url),
    gaps: arr(raw.gaps).map(str).filter(Boolean),
  }
}

/** What "Looks right" sends: the worker plans from the research. */
export const CONFIRM_RESEARCH_TEXT = "The segments look right. Plan from this research."
