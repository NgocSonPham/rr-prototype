export const brandSteps = [
  "Reading workoptional.ai…",
  "Extracting brand voice & colors…",
  "Drafting WorkOptional.ai profile…",
  "Saving logo and palette…",
]
export const chatSteps = ["Ikigai is reviewing your brief…", "Consulting specialist crew…"]
export const trendSteps = ["Scanning AI & productivity trends…", "Drafting WorkOptional Book 2 posts…", "Generating visual assets…"]

export async function runDemo(steps: readonly string[], report?: (label: string) => void, signal?: AbortSignal) {
  for (const label of steps) {
    signal?.throwIfAborted()
    report?.(label)
    if (process.env.NODE_ENV !== "test") await new Promise(resolve => setTimeout(resolve, 600))
  }
  signal?.throwIfAborted()
}
