"use client"

import { Button } from "@chatbotx.io/ui/components/ui/button"
import { MicIcon, SendHorizonalIcon, Trash2Icon } from "lucide-react"
import { useTranslations } from "next-intl"
import { useCallback, useEffect, useRef, useState } from "react"
import { toast } from "sonner"
import {
  buildVoiceFile,
  formatRecordingTime,
  MAX_VOICE_RECORDING_SECONDS,
  pickVoiceMimeType,
} from "../lib/voice-recording"

type VoiceRecorderProps = {
  disabled?: boolean
  /** Called with the finished clip when the agent presses send. */
  onRecorded: (file: File) => void
  /** Lets the composer hide its other controls while a clip is recording. */
  onRecordingChange?: (isRecording: boolean) => void
}

/**
 * Microphone button for the message composer. Idle it is a single icon; while
 * recording it becomes "discard · timer · send". The clip is handed to the
 * composer as an ordinary file, so it travels the same attachment path as any
 * other upload.
 */
export function VoiceRecorder({
  disabled = false,
  onRecorded,
  onRecordingChange,
}: VoiceRecorderProps) {
  const t = useTranslations("messages")
  const [isRecording, setIsRecording] = useState(false)
  const [seconds, setSeconds] = useState(0)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const chunksRef = useRef<BlobPart[]>([])
  // Decided when the recording is stopped: send the clip or throw it away.
  const shouldSendRef = useRef(false)

  const releaseMicrophone = useCallback(() => {
    for (const track of streamRef.current?.getTracks() ?? []) {
      track.stop()
    }
    streamRef.current = null
    recorderRef.current = null
  }, [])

  const finish = useCallback(
    (send: boolean) => {
      shouldSendRef.current = send
      const recorder = recorderRef.current
      if (recorder && recorder.state !== "inactive") {
        recorder.stop()
      } else {
        releaseMicrophone()
      }
      setIsRecording(false)
      onRecordingChange?.(false)
    },
    [onRecordingChange, releaseMicrophone],
  )

  // Tick the timer, and stop on its own at the length limit.
  useEffect(() => {
    if (!isRecording) {
      return
    }
    const interval = window.setInterval(() => {
      setSeconds((current) => current + 1)
    }, 1000)
    return () => window.clearInterval(interval)
  }, [isRecording])

  useEffect(() => {
    if (isRecording && seconds >= MAX_VOICE_RECORDING_SECONDS) {
      finish(true)
    }
  }, [isRecording, seconds, finish])

  // Never leave the microphone open after the composer unmounts.
  useEffect(
    () => () => {
      shouldSendRef.current = false
      const recorder = recorderRef.current
      if (recorder && recorder.state !== "inactive") {
        recorder.stop()
      }
      for (const track of streamRef.current?.getTracks() ?? []) {
        track.stop()
      }
    },
    [],
  )

  const start = async () => {
    const mimeType =
      typeof MediaRecorder === "undefined"
        ? null
        : pickVoiceMimeType((type) => MediaRecorder.isTypeSupported(type))
    if (!(mimeType && navigator.mediaDevices?.getUserMedia)) {
      toast.error(t("voiceUnsupported"))
      return
    }

    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    } catch {
      toast.error(t("microphoneBlocked"))
      return
    }

    const recorder = new MediaRecorder(stream, { mimeType })
    chunksRef.current = []
    shouldSendRef.current = false
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) {
        chunksRef.current.push(event.data)
      }
    }
    recorder.onstop = () => {
      const chunks = chunksRef.current
      chunksRef.current = []
      releaseMicrophone()
      if (shouldSendRef.current && chunks.length > 0) {
        onRecorded(buildVoiceFile(chunks, mimeType))
      }
    }

    streamRef.current = stream
    recorderRef.current = recorder
    recorder.start()
    setSeconds(0)
    setIsRecording(true)
    onRecordingChange?.(true)
  }

  if (!isRecording) {
    return (
      <Button
        aria-label={t("recordVoice")}
        className="px-2 py-1.5 [&_svg]:size-5"
        disabled={disabled}
        onClick={start}
        title={t("recordVoice")}
        type="button"
        variant="ghost"
      >
        <MicIcon aria-hidden="true" />
      </Button>
    )
  }

  return (
    <div className="flex items-center gap-1">
      <Button
        aria-label={t("discardRecording")}
        className="px-2 py-1.5 [&_svg]:size-5"
        onClick={() => finish(false)}
        title={t("discardRecording")}
        type="button"
        variant="ghost"
      >
        <Trash2Icon aria-hidden="true" />
      </Button>
      <span
        aria-live="off"
        className="flex items-center gap-1.5 font-medium text-sm tabular-nums"
        role="timer"
      >
        <span className="size-2 animate-pulse rounded-full bg-destructive" />
        {formatRecordingTime(seconds)}
      </span>
      <Button
        aria-label={t("sendRecording")}
        className="px-2 py-1.5 text-primary [&_svg]:size-5"
        onClick={() => finish(true)}
        title={t("sendRecording")}
        type="button"
        variant="ghost"
      >
        <SendHorizonalIcon aria-hidden="true" />
      </Button>
    </div>
  )
}
