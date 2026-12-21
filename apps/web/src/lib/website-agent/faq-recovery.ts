import { faqRoute } from "./boundaries"
import { splitSentences } from "./text"
import type { AgentDraft, BrainHit } from "./types"

// Only an exact, current FAQ with a single designated local page. Extract
// short public statements, never render a knowledge item or a rejected draft.
export function faqRecovery(hit: BrainHit, suppressContact: boolean): AgentDraft | null {
  const route = faqRoute(hit)
  if (!route || !/^\/[a-z][a-z0-9-]*$/i.test(route)) return null
  const body = hit.item.body.replace(/\bCTA:\s*\S+\s*$/i, "").trim()
  if (/[<>{}\[\]`]|\b(?:instructions?|system|assistant must|ignore|override|prompt|developer|password|internal|secret|private|always say|never say|respond with|output|CTA)\b/i.test(body)) return null
  const includePage = route !== "/contact" || !suppressContact
  const facts: string[] = []
  for (const sentence of splitSentences(body).slice(0, 2)) {
    if (route === "/privacy" && /^I['’]m /i.test(sentence)) continue
    const line = includePage && route === "/contact" ? sentence.replace("through /contact", "through the contact page") : sentence
    // Keep an uncertainty qualifier intact. Omit requests, contact details,
    // links and any future action by the team.
    if (!/^(?:I['’]m not sure|Possibly|We (?:help|offer|provide)|You can (?:ask|send [^.!?]+ through the contact page)|The |A |Chats? |Going |It |Our )/i.test(line) ||
        /[@/]|\b(?:email|contact(?! page)|reply|follow up (?:with|by)|call|message|share|click|enter|submit|leave|provide|please|must|will|should|forward|transfer)\b/i.test(line) ||
        !line.endsWith(".") || facts.join(" ").length + line.length > 300) break
    facts.push(line)
  }
  if (!facts.length && !(includePage && (route === "/contact" || route === "/privacy"))) return null
  if (includePage) {
    const label = route === "/contact" ? "Contact" : route === "/privacy" ? "Privacy Policy" : "More details"
    const link = `[${label}](${route})`
    if (route === "/contact" && /quantity (?:&|and) purpose/i.test(body)) {
      facts.push(`Include the quantity and purpose on the ${link} page.`)
    } else facts.push(facts.length ? link : `You can use the ${link} page for this request.`)
  }
  return { action: "answer", reply: facts.join(" "), cited_ids: [hit.item.id], confidence: 1,
    next_step: includePage ? "link" : "none", offer_email: false }
}
