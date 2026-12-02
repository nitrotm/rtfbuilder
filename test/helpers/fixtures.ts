import { afterEach, beforeEach, vi } from "vitest"

import { RichTextDocumentBuilder, RTFPictureData, readBase64 } from "../../lib"
import { SectionBuilder } from "../../lib/builder/section"

/** Fixed clock for outputs that embed the current date (must stay within 1980-2099 for zip mtimes) */
export const FIXED_DATE = new Date("2024-01-15T10:30:00Z")

/** 10x10 PNG (same as demo/examples/picture.ts) */
export const PNG_PICTURE: RTFPictureData = {
  format: "png",
  width: 10,
  height: 10,
  data: readBase64(
    "iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAIAAAACUFjqAAAAY0lEQVQY032PMRKEMAwDV5CWgrs/8P/30SxFcsRHgceFJVkaO/JWDYjIcy3E72cBxJCnhqxr63hsRAAzwva9FYuY3zA5UCDhlu3ythW3M5xuP8/hTk28T0uWCUrNX6x9HP4zF5CFNasivtrxAAAAAElFTkSuQmCC"
  ),
}

/** 1x1 JPEG */
export const JPEG_PICTURE: RTFPictureData = {
  format: "jpeg",
  width: 1,
  height: 1,
  data: readBase64(
    "/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA="
  ),
}

/** Freeze Date (only Date: timers stay real) at FIXED_DATE for every test of the calling file */
export function useFixedTime(date: Date = FIXED_DATE) {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] })
    vi.setSystemTime(date)
  })
  afterEach(() => {
    vi.useRealTimers()
  })
}

/** Create a document builder and let `f` populate it */
export function doc(f: (builder: RichTextDocumentBuilder) => void = () => {}): RichTextDocumentBuilder {
  const builder = new RichTextDocumentBuilder()

  f(builder)
  return builder
}

/** Create a document builder with a single section populated by `f` */
export function section(f: (section: SectionBuilder) => void): RichTextDocumentBuilder {
  return doc((builder) => builder.withSection(f))
}
