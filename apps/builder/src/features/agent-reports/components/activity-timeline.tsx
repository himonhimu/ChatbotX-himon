import type {
  ActivitySegment,
  ActivitySegmentKind,
} from "@chatbotx.io/business"
import { cn } from "@chatbotx.io/ui/lib/utils"

const DAY_MINUTES = 1440
const TICKS = ["00:00", "06:00", "12:00", "18:00", "24:00"]

export const ACTIVITY_SEGMENT_CLASS: Record<ActivitySegmentKind, string> = {
  working: "bg-emerald-500",
  break: "bg-amber-500",
  waiting: "bg-red-500",
}

// Slow replies are drawn last so they stay visible on top of working time.
const DRAW_ORDER: ActivitySegmentKind[] = ["break", "working", "waiting"]

/** One user's day as a 24-hour bar: working, breaks and slow replies. */
export function ActivityTimeline({
  segments,
  label,
}: {
  segments: ActivitySegment[]
  label: string
}) {
  return (
    <div className="w-44" dir="ltr">
      <div
        aria-label={label}
        className="relative h-5 overflow-hidden rounded-sm bg-muted"
        role="img"
      >
        {DRAW_ORDER.flatMap((kind) =>
          segments
            .filter((segment) => segment.kind === kind)
            .map((segment) => (
              <span
                className={cn(
                  "absolute inset-y-0",
                  ACTIVITY_SEGMENT_CLASS[kind],
                )}
                key={`${kind}-${segment.start}-${segment.end}`}
                style={{
                  left: `${(segment.start / DAY_MINUTES) * 100}%`,
                  // Keep even a one-minute stretch at least a pixel wide.
                  width: `max(1px, ${((segment.end - segment.start) / DAY_MINUTES) * 100}%)`,
                }}
              />
            )),
        )}
      </div>
      <div className="mt-1 flex justify-between text-[10px] text-muted-foreground tabular-nums">
        {TICKS.map((tick) => (
          <span key={tick}>{tick}</span>
        ))}
      </div>
    </div>
  )
}
