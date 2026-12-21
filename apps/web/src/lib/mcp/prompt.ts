// The text behind "Copy prompt" on the Developers / Connections screens. Each
// platform gets the MCP URL, the agent name and the current steps for adding a
// custom connector. The token is never included: people paste their own.

export const MCP_PLATFORMS = ["grok", "claude", "chatgpt", "other"] as const
export type McpPlatform = (typeof MCP_PLATFORMS)[number]

/** Accept the labels the UI shows ("Grok Bot", "ChatGPT", …). */
export function normalizePlatform(value: string | null | undefined): McpPlatform | null {
  const key = (value ?? "").trim().toLowerCase().replace(/[^a-z]/g, "")
  if (key === "grok" || key === "grokbot") return "grok"
  if (key === "claude") return "claude"
  if (key === "chatgpt" || key === "openai") return "chatgpt"
  if (key === "other" || key === "cursor" || key === "mcp") return "other"
  return null
}

export type PromptInput = { url: string; agentName: string }

/** "the "Consultant" website agent", or every assistant of the project when no name is given. */
type Target = { what: string; tools: string }

const INTRO: Record<McpPlatform, (input: { url: string } & Target) => string> = {
  grok: ({ url, what, tools }) =>
    [
      `Connect the WorkOptional MCP server so I can read and train ${what}.`,
      "",
      "1. In Grok, open Settings › Connect Apps and scroll down to Add a custom connector.",
      `2. Type a name such as WorkOptional and paste the server URL: ${url}`,
      "3. Grok opens WorkOptional: sign in, choose the project and click Allow.",
      `4. Then use the tools: list_agents, get_agent, get_draft_status and sync_agent ${tools}.`,
    ].join("\n"),
  claude: ({ url, what, tools }) =>
    [
      `Connect the WorkOptional MCP server so I can read and train ${what}.`,
      "",
      "1. In Claude, open Settings › Connectors › Add custom connector.",
      `2. URL: ${url}`,
      "3. Sign in to WorkOptional in the tab that opens, choose the project and click Allow.",
      `4. Then use the tools: list_agents, get_agent, get_draft_status and sync_agent ${tools}.`,
    ].join("\n"),
  chatgpt: ({ url, what, tools }) =>
    [
      `Connect the WorkOptional MCP server so I can read and train ${what}.`,
      "",
      "1. In ChatGPT, open Connectors (developer mode) and add an MCP server.",
      `2. URL: ${url}`,
      "3. Sign in to WorkOptional in the tab that opens, choose the project and click Allow.",
      `4. Then use the tools: list_agents, get_agent, get_draft_status and sync_agent ${tools}.`,
    ].join("\n"),
  other: ({ url, what }) =>
    [
      `Add this MCP server to your AI tool's mcp.json to train ${what}:`,
      "",
      "{",
      '  "mcpServers": {',
      '    "workoptional": {',
      `      "url": "${url}",`,
      '      "headers": { "Authorization": "Bearer rr_mcp_…" }',
      "    }",
      "  }",
      "}",
      "",
      "Replace rr_mcp_… with a project token from Project settings › AI tools.",
    ].join("\n"),
}

/** The copy-ready prompt for one platform. Without an agent name it covers the whole project. */
export function copyPrompt(platform: McpPlatform, input: PromptInput): string {
  const name = input.agentName.trim()
  const target: Target = name
    ? { what: `the "${name}" website agent`, tools: `for "${name}"` }
    : { what: "my website agents", tools: "on any assistant of the project" }
  return [
    INTRO[platform]({ url: input.url.trim(), ...target }),
    "",
    "MCP can read the agent and push drafts; it never publishes. Publish from WorkOptional › Website assistants › Versions after reviewing the draft.",
  ].join("\n")
}
