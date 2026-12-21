// Full dates are one piece of evidence. A translation may change how the
// month is written without licensing that number anywhere else in the reply.
export const MONTHS = "jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?"
const months = MONTHS.split("|").map(month => month.slice(0, 3))
export const fullDate = new RegExp([
  String.raw`(?<!\d)\d{4}年\d{1,2}月\d{1,2}日|`,
  String.raw`(?<![\p{L}\d])(?:`,
  String.raw`\d{1,2}(?:st|nd|rd|th)? +(?:of +)?(?:${MONTHS})\.?,? +\d{4}`,
  String.raw`|(?:${MONTHS})\.? +\d{1,2}(?:st|nd|rd|th)?,? +\d{4}`,
  String.raw`|\d{1,2} +tháng +\d{1,2} +(?:năm +)?\d{4}`,
  String.raw`|\d{1,2}(?<separator>[./-])\d{1,2}\k<separator>\d{4}`,
  String.raw`|\d{4}-\d{1,2}-\d{1,2}`,
  String.raw`)(?![\p{L}\d])`,
].join(""), "giu")

export function dateSpans(text: string) {
  return Array.from(text.matchAll(fullDate), match => {
    const [a, b, c] = match[0].toLowerCase().replace(/(\d)(?:st|nd|rd|th)\b/, "$1")
      .replace(/\bof\b|tháng|năm|[年月日]/g, " ").split(/[ ,./-]+/)
    const [d, m, y] = a.length === 4 && /^\d+$/.test(a) ? [c, b, a] : /^\d+$/.test(a) ? [a, b, c] : [b, a, c]
    const day = Number(d), year = Number(y)
    const month = Number(m) || months.indexOf(m.slice(0, 3)) + 1
    const date = new Date(Date.UTC(year, month - 1, day))
    const valid = date.getUTCDate() === day && date.getUTCMonth() === month - 1 && date.getUTCFullYear() === year
    return { start: match.index, end: match.index + match[0].length, key: valid ? date.getTime() : null }
  })
}
