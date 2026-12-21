import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "../../lib/utils"

export const emptyStateVariants = cva(
  "grid min-w-0 place-items-center text-center text-sm text-foreground [overflow-wrap:anywhere]",
  {
    variants: {
      surface: {
        canvas: "rounded-2xl border bg-card [background-image:radial-gradient(var(--border)_1px,transparent_1px)] [background-size:18px_18px]",
        card: "rounded-2xl border bg-card text-card-foreground",
        subtle: "rounded-xl border border-dashed bg-muted/20",
        plain: "",
      },
      size: {
        page: "min-h-80 p-4 sm:p-8",
        section: "p-6 sm:p-10",
        compact: "p-3",
      },
      tone: {
        default: "",
        primary: "[&_[data-slot=empty-icon]]:text-primary",
        muted: "[&_[data-slot=empty-icon]]:text-muted-foreground",
        error: "[&_[data-slot=empty-icon]]:text-destructive [&_h2]:text-destructive",
      },
    },
    defaultVariants: { surface: "plain", size: "section", tone: "default" },
  },
)

type EmptyStateProps = Omit<React.ComponentProps<"div">, "title" | "role" | "children"> &
  VariantProps<typeof emptyStateVariants> & {
    icon?: React.ReactNode
    title: React.ReactNode
    description?: React.ReactNode
    action?: React.ReactNode
    role?: "status" | "alert"
    testId?: string
  }

export function EmptyState({
  icon, title, description, action, surface, size, tone, role = "status", testId, className, ...props
}: EmptyStateProps) {
  return (
    <div
      data-slot="empty-state"
      data-testid={testId}
      role={role}
      className={cn(emptyStateVariants({ surface, size, tone }), className)}
      {...props}
    >
      <div className={cn("min-w-0 max-w-sm", surface === "canvas" && "rounded-2xl bg-card p-6")}>
        {icon != null && (
          <div
            aria-hidden="true"
            data-slot="empty-icon"
            className={cn("flex justify-center", size === "page" ? "mb-4 [&_svg]:size-10" :
              size === "compact" ? "mb-2 [&_svg]:size-5" : "mb-3 [&_svg]:size-7")}
          >
            {icon}
          </div>
        )}
        <h2 className={cn("font-semibold", size === "page" && "text-lg")}>{title}</h2>
        {description != null && (
          <div className={cn("text-muted-foreground", size === "page" ? "mt-2" : "mt-1")}>
            {description}
          </div>
        )}
        {action != null && (
          <div className={cn("flex flex-wrap justify-center gap-2", size === "page" ? "mt-5" : "mt-3")}>
            {action}
          </div>
        )}
      </div>
    </div>
  )
}
