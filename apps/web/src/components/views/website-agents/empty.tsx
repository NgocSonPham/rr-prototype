"use client"

import { Card, CardTitle, Pill, Sub } from "./ui"

/** Placeholder for the screens B38 and B39 fill (Conversations, Websites). */
export function EmptyScreen({ title, note, badge }: { title: string; note: string; badge?: string }) {
  return (
    <Card className="items-center gap-2 px-6 py-16 text-center">
      <CardTitle>{title}</CardTitle>
      {badge && <Pill tone="info">{badge}</Pill>}
      <Sub className="max-w-md">{note}</Sub>
    </Card>
  )
}