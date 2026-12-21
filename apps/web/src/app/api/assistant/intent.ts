export const cleanName = (name: string) => name.normalize("NFC").trim().replace(/\s+/gu, " ")
export const validName = (name: string) => /^[\p{L}\p{N}][\p{L}\p{M}\p{N} .’'_-]{0,31}$/u.test(name)

// Only an entire, direct user command may change the profile. Never parse assistant output.
export function renameIntent(message: string): string | null {
  const match =
    /^(?:(?:tôi|mình) muốn đổi tên bạn thành|đổi tên bạn thành|change your name to|rename yourself to) ([^\r\n]*)$/iu.exec(
      message.trim(),
    )
  if (!match) return null
  const name = cleanName(match[1]).replace(/[.!]$/, "")
  return validName(name) &&
    !/[’']$/.test(name) &&
    !/(?:^| )(hay|hoặc|và|rồi|nếu|or|and|if|then|được|không)(?: |$)/iu.test(name)
    ? name
    : ""
}
