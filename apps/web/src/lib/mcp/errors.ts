/** A tool-level failure. The MCP server returns `code: message` as an error
 * result and writes the same status to mcp_calls. `denied` is used for scope
 * and rate-limit refusals, so the audit log can tell them apart from bad input. */
export class McpToolError extends Error {
  readonly code: string
  readonly denied: boolean

  constructor(code: string, message: string, denied = false) {
    super(message)
    this.name = "McpToolError"
    this.code = code
    this.denied = denied
  }
}