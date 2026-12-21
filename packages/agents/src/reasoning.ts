// Some models (DeepSeek, Qwen) write their reasoning into the reply as
// <think>…</think>. It is kept apart from the reply: the chat shows it folded
// ("Thought for 12s"), and nothing else (Inbox, plans, posts) ever gets it.

const OPEN = /<\s*(think|thinking)\s*>/i
const CLOSE_ANY = /<\s*\/\s*(?:think|thinking)\s*>/gi

/** Reasoning this short ("Done", "ok") says nothing: it is dropped, not shown. */
const MIN_REASONING = 12

/**
 * The reply without its reasoning, and the reasoning text (null when there is
 * none worth showing). Handles, in any case and spacing:
 * - closed blocks, several of them, <think> or <thinking>;
 * - an opening tag never closed (still streaming): everything after it;
 * - closing tags with no opening one (the API ate it, or a duplicate like
 *   "<think>Done</think></think>Reply"): everything before the LAST closing tag.
 */
export function splitReasoning(text: string): { body: string; reasoning: string | null } {
  const thoughts: string[] = []
  let rest = text
  // Leading reasoning whose opening tag is missing: up to the last closing tag
  // that has no opening tag before it.
  for (;;) {
    const open = OPEN.exec(rest)
    const close = new RegExp(CLOSE_ANY.source, "i").exec(rest)
    if (!open) break
    if (close && close.index < open.index) break
    const after = rest.slice(open.index + open[0].length)
    const end = new RegExp(CLOSE_ANY.source, "i").exec(after)
    if (!end) {
      thoughts.push(after)
      rest = rest.slice(0, open.index)
      break
    }
    thoughts.push(after.slice(0, end.index))
    rest = rest.slice(0, open.index) + after.slice(end.index + end[0].length)
  }
  // Closing tags left over: everything before the last one is reasoning.
  const closes = [...rest.matchAll(CLOSE_ANY)]
  const last = closes.at(-1)
  if (last && last.index !== undefined) {
    thoughts.push(rest.slice(0, last.index).replace(CLOSE_ANY, "").replace(new RegExp(OPEN.source, "gi"), ""))
    rest = rest.slice(last.index + last[0].length)
  }
  const reasoning = thoughts.map((t) => t.trim()).filter(Boolean).join("\n\n")
  return { body: rest.trim(), reasoning: reasoning.length >= MIN_REASONING ? reasoning : null }
}
