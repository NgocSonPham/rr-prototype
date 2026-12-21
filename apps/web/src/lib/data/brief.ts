// Chief's discovery brief (#122): the body of a `kind = 'brief'` chat message.

export type BriefQuestion = { key: string; question: string; why: string; options: string[] }
export type BriefCardData = {
  understood: { text: string; source: string }[]
  questions: BriefQuestion[]
  compliance: string
}

/** What the Skip button sends; the worker recognises this exact text. */
export const SKIP_BRIEF_TEXT = "Skip the brief, plan with what you found."

/** The brief in a message body, or null when the body is not one. */
export function parseBrief(body: string | null | undefined): BriefCardData | null {
  if (!body || !body.trimStart().startsWith("{")) return null
  let raw: unknown
  try {
    raw = JSON.parse(body)
  } catch {
    return null
  }
  if (typeof raw !== "object" || raw === null) return null
  const brief = raw as Partial<BriefCardData>
  if (!Array.isArray(brief.understood) || !Array.isArray(brief.questions)) return null
  const str = (value: unknown): string => (typeof value === "string" ? value : "")
  return {
    understood: brief.understood
      .map((item) => ({ text: str(item?.text), source: str(item?.source) }))
      .filter((item) => item.text !== ""),
    questions: brief.questions
      .map((item) => ({
        key: str(item?.key),
        question: str(item?.question),
        why: str(item?.why),
        options: Array.isArray(item?.options) ? item.options.map(str).filter(Boolean).slice(0, 4) : [],
      }))
      .filter((item) => item.question !== ""),
    compliance: str(brief.compliance),
  }
}

/** The text "Answer and plan" sends: the answer as typed, or null while the box is empty. */
export function briefAnswerText(answer: string): string | null {
  const text = answer.trim()
  return text === "" ? null : text
}

/** A source URL as a short label: host and path without the scheme. */
export function sourceLabel(url: string): string {
  return url.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/$/, "")
}

/** The interview answers as one message for Chief: "1. question — answer" per line, skipped ones left out. */
export function interviewAnswerText(questions: BriefQuestion[], answers: (string | null)[]): string | null {
  const lines = questions.flatMap((q, i) => {
    const a = answers[i]?.trim()
    return a ? [`${i + 1}. ${q.question} — ${a}`] : []
  })
  return lines.length === 0 ? null : lines.join("\n")
}
