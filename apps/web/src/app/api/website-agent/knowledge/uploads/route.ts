// Knowledge imports and upload history: start (signed upload URL), process /
// retry (read and convert, at most a few minutes), list, get, accept into the draft,
// discard.
import { handleKnowledgeUploads } from "@/lib/website-agent/knowledge/uploads-http"
import { knowledgeModel } from "@/lib/website-agent/knowledge/model"

export const runtime = "nodejs"
// Reading and converting one file fits in one function call: extraction is a
// few seconds and each small model batch is capped at 45 s, four at a time.
export const maxDuration = 300

export function POST(request: Request): Promise<Response> {
  return handleKnowledgeUploads(request, { model: knowledgeModel })
}
