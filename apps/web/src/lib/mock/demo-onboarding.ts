import { EMPTY_FORM, type ProjectForm } from "../onboarding/state"

export const demoProject: ProjectForm = {
  ...EMPTY_FORM,
  name: "The Ten Commandments for the AI Age",
  website: "https://workoptional.ai",
  references: "https://workoptional.ai/book",
  description: "Run a 14-day launch sprint for San Eng, Dr. Felix Arndt and Alvin Foo’s Book 2, releasing 23 Feb 2027. Aim for 100 confirmed opt-in signups at workoptional.ai/book. Net proceeds go to charity.",
  goal: "launch",
  channels: ["linkedin", "facebook"],
}
export const audience = "Knowledge workers, founders, executives and mid-career professionals."
export const positioning = "Book 2 helps readers reclaim time with AI while keeping human judgment in charge."
export const voice = "Grounded, practical and educational. Cite sources and never give investment advice."
export const rule = "Challenge the myth that AI can decide for us. Automate routine work, verify claims and let people make the final call."
export const imagery = ["book2-cover.jpg", "authors-meet.jpg", "book2-reading-desk.jpg"]
export const connectionKey = "rr:demo:connections"
export function demoConnections(): string[] {
  try { return JSON.parse(sessionStorage.getItem(connectionKey) || "[]") } catch { return [] }
}

export const demoBrandDrafts = {
  socialDrafts: {
    fb: "What would you do with an extra hour each week? Try one rule from The Ten Commandments for the AI Age. Let AI draft, then verify the facts yourself. Join us at workoptional.ai/book.",
    li: "Which decisions should stay human? San Eng, Dr. Felix Arndt and Alvin Foo share ten practical rules in The Ten Commandments for the AI Age. Launching 23 February 2027. Net proceeds go to charity. Join the list at workoptional.ai/book.",
    ig: "One myth to drop. AI always knows best. One rule to keep. Check the source before you share. Discover Book 2 on 23 February. #WorkOptional #AIAge",
  },
  emailDraft: "A first look at Book 2\n\nHow much of your workday could you reclaim? Join San Eng, Dr. Felix Arndt and Alvin Foo on 23 February 2027 for The Ten Commandments for the AI Age. Net proceeds go to charity.\n\nJoin the launch list at workoptional.ai/book.",
  heroDraft: "Automate work. Amplify life.\n\nTen myths to drop, ten rules to keep. Reclaim time with AI while keeping human judgment in charge.\n\nJoin the Book 2 launch list →",
}
