// The skill library: practical marketing and platform know-how, written as
// skills/<name>.md and compiled into skills.generated.ts. Agents get the
// bodies of their own skills in every turn, inside a token budget, so a
// cheap model still works from proven frameworks instead of guesses.
// Browser-safe (no file system): the web shows the same skills.

import { SKILL_FILES } from "./skills.generated.ts"

export type Skill = { name: string; title: string; description: string; agents: string[]; body: string; tokens: number }

/** Rough token count (characters / 4), the same rule as the company brain. */
const tokensOf = (text: string) => Math.ceil(text.length / 4)

export const SKILLS: Skill[] = SKILL_FILES.map((s) => ({ ...s, agents: [...s.agents], tokens: tokensOf(s.body) }))

/** Default budget for skills in one turn. */
export const SKILL_BUDGET_TOKENS = 2600

export function skill(name: string): Skill | undefined {
  return SKILLS.find((s) => s.name === name)
}

/**
 * The skills to load for a turn: the agent's own skills, the ones named first
 * (the step's needs) first. Stops before the budget; a skill that does not fit
 * is listed by name and description only.
 */
export function skillsForTurn(names: readonly string[], budget = SKILL_BUDGET_TOKENS, first: readonly string[] = []): { loaded: Skill[]; listed: Skill[] } {
  const ordered = [...new Set([...first.filter((n) => names.includes(n)), ...names])].flatMap((n) => {
    const s = skill(n)
    return s ? [s] : []
  })
  const loaded: Skill[] = []
  const listed: Skill[] = []
  let used = 0
  for (const s of ordered) {
    if (used + s.tokens <= budget) {
      loaded.push(s)
      used += s.tokens
    } else listed.push(s)
  }
  return { loaded, listed }
}

const SKILL_TRIGGERS: [RegExp, string][] = [
  [/niche|ngách|chủ đề nào/i, "niche-finder"],
  [/trend|xu hướng|tin nóng|news|scan|quét/i, "trend-scan"],
  [/group|nhóm/i, "facebook-group-vetting"],
  [/a\/b|readout|lesson|bài học|số liệu|numbers/i, "ab-test-readout"],
  [/audience|persona|khán giả|đối tượng|research|nghiên cứu/i, "persona-research"],
  [/monetiz|kiếm tiền|affiliate|growth|tăng trưởng/i, "page-growth"],
  [/hook|attention|tò mò/i, "attention-without-bait"],
  [/profile|set up the page|page setup|about section|headline|hồ sơ/i, "profile-setup"],
]

/** The skills a task's title and brief call for, to load before the others. */
export function skillsFirstFor(text: string): string[] {
  return SKILL_TRIGGERS.filter(([re]) => re.test(text)).map(([, name]) => name)
}

/** The "## Your skills" section of a system prompt. */
export function skillSection(names: readonly string[], budget = SKILL_BUDGET_TOKENS, first: readonly string[] = []): string {
  const { loaded, listed } = skillsForTurn(names, budget, first)
  if (loaded.length === 0 && listed.length === 0) return ""
  return [
    "## Your skills (follow them; they are how this work is done well)",
    ...loaded.map((s) => s.body),
    listed.length > 0 ? `Other skills you have (ask for them if needed): ${listed.map((s) => `${s.name} (${s.description})`).join("; ")}` : "",
  ]
    .filter(Boolean)
    .join("\n\n")
}
