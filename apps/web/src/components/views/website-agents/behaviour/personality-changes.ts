import { initialVoice, switches, traits } from "../../../../lib/website-agent/behaviour/personality"
import type { Behaviour } from "../../../../lib/website-agent/behaviour/types"

// Compare effective values, including the defaults shown for older snapshots.
// Keep the original strings in the editor while comparing trimmed server values.
export function changes(base: Behaviour | undefined, edits: Partial<Behaviour>, keepWhitespace = false) {
  const patch = { ...edits }
  if (!base) return patch
  const voice = patch.personality
  const saved = base.personality ?? initialVoice(base.tone)
  if (voice && voice.length === saved.length &&
    traits.every(([key]) => voice[key] === saved[key]) &&
    switches.every(([key]) => voice[key] === saved[key])) delete patch.personality
  if (patch.language === base.language) delete patch.language
  const comparable = (s: string) => keepWhitespace ? s : s.trim()
  if (patch.tone_note !== undefined && comparable(patch.tone_note) === comparable(base.tone_note)) delete patch.tone_note
  const examples = base.examples ?? []
  if (patch.examples?.length === examples.length && patch.examples.every((row, i) => {
    const original = examples[i]!
    return comparable(row.visitor) === original.visitor && comparable(row.preferred) === original.preferred && comparable(row.avoid) === original.avoid
  })) delete patch.examples
  return patch
}
