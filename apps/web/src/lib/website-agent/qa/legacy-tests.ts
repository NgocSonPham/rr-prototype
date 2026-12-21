import { BOOK2_CASES, BOOK2_SCENARIOS } from "./book2-suite"
import { BOOK2_EXPECTATIONS } from "./book2-expectations"
import type { TestItem } from "./owner-tests"

// Server-side reference for grading existing, unedited campaign tests only.
export function book2Tests(): TestItem[] {
  const cases = BOOK2_CASES.map((item): TestItem => ({
    key: `book2:${item.id}`,
    question: item.question,
    expectation: BOOK2_EXPECTATIONS[item.id] ?? item.reply,
    origin: "seeded",
  }))
  const steps = BOOK2_SCENARIOS.flatMap((scenario) => scenario.steps.map((step, index): TestItem => ({
    key: `book2:${scenario.id}:${index}`,
    question: step.question,
    expectation: step.note,
    origin: "seeded",
    chain: { id: scenario.id, name: scenario.name, step: index, steps: scenario.steps.length },
  })))
  return [...cases, ...steps]
}
