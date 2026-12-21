import { TEST_LIMITS } from "../qa/owner-tests"
import type { KnowledgeItem } from "./types"

/** Markdown to one line of plain words (for a test's expectation or a preview). */
export function plainText(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^\s{0,3}(?:#{1,6}\s+|>\s?|[-*+]\s+|\d+[.)]\s+)/gm, "")
    .replace(/[*_`~]+/g, "")
    .replace(/\s+/g, " ")
    .trim()
}

/** The owner test "Also add as a test" creates: the question and what a good answer says. */
export function testFromQa(question: string, answer: string): { question: string; expectation: string } {
  const prefix = "Gives this answer: "
  const plain = plainText(answer)
  const room = TEST_LIMITS.expectation - prefix.length
  const said = plain.length > room ? `${plain.slice(0, room - 1).trimEnd()}…` : plain
  return { question: question.trim().slice(0, TEST_LIMITS.question), expectation: `${prefix}${said}` }
}

// Skip the entire item when the answer mixes public text with private instructions.
const privateText = /\b(?:q\s*0?5[12]|hold|internal(?:[- ]only)?|team notes?|scrub[- ]?log|do not (?:share|publish|disclose)|instructions? for (?:the )?(?:assistant|agent)|chỉ dẫn)\b|ghi chú nội bộ|<!--/iu

export function testSource(item: Pick<KnowledgeItem, "id" | "title" | "body" | "questions" | "kind">) {
  if (item.kind === "note" || privateText.test([item.title, item.body, ...item.questions].join("\n"))) return null
  const question = item.kind === "faq" || item.title.endsWith("?")
    ? item.title : item.questions[0] || `What should I know about ${item.title}?`
  if (!plainText(item.body)) return null
  return { id: item.id, ...testFromQa(question, item.body) }
}
