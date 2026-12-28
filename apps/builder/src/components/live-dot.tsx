import { cn } from "@chatbotx.io/ui/lib/utils"

/** A pulsing green dot: this person is working right now. */
export function LiveDot({
  label,
  className,
}: {
  label: string
  className?: string
}) {
  return (
    <span
      aria-label={label}
      className={cn("relative inline-flex size-2.5 shrink-0", className)}
      role="img"
      title={label}
    >
      <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-500 opacity-75" />
      <span className="relative inline-flex size-2.5 rounded-full bg-emerald-500" />
    </span>
  )
}
