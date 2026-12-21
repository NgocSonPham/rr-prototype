// POST /api/website-agent/knowledge/uploads — knowledge imports and their
// history: start, process (also the retry), list, get, accept, discard.
// Same auth as the knowledge CRUD: members read, writers in the signed active
// project write.

import { adminClient, json, type Caller } from "../../connect/server"
import { isUuid } from "../../widget-core"
import type { KnowledgeModel } from "./convert"
import { failureResponse, isRevisionToken, signedScope } from "./http"
import { messageFor } from "./messages"
import { supabaseKnowledgeStore, type KnowledgeStore } from "./service"
import { acceptUpload, discardUpload, getUpload, listUploads, processUpload, startUpload } from "./uploads"

const WRITES = new Set(["start", "process", "accept", "discard"])

export type UploadDeps = {
  model: () => KnowledgeModel | null
  storeFor?: (caller: Caller) => KnowledgeStore
}

export async function handleKnowledgeUploads(request: Request, deps: UploadDeps): Promise<Response> {
  try {
    const signed = await signedScope(request, (body) => WRITES.has(String(body.action)))
    if (signed instanceof Response) return signed
    const { caller, body } = signed
    const scope = { workspaceId: signed.workspaceId, agentId: signed.agentId }
    const admin = adminClient()
    const action = body.action
    if (action !== "start" && action !== "list" && !isUuid(body.upload_id)) {
      return json({ error: "invalid_request", message: messageFor("invalid_request") }, 400)
    }
    const uploadId = body.upload_id as string
    switch (action) {
      case "start":
        return json(await startUpload(admin, caller, scope, { fileName: body.file_name, size: body.size, mime: body.mime }))
      case "process":
        return json({ upload: await processUpload(admin, caller, scope, uploadId, deps.model()) })
      case "list":
        return json(await listUploads(admin, caller, scope, typeof body.limit === "number" ? body.limit : 50))
      case "get":
        return json({ upload: await getUpload(admin, caller, scope, uploadId) })
      case "accept": {
        if (!isRevisionToken(body.revision)) return json({ error: "invalid_revision", message: messageFor("invalid_request") }, 400)
        const store = (deps.storeFor ?? ((who: Caller) => supabaseKnowledgeStore(who, admin)))(caller)
        return json(await acceptUpload(store, admin, caller, scope, { id: caller.user.id, name: caller.name },
          uploadId, body.revision, body.items))
      }
      case "discard":
        return json(await discardUpload(admin, caller, scope, uploadId))
      default:
        return json({ error: "invalid_action" }, 400)
    }
  } catch (error) {
    return failureResponse(error, "import_failed")
  }
}
