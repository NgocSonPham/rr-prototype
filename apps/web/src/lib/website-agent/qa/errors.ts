/** A QA request failure with a client-facing code and HTTP status. */
export class QaError extends Error {
  constructor(readonly code: string, readonly status: number) {
    super(code)
  }
}