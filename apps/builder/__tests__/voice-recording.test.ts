import { describe, expect, test } from "vitest"
import {
  buildVoiceFile,
  formatRecordingTime,
  pickVoiceMimeType,
  voiceFileFormat,
} from "@/features/messages/lib/voice-recording"

describe("pickVoiceMimeType", () => {
  test("prefers MP4/AAC, the format Messenger accepts", () => {
    expect(pickVoiceMimeType(() => true)).toBe("audio/mp4;codecs=mp4a.40.2")
  })

  test("falls back to WebM when MP4 recording is unavailable", () => {
    expect(pickVoiceMimeType((type) => type.startsWith("audio/webm"))).toBe(
      "audio/webm;codecs=opus",
    )
  })

  test("returns null when the browser can record nothing usable", () => {
    expect(pickVoiceMimeType(() => false)).toBeNull()
  })
})

describe("voiceFileFormat", () => {
  test("drops the codec suffix and names MP4 audio .m4a", () => {
    expect(voiceFileFormat("audio/mp4;codecs=mp4a.40.2")).toEqual({
      type: "audio/mp4",
      extension: "m4a",
    })
  })

  test("names WebM audio .webm", () => {
    expect(voiceFileFormat("audio/webm;codecs=opus")).toEqual({
      type: "audio/webm",
      extension: "webm",
    })
  })
})

describe("buildVoiceFile", () => {
  test("builds an audio file the attachment path files as audio", () => {
    const file = buildVoiceFile(
      [new Uint8Array([1, 2, 3])],
      "audio/mp4;codecs=mp4a.40.2",
      new Date(1_700_000_000_000),
    )

    expect(file.name).toBe("voice-message-1700000000000.m4a")
    expect(file.type).toBe("audio/mp4")
    expect(file.size).toBe(3)
  })
})

describe("formatRecordingTime", () => {
  test("formats seconds as m:ss", () => {
    expect(formatRecordingTime(0)).toBe("0:00")
    expect(formatRecordingTime(7)).toBe("0:07")
    expect(formatRecordingTime(75)).toBe("1:15")
  })
})
