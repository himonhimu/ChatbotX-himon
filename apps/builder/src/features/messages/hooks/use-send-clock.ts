"use client"

import { useEffect, useState } from "react"

const TICK_MS = 5000

/**
 * The current time, re-read every few seconds while `running`. A "sending"
 * status is time-boxed, so something has to re-render the list for it to
 * lapse when no realtime event ever arrives.
 */
export const useSendClock = (running: boolean): number => {
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (!running) {
      return
    }
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), TICK_MS)
    return () => clearInterval(timer)
  }, [running])

  // Never behind the wall clock: a message written after the last tick must
  // not look like it comes from the future.
  return running ? Math.max(now, Date.now()) : now
}
