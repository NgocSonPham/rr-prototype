import Image from "next/image"

// Inline the existing animated brand asset so a cold navigation never waits on a second request.
export function LoadingMark() {
  return (
    <i className="rr-loading-mark" aria-hidden="true">
      <Image unoptimized loading="eager" src="data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA2NCA2NCIgcm9sZT0iaW1nIiBhcmlhLWxhYmVsPSJMb2FkaW5nIj48c3R5bGU+QGtleWZyYW1lcyBsaWZ0ezAlLDEwMCV7dHJhbnNmb3JtOnRyYW5zbGF0ZSgtMXB4LDFweCl9NTAle3RyYW5zZm9ybTp0cmFuc2xhdGUoMnB4LC0ycHgpfX1Aa2V5ZnJhbWVzIHBpbmd7MCUsMTAwJXtvcGFjaXR5Oi4xOH01MCV7b3BhY2l0eToxfX1AbWVkaWEocHJlZmVycy1yZWR1Y2VkLW1vdGlvbjpuby1wcmVmZXJlbmNlKXsuc2hpcHthbmltYXRpb246bGlmdCAxLjJzIGVhc2UtaW4tb3V0IGluZmluaXRlfS50cmFpbHthbmltYXRpb246cGluZyAxLjJzIGVhc2UtaW4tb3V0IGluZmluaXRlfX08L3N0eWxlPjxnIGNsYXNzPSJzaGlwIiA+PGcgdHJhbnNmb3JtPSJ0cmFuc2xhdGUoNiA2KSBzY2FsZSguOCkiPjxwYXRoIGZpbGw9IiNENTEwMjciIGZpbGwtcnVsZT0iZXZlbm9kZCIgZD0iTTYwIDNRNjEgMyA2MSA0QzYwIDI0IDUwIDM1IDM4IDQyTDM3IDUxIDI1IDYzIDI0IDQ2IDE4IDQwIDMxIDI3IDEzIDM2IDEgMzUgMTMgMjMgMjIgMjJDMzAgMTAgNDMgNCA2MCAzWk00MiAxNUE2LjggNi44IDAgMSAwIDQyIDI4LjZBNi44IDYuOCAwIDEgMCA0MiAxNVpNMTQgNDJRNiA0NSAyIDYyUTE4IDU4IDIyIDUwWiIvPjwvZz48L2c+PHBhdGggY2xhc3M9InRyYWlsIiBzdHJva2U9IiNENTEwMjciIHN0cm9rZS13aWR0aD0iMyIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIiBkPSJNNCA0OWw2IC02bTUgMTcgNiAtNiIvPjwvc3ZnPg==" width={48} height={48} alt="" />
    </i>
  )
}

type LoadingStateProps = {
  label: string
  size?: "page" | "section" | "compact"
}

export function LoadingState({ label, size = "section" }: LoadingStateProps) {
  return (
    <span className="rr-loading-state" data-size={size} role="status" aria-live="polite">
      <LoadingMark />
      <span className="sr-only">{label}</span>
    </span>
  )
}
