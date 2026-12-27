import { cn } from "@chatbotx.io/ui/lib/utils"
import type { LucideIcon } from "lucide-react"
import type { ReactNode } from "react"

/** One headline number with a label above and a short note below. */
export function StatTile({
  label,
  value,
  hint,
  icon: Icon,
}: {
  label: string
  value: ReactNode
  hint?: ReactNode
  icon: LucideIcon
}) {
  return (
    <div className="rounded-lg border bg-card p-5">
      <div className="flex items-start justify-between gap-2">
        <p className="text-muted-foreground text-sm">{label}</p>
        <span className="rounded-md bg-muted p-1.5 text-muted-foreground">
          <Icon aria-hidden="true" className="size-4" />
        </span>
      </div>
      <p className="mt-3 font-bold text-2xl tabular-nums tracking-tight">
        {value}
      </p>
      {hint && <p className="mt-1 text-muted-foreground text-sm">{hint}</p>}
    </div>
  )
}

export function ReportSection({
  title,
  description,
  aside,
  children,
  className,
}: {
  title: string
  description?: ReactNode
  aside?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section className={cn("rounded-lg border bg-card", className)}>
      <header className="flex flex-wrap items-start justify-between gap-3 p-5 pb-3">
        <div className="space-y-1">
          <h4 className="font-semibold text-sm">{title}</h4>
          {description && (
            <p className="text-muted-foreground text-xs">{description}</p>
          )}
        </div>
        {aside}
      </header>
      {children}
    </section>
  )
}

export function ReportEmpty({ children }: { children: ReactNode }) {
  return (
    <p className="px-5 py-10 text-center text-muted-foreground text-sm">
      {children}
    </p>
  )
}

export function ReportNote({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-md border border-dashed px-4 py-3 text-muted-foreground text-sm">
      {children}
    </p>
  )
}
