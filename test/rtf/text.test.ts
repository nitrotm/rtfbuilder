import { describe, expect, it } from "vitest"

import { RTFSpecialContent } from "../../lib/builder/base"
import { section, useFixedTime } from "../helpers/fixtures"
import { findGroups, plainText } from "../helpers/rtf"
import { bodyOf, bodyWords, literalText, rtfOf } from "./utils"

useFixedTime()

const textOf = (...items: (string | RTFSpecialContent | Record<string, unknown>)[]) => rtfOf(section((s) => s.body.withText(...items).closeParagraph()))

/** The body nodes after the paragraph preamble, flattened (groups are kept as nodes) */
const bodyNodes = (rtf: string) => bodyOf(rtf).children

describe("text escaping", () => {
  it("leaves plain ASCII untouched", () => {
    const rtf = textOf("Hello, world! 1 + 1 = 2 (ok) [x] <y> 'z' \"q\" ~ _ - @ # % & * |")

    expect(plainText(rtf)).toBe("Hello, world! 1 + 1 = 2 (ok) [x] <y> 'z' \"q\" ~ _ - @ # % & * |")
  })

  it("escapes backslashes and braces", () => {
    const rtf = textOf("a\\b{c}d")

    expect(rtf).toContain("a\\\\b\\{c\\}d")
    expect(plainText(rtf)).toBe("a\\b{c}d")
  })

  it("escapes non-ASCII characters as \\uN with a ? fallback", () => {
    const rtf = textOf("é € ÿ \u007f")

    expect(bodyWords(rtf)).toEqual(expect.arrayContaining(["\\u233", "\\u8364", "\\u255", "\\u127"]))
    expect(plainText(rtf)).toBe("é € ÿ \u007f")
    expect(rtf).toMatch(/^[\x00-\x7f]*$/)
  })

  it("keeps escaped text out of the group structure", () => {
    const rtf = textOf("{{{", "}}}")

    expect(findGroups(rtf, "par")).toHaveLength(0)
    expect(plainText(rtf)).toBe("{{{}}}")
  })

  it("does not interpret text that looks like control words", () => {
    const rtf = textOf("\\par \\b bold \\'e9")

    expect(plainText(rtf)).toBe("\\par \\b bold \\'e9")
    expect(bodyWords(rtf).filter((word) => word === "\\b")).toHaveLength(0)
  })

  it("concatenates runs with their spaces preserved", () => {
    const rtf = textOf("Hello ", { bold: true }, "bold", {}, " plain")

    expect(plainText(rtf)).toBe("Hello bold plain")
  })
})

describe("special content", () => {
  it.each([
    ["tab", "\\tab", "a\tb"],
    ["lineBreak", "\\line", "a\nb"],
    ["pageBreak", "\\page", "a\nb"],
  ] as const)("writes %s as %s", (special, word, text) => {
    const rtf = textOf("a", { special }, "b")

    expect(bodyWords(rtf)).toContain(word)
    expect(plainText(rtf)).toBe(text)
  })

  it.each([
    ["nonBreakingSpace", "~"],
    ["nonBreakingHyphen", "_"],
    ["optionalHyphen", "-"],
  ] as const)("writes %s as the \\%s control symbol", (special, symbol) => {
    const nodes = bodyNodes(textOf("a", { special }, "b"))

    expect(nodes).toContainEqual({ kind: "symbol", symbol })
  })

  it("writes page number and page count fields", () => {
    const rtf = textOf("Page ", { special: "pageNumber" }, " of ", { special: "totalPages" })
    const fields = findGroups(rtf, "field")

    expect(fields.map((field) => literalText(findGroups(field, "fldinst")[0]).trim())).toEqual(["PAGE", "NUMPAGES"])
    expect(fields.map((field) => literalText(findGroups(field, "fldrslt")[0]))).toEqual(["1", "1"])
    expect(plainText(rtf)).toBe("Page 1 of 1")
  })

  it("writes date and time fields with a format switch", () => {
    const rtf = textOf({ special: "date" }, " ", { special: "time" })
    const instructions = findGroups(rtf, "fldinst").map((group) => literalText(group).trim())

    expect(instructions).toEqual(['DATE \\@"dd.MM.yyyy"', 'TIME \\@"HH:mm:ss"'])
  })

  it("uses the current date as the cached date field result", () => {
    const rtf = textOf({ special: "date" })

    expect(literalText(findGroups(rtf, "fldrslt")[0])).toBe("Mon Jan 15 2024")
  })
})

describe("known bugs", () => {
  it.fails("bug: unicode code points above 32767 are not written as negative \\uN (signed 16-bit)", () => {
    const words = bodyWords(textOf("\u8000 \uffff"))

    expect(words).toEqual(expect.arrayContaining(["\\u-32768", "\\u-1"]))
  })

  it.fails("bug: characters outside the BMP are written as unsigned surrogate halves", () => {
    const words = bodyWords(textOf("😀"))

    expect(words.filter((word) => word.startsWith("\\u"))).toEqual(["\\u-10179", "\\u-8704"])
  })

  it.fails("bug: a visible space is added after text ending with an escaped backslash and a word", () => {
    const rtf = rtfOf(section((s) => s.body.withText("C:\\dir").withText({ bold: true }, "next").closeParagraph()))

    expect(plainText(rtf)).toBe("C:\\dirnext")
  })

  it.fails("bug: a space is added after \\~, \\_ and \\- control symbols (control symbols take no delimiter)", () => {
    const nodes = bodyNodes(textOf("a", { special: "nonBreakingSpace" }, "b", { special: "nonBreakingHyphen" }, "c", { special: "optionalHyphen" }, "d"))
    const texts = nodes.filter((node) => node.kind === "text").map((node) => (node as { text: string }).text)

    expect(texts.slice(-3)).toEqual(["b", "c", "d"])
  })

  it.fails("bug: the cached time field result is the date instead of the time", () => {
    const rtf = textOf({ special: "time" })

    expect(literalText(findGroups(rtf, "fldrslt")[0])).toBe("10:30:00")
  })

  it.fails("bug: the cached date field result does not follow the field format", () => {
    const rtf = textOf({ special: "date" })

    expect(literalText(findGroups(rtf, "fldrslt")[0])).toBe("15.01.2024")
  })

  it.fails("bug: newlines in text are written raw and dropped by readers instead of becoming \\line", () => {
    const rtf = textOf("first\nsecond")

    expect(plainText(rtf)).toBe("first\nsecond")
  })
})
