/**
 * Every tool failure is a `ToolError` with a stable `code`, so the runtime can
 * hand it back to the model as a result instead of crashing the turn (#31).
 */
export class ToolError extends Error {
  readonly code: string

  constructor(code: string, message: string, options?: { cause?: unknown }) {
    super(message, options)
    this.name = "ToolError"
    this.code = code
  }
}

/** Read a required non-empty string field from untrusted tool input. */
export function requireString(input: unknown, field: string): string {
  if (typeof input !== "object" || input === null) {
    throw new ToolError("invalid_input", `Expected an object with a "${field}" field.`)
  }
  const value = (input as Record<string, unknown>)[field]
  if (typeof value !== "string" || value.trim() === "") {
    throw new ToolError("invalid_input", `"${field}" must be a non-empty string.`)
  }
  return value.trim()
}
