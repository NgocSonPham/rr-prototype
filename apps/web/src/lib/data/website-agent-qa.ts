"use client"

import { getClient } from "./client"
import { QA_ERRORS, type QaScope, type QaVersion } from "../website-agent/qa/types"

export class QaRequestError extends Error {
  constructor(readonly code: string) {
    super(QA_ERRORS[code] ?? "Website agent QA is temporarily unavailable.")
  }
}

export async function qaRequest<T>(scope: QaScope, action: string, fields = {}, signal?: AbortSignal): Promise<T> {
  const client = getClient()
  if (!client) throw new QaRequestError("not_signed_in")
  const { data, error } = await client.auth.getSession()
  if (error || !data.session) throw new QaRequestError("not_signed_in")
  const response = await fetch("/api/website-agent/qa", {
    method: "POST", signal,
    headers: { "content-type": "application/json", authorization: `Bearer ${data.session.access_token}` },
    body: JSON.stringify({ ...scope, action, ...fields }),
  })
  const result = await response.json()
  if (!response.ok) throw new QaRequestError(result.error)
  return result
}

export function qaRunKey(runId: string, version: QaVersion) {
  return { runId, target: version.target, versionId: version.id, revision: version.revision }
}
