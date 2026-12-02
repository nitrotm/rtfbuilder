import { describe, expect, it } from "vitest"

import { RTFFieldContent, RTFSpecialContent } from "../../lib/builder/base"
import { doc, section, useFixedTime } from "../helpers/fixtures"
import { findGroups, plainText } from "../helpers/rtf"
import { bodyOf, bodyWords, literalText, rtfOf } from "./utils"

useFixedTime()

const textOf = (...items: (string | RTFSpecialContent | RTFFieldContent | Record<string, unknown>)[]) =>
  rtfOf(section((s) => s.body.withText(...items).closeParagraph()))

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

    expect(instructions).toEqual(['DATE \\@ "dd.MM.yyyy"', 'TIME \\@ "HH:mm:ss"'])
  })

  it("writes general fields with their instruction and cached result", () => {
    const rtf = rtfOf(
      doc((b) => {
        b.withVariable("client", "ACME")
        b.info({ title: "Report" })
        b.withSection((s) => {
          s.body.withHeading("Intro {1}", 1, "intro")
          s.body.withText(
            { special: "seq", name: "Figure" },
            { special: "seq", name: "Figure", format: "lowerRoman" },
            { special: "seq", name: "Table" },
            { special: "ref", bookmark: "intro" },
            { special: "pageRef", bookmark: "intro" },
            { special: "docVariable", name: "client" },
            { special: "docProperty", name: "Title" },
            { special: "sectionPages" },
            { field: "AUTHOR \\* Upper", result: "ME" }
          )
        })
      })
    )
    const fields = findGroups(bodyOf(rtf), "field").map((field) => [
      literalText(findGroups(field, "fldinst")[0]).trim(),
      literalText(findGroups(field, "fldrslt")[0]),
    ])

    expect(fields).toEqual([
      ["SEQ Figure \\* ARABIC", "1"],
      ["SEQ Figure \\* roman", "ii"],
      ["SEQ Table \\* ARABIC", "1"],
      ["REF intro \\h", "Intro {1}"],
      ["PAGEREF intro \\h", "?"],
      ["DOCVARIABLE client", "ACME"],
      ['DOCPROPERTY "Title"', "Report"],
      ["SECTIONPAGES", "1"],
      ["AUTHOR \\* Upper", "ME"],
    ])
  })

  it("writes a reference to an unknown bookmark as its result only", () => {
    const rtf = textOf("see ", { special: "pageRef", bookmark: "nope", result: "12" }, " and ", { special: "ref", bookmark: "nope" })

    expect(findGroups(rtf, "field")).toHaveLength(0)
    expect(plainText(rtf)).toBe("see 12 and ")
  })

  it("uses the current date as the cached date field result", () => {
    const rtf = textOf({ special: "date" })

    expect(literalText(findGroups(rtf, "fldrslt")[0])).toBe("15.01.2024")
  })
})

describe("regressions", () => {
  it("writes unicode code points above 32767 as negative \\uN (signed 16-bit)", () => {
    const words = bodyWords(textOf("\u8000 \uffff"))

    expect(words).toEqual(expect.arrayContaining(["\\u-32768", "\\u-1"]))
  })

  it("writes characters outside the BMP as two signed surrogate escapes", () => {
    const words = bodyWords(textOf("😀"))

    expect(words.filter((word) => word.startsWith("\\u"))).toEqual(["\\u-10179", "\\u-8704"])
  })

  it("adds no space after text ending with an escaped backslash and a word", () => {
    const rtf = rtfOf(section((s) => s.body.withText("C:\\dir").withText({ bold: true }, "next").closeParagraph()))

    expect(plainText(rtf)).toBe("C:\\dirnext")
  })

  it("writes no space after \\~, \\_ and \\- control symbols (control symbols take no delimiter)", () => {
    const nodes = bodyNodes(textOf("a", { special: "nonBreakingSpace" }, "b", { special: "nonBreakingHyphen" }, "c", { special: "optionalHyphen" }, "d"))
    const texts = nodes.filter((node) => node.kind === "text").map((node) => (node as { text: string }).text)

    expect(texts.slice(-3)).toEqual(["b", "c", "d"])
  })

  it("writes the time as the cached time field result", () => {
    const rtf = textOf({ special: "time" })

    expect(literalText(findGroups(rtf, "fldrslt")[0])).toBe("10:30:00")
  })

  it("formats the cached date field result like the field format", () => {
    const rtf = textOf({ special: "date" })

    expect(literalText(findGroups(rtf, "fldrslt")[0])).toBe("15.01.2024")
  })

  it("writes date and time fields with a custom date-time picture and the matching cached result", () => {
    const rtf = textOf({ special: "date", format: "dddd d MMMM yyyy" }, " ", { special: "time", format: "hh:mm:ss am/pm" }, " ", {
      special: "date",
      format: "ddd d MMM yy 'week' M",
    })
    const fields = findGroups(rtf, "field")

    expect(fields.map((field) => [literalText(findGroups(field, "fldinst")[0]).trim(), literalText(findGroups(field, "fldrslt")[0])])).toEqual([
      ['DATE \\@ "dddd d MMMM yyyy"', "Monday 15 January 2024"],
      ['TIME \\@ "hh:mm:ss am/pm"', "10:30:00 am"],
      [`DATE \\@ "ddd d MMM yy 'week' M"`, "Mon 15 Jan 24 week 1"],
    ])
  })

  it("escapes quotes and backslashes of a date-time picture as a field code argument", () => {
    const rtf = textOf({ special: "date", format: 'd "x" \\' })

    expect(literalText(findGroups(rtf, "fldinst")[0]).trim()).toBe('DATE \\@ "d \\"x\\" \\\\"')
  })

  it("writes newlines in text as \\line", () => {
    const rtf = textOf("first\nsecond")

    expect(plainText(rtf)).toBe("first\nsecond")
  })
})
