const negativeContact = /\b(?:rather not|prefer not|not comfortable|uncomfortable|do not|don t|dont|wouldn t|will not|won t|can t|cannot|never|no more|stop|khong|dung)(?: \w+){0,8} (?:e ?mail|contact me|contact form|follow up|lien he|bieu mau|thu dien tu|so dien thoai)\b/
const englishEmailRefusal = /\b(?:no email|without email|(?:do not|don t|cant|can t|cannot|won t|will not|unable to) (?:have|use|share|provide|give|leave|access|send)(?: \w+){0,4} email|email (?:is not|isn t|won t|doesn t|is unavailable))\b/
const vietnameseEmailRefusal = /\bkhong (?:co|the|muon|dung|su dung|gui|chia se|de lai|tien)(?: \w+){0,4} (?:email|thu dien tu)\b/

/** Check explicit refusal in the existing transcript, including held threads. */
export function declinedEmail(text) {
  const normalized = text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd')
    .replace(/[^a-z0-9]+/g, ' ')
  return negativeContact.test(normalized) || englishEmailRefusal.test(normalized) || vietnameseEmailRefusal.test(normalized)
}
