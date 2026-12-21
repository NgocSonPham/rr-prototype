// POST /api/widget/stream — SSE for a website agent's reply.
//
// The widget sends the visitor's message with the normal `send` action first,
// then calls this route with that message id. This route runs the same checked
// turn as the poll fallback; only after every check passes does it stream the
// checked text sentence by sentence. Raw model output is never streamed.
//
// Events (the format apps/web/src/widget/stream.js already reads):
//   event: delta  data: { text }
//   event: done   data: { message: { id, from, text, at, sources } }
//   event: error  data: { error }

import { widgetPreflight } from "@/lib/widget-security/http"
import { agentModel } from "@/lib/website-agent/model"
import { widgetStreamHandler } from "./handler"

export const runtime = "nodejs"

export const OPTIONS = widgetPreflight

export const POST = widgetStreamHandler(agentModel)
