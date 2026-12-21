"use client"

import { getClient } from "./client"
import { TEST_ERRORS } from "../website-agent/qa/owner-tests"
import type { QaScope } from "../website-agent/qa/types"

export class TestRequestError extends Error {
  constructor(readonly code: string) {
    super(TEST_ERRORS[code] ?? TEST_ERRORS.tests_unavailable)
  }
}

/** One signed-in call to /api/website-agent/tests. */
export async function testsRequest<T>(scope: QaScope, action: string, fields = {}): Promise<T> {
  const client = getClient()
  if (!client) throw new TestRequestError("not_signed_in")
  const { data, error } = await client.auth.getSession()
  if (error || !data.session) throw new TestRequestError("not_signed_in")
  const response = await fetch("/api/website-agent/tests", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${data.session.access_token}` },
    body: JSON.stringify({ ...scope, action, ...fields }),
  }).catch(() => null)
  if (!response) throw new TestRequestError("tests_unavailable")
  const result = await response.json().catch(() => ({ error: "tests_unavailable" }))
  if (!response.ok) throw new TestRequestError(result.error)
  return result as T
}
