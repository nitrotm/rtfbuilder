import { describe, expect, it } from "vitest"

import { RTFSize } from "../../lib"
import { cm, formatNumber, inch, languageTagToLcid, mm, pt, px, toEighthPoint, toHalfPoint, toMm, toPoint, toTwip } from "../../lib/utils"

const BAD_UNIT = { unit: "em", value: 1 } as unknown as RTFSize

describe("size factories", () => {
  it("wrap a value with its unit", () => {
    expect(mm(1.5)).toEqual({ unit: "mm", value: 1.5 })
    expect(cm(2)).toEqual({ unit: "cm", value: 2 })
    expect(pt(12)).toEqual({ unit: "pt", value: 12 })
    expect(inch(0.5)).toEqual({ unit: "in", value: 0.5 })
    expect(px(10)).toEqual({ unit: "px", value: 10 })
  })
})

describe("toTwip", () => {
  it("converts each unit", () => {
    expect(toTwip(mm(210))).toBe(11906)
    expect(toTwip(mm(297))).toBe(16838)
    expect(toTwip(mm(20))).toBe(1134)
    expect(toTwip(cm(1))).toBe(567)
    expect(toTwip(pt(12))).toBe(240)
    expect(toTwip(inch(0.5))).toBe(720)
    expect(toTwip(inch(1))).toBe(1440)
  })

  it("treats plain numbers as twips and rounds them", () => {
    expect(toTwip(1440)).toBe(1440)
    expect(toTwip(12.4)).toBe(12)
    expect(toTwip(12.5)).toBe(13)
    expect(toTwip(-20)).toBe(-20)
  })

  it("rounds converted values", () => {
    expect(toTwip(pt(0.33))).toBe(7)
    expect(toTwip(mm(0.01))).toBe(1)
  })

  it("returns the (rounded) default for undefined", () => {
    expect(toTwip(undefined)).toBe(0)
    expect(toTwip(undefined, 720)).toBe(720)
    expect(toTwip(undefined, 7.6)).toBe(8)
  })

  it("rejects unknown units", () => {
    expect(() => toTwip(BAD_UNIT)).toThrow("Invalid dimension unit: em")
  })
})

describe("toMm", () => {
  it("converts each unit", () => {
    expect(toMm(mm(5))).toBe(5)
    expect(toMm(cm(2))).toBe(20)
    expect(toMm(pt(72))).toBeCloseTo(25.4, 6)
    expect(toMm(inch(1))).toBeCloseTo(25.4, 10)
  })

  it("treats plain numbers as twips without rounding", () => {
    expect(toMm(1440)).toBeCloseTo(25.4, 6)
    expect(toMm(567)).toBeCloseTo(10.0012, 3)
  })

  it("returns the default unchanged for undefined", () => {
    expect(toMm(undefined)).toBe(0)
    expect(toMm(undefined, 1.5)).toBe(1.5)
  })

  it("rejects unknown units", () => {
    expect(() => toMm(BAD_UNIT)).toThrow("Invalid dimension unit: em")
  })
})

describe("toPoint", () => {
  it("converts each unit and rounds", () => {
    expect(toPoint(mm(10))).toBe(28)
    expect(toPoint(cm(1))).toBe(28)
    expect(toPoint(pt(10.6))).toBe(11)
    expect(toPoint(inch(1))).toBe(72)
  })

  it("treats plain numbers as twips", () => {
    expect(toPoint(240)).toBe(12)
    expect(toPoint(250)).toBe(13)
  })

  it("returns the default unchanged for undefined", () => {
    expect(toPoint(undefined)).toBe(0)
    expect(toPoint(undefined, 1.5)).toBe(1.5)
  })

  it("rejects unknown units", () => {
    expect(() => toPoint(BAD_UNIT)).toThrow("Invalid font size unit: em")
  })
})

describe("toHalfPoint", () => {
  it("converts each unit and rounds", () => {
    expect(toHalfPoint(mm(1))).toBe(6)
    expect(toHalfPoint(cm(1))).toBe(57)
    expect(toHalfPoint(pt(12))).toBe(24)
    expect(toHalfPoint(pt(10.5))).toBe(21)
    expect(toHalfPoint(inch(1))).toBe(144)
  })

  it("treats plain numbers as twips", () => {
    expect(toHalfPoint(240)).toBe(24)
    expect(toHalfPoint(15)).toBe(2)
  })

  it("returns the default unchanged for undefined", () => {
    expect(toHalfPoint(undefined)).toBe(0)
    expect(toHalfPoint(undefined, 24)).toBe(24)
  })

  it("rejects unknown units", () => {
    expect(() => toHalfPoint(BAD_UNIT)).toThrow("Invalid font size unit: em")
  })
})

describe("toEighthPoint", () => {
  it("converts points and inches", () => {
    expect(toEighthPoint(pt(1))).toBe(8)
    expect(toEighthPoint(pt(0.5))).toBe(4)
    expect(toEighthPoint(inch(1))).toBe(576)
  })

  it("treats plain numbers as twips", () => {
    expect(toEighthPoint(20)).toBe(8)
    expect(toEighthPoint(1440)).toBe(576)
  })

  it("returns the default unchanged for undefined", () => {
    expect(toEighthPoint(undefined)).toBe(0)
    expect(toEighthPoint(undefined, 4)).toBe(4)
  })

  it("rejects unknown units", () => {
    expect(() => toEighthPoint(BAD_UNIT)).toThrow("Invalid font size unit: em")
  })
})

describe("languageTagToLcid", () => {
  it.each([
    ["fr-CH", 4108],
    ["FR-ch", 4108],
    ["fr", 1036],
    ["ja-JP", 1041],
    ["tlh", undefined],
  ] as const)("maps %s to %s", (tag, lcid) => {
    expect(languageTagToLcid(tag)).toBe(lcid)
  })
})

describe("formatNumber", () => {
  it.each([
    [1, "decimal", "1"],
    [42, "decimal", "42"],
    [4, "lowerRoman", "iv"],
    [1994, "upperRoman", "MCMXCIV"],
    [0, "lowerRoman", "0"],
    [1, "lowerLetter", "a"],
    [26, "upperLetter", "Z"],
    [27, "lowerLetter", "aa"],
    [28, "lowerLetter", "bb"],
    [53, "upperLetter", "AAA"],
  ] as const)("formats %i as %s: %s", (value, format, text) => {
    expect(formatNumber(value, format)).toBe(text)
  })
})

describe("regressions", () => {
  it("toEighthPoint converts mm and cm", () => {
    // 1 mm = 2.83465 pt = 22.677 eighths of a point
    expect(toEighthPoint(mm(1))).toBe(23)
    expect(toEighthPoint(cm(1))).toBe(227)
  })

  it("px() sizes convert at 96 px per inch", () => {
    // CSS pixels: 96 px = 1 inch
    expect(toTwip(px(96))).toBe(1440)
    expect(toMm(px(96))).toBeCloseTo(25.4, 6)
    expect(toPoint(px(96))).toBe(72)
    expect(toHalfPoint(px(96))).toBe(144)
    expect(toEighthPoint(px(96))).toBe(576)
  })
})
