import { describe, expect, it } from "vitest"

import { inch, mm, pt } from "../../lib"
import { doc, FIXED_DATE, section, useFixedTime } from "../helpers/fixtures"
import { controlWords, findGroups, plainText, RTFGroup } from "../helpers/rtf"
import { bodyOf, bodyWords, countWord, literalText, onlyGroup, preambleOf, rtfOf } from "./utils"

useFixedTime()

const simple = () => section((s) => s.body.withText("hello").closeParagraph())

describe("document header", () => {
  it("opens with the RTF version, charset, default font and language", () => {
    const rtf = rtfOf(simple())

    expect(rtf.startsWith("{\\rtf1\\ansi\\deff0\\deflang1033")).toBe(true)
    expect(rtf.endsWith("}")).toBe(true)
  })

  it.each([
    ["ansi", "\\ansi"],
    ["mac", "\\mac"],
    ["pc", "\\pc"],
    ["pca", "\\pca"],
  ] as const)("writes the %s charset", (charset, word) => {
    const words = controlWords(rtfOf(doc((b) => b.charset(charset).withSection((s) => s.body.withText("x")))))

    expect(words.slice(0, 2)).toEqual(["\\rtf1", word])
  })

  it("renders an empty document as a well-formed group", () => {
    const rtf = rtfOf(doc())

    expect(controlWords(rtf)).toContain("\\rtf1")
    expect(plainText(rtf)).toBe("")
  })

  it("is deterministic across renders of the same document", () => {
    const builder = simple()

    expect(rtfOf(builder)).toBe(rtfOf(builder))
  })
})

describe("font table", () => {
  it("always contains the default font as f0", () => {
    const fonttbl = onlyGroup(rtfOf(simple()), "fonttbl")
    const f0 = fonttbl.children.find((node) => node.kind === "group")!

    expect(controlWords(f0 as RTFGroup)).toEqual(["\\f0", "\\roman", "\\fcharset0", "\\fprq2"])
    expect(literalText(f0 as RTFGroup)).toBe("Times New Roman;")
  })

  it("writes custom fonts with family, charset, pitch and alternate name", () => {
    const rtf = rtfOf(
      doc((b) => {
        b.withFont("mono", { name: "Courier New", family: "modern", charset: 0, pitch: "fixed", falt: "Courier" })
        b.withSection((s) => s.body.withParagraph((p) => p.withChunk((c) => c.font("mono").text("code"))))
      })
    )
    const fonttbl = onlyGroup(rtf, "fonttbl")

    expect(controlWords(fonttbl)).toEqual(expect.arrayContaining(["\\f1", "\\modern", "\\fcharset0", "\\fprq1", "\\falt"]))
    expect(literalText(onlyGroup(fonttbl, "falt"))).toBe("Courier")
    expect(literalText(fonttbl)).toContain("Courier New;")
    expect(bodyWords(rtf)).toContain("\\f1")
  })

  it.each([
    ["default", "\\fprq0"],
    ["fixed", "\\fprq1"],
    ["variable", "\\fprq2"],
  ] as const)("maps %s pitch to %s", (pitch, word) => {
    const rtf = rtfOf(
      doc((b) => {
        b.withFont("custom", { name: "Custom", family: "swiss", pitch })
        b.withSection((s) => s.body.withText("x"))
      })
    )

    expect(controlWords(onlyGroup(rtf, "fonttbl"))).toEqual(expect.arrayContaining(["\\f1", "\\swiss", word]))
  })
})

describe("color table", () => {
  it("starts with the auto color and always contains the shading and footnote colors", () => {
    const colortbl = onlyGroup(rtfOf(simple()), "colortbl")

    expect(literalText(colortbl)).toBe(";;;;")
    expect(controlWords(colortbl)).toEqual([
      "\\colortbl",
      "\\red128",
      "\\green128",
      "\\blue128",
      "\\red80",
      "\\green80",
      "\\blue80",
      "\\red240",
      "\\green240",
      "\\blue240",
    ])
  })

  it("appends custom colors and references them by index", () => {
    const rtf = rtfOf(
      doc((b) => {
        b.withColor("red", { red: 255, green: 0, blue: 0 })
        b.withSection((s) => s.body.withParagraph((p) => p.withChunk((c) => c.color("red").text("red"))))
      })
    )

    expect(controlWords(onlyGroup(rtf, "colortbl")).slice(-3)).toEqual(["\\red255", "\\green0", "\\blue0"])
    expect(bodyWords(rtf)).toContain("\\cf4")
  })

  it("reuses the entry of an identical color registered under another alias", () => {
    const rtf = rtfOf(
      doc((b) => {
        b.withColor("grey", { red: 128, green: 128, blue: 128 })
        b.withSection((s) => s.body.withParagraph((p) => p.withChunk((c) => c.color("grey").text("grey"))))
      })
    )

    expect(countWord(controlWords(onlyGroup(rtf, "colortbl")), "red")).toBe(3)
    expect(bodyWords(rtf)).toContain("\\cf1")
  })
})

describe("stylesheet", () => {
  it("always contains the default paragraph style as s0", () => {
    const stylesheet = onlyGroup(rtfOf(simple()), "stylesheet")

    expect(controlWords(stylesheet)).toEqual(["\\stylesheet", "\\s0", "\\f0", "\\fs24", "\\sbasedon0", "\\snext0"])
    expect(literalText(stylesheet)).toBe("RTF;")
  })

  it("names the default style after the defaultStyleName option", async () => {
    const { RTFDocument } = await import("../../lib/rtf")
    const rtf = simple()
      .buildInto(new RTFDocument({ defaultStyleName: "Normal" }))
      .render()

    expect(literalText(onlyGroup(rtf, "stylesheet"))).toBe("Normal;")
  })

  it("writes paragraph, character and section styles with their formatting, base and next styles", () => {
    const rtf = rtfOf(
      doc((b) => {
        b.withStyle("note", {
          type: "paragraph",
          name: "Note",
          baseStyleAlias: "default",
          nextStyleAlias: "default",
          characterFormatting: { italic: true },
          paragraphFormatting: { align: "center" },
        })
        b.withStyle("emph", { type: "character", name: "Emphasis", characterFormatting: { bold: true } })
        b.withStyle("wide", { type: "section", name: "Wide", sectionFormatting: { columnCount: 2 } })
        b.withSection((s) => s.body.withText("x"))
      })
    )
    const styles = onlyGroup(rtf, "stylesheet").children.filter((node) => node.kind === "group")

    expect(styles).toHaveLength(4)
    expect(controlWords(styles[1] as RTFGroup)).toEqual(["\\s1", "\\i", "\\qc", "\\sbasedon0", "\\snext0"])
    expect(literalText(styles[1] as RTFGroup)).toBe("Note;")
    expect(controlWords(styles[2] as RTFGroup)).toEqual(["\\cs2", "\\b", "\\sbasedon0", "\\snext2"])
    expect(literalText(styles[2] as RTFGroup)).toBe("Emphasis;")
    expect(controlWords(styles[3] as RTFGroup)).toEqual(expect.arrayContaining(["\\ds3", "\\cols2", "\\snext3"]))
    expect(literalText(styles[3] as RTFGroup)).toBe("Wide;")
  })

  it("references paragraph styles with \\s and inlines their (inherited) formatting", () => {
    const rtf = rtfOf(
      doc((b) => {
        b.withStyle("base", { type: "paragraph", name: "Base", characterFormatting: { bold: true }, paragraphFormatting: { align: "right" } })
        b.withStyle("derived", { type: "paragraph", name: "Derived", baseStyleAlias: "base", characterFormatting: { italic: true } })
        b.withSection((s) => s.body.withParagraph((p) => p.style("derived").withText("styled")))
      })
    )
    const words = bodyWords(rtf)

    expect(words).toEqual(expect.arrayContaining(["\\pard", "\\plain", "\\s2", "\\b", "\\i", "\\qr"]))
    expect(plainText(rtf)).toBe("styled")
  })
})

describe("list tables", () => {
  it("are omitted when the document has no list", () => {
    const rtf = rtfOf(simple())

    expect(findGroups(rtf, "listtable")).toHaveLength(0)
    expect(findGroups(rtf, "listoverridetable")).toHaveLength(0)
  })

  it("define every list with its levels and a matching override", () => {
    const rtf = rtfOf(
      section((s) => {
        s.body.withList((l) => l.withItem((i) => i.withText("bullet")))
        s.body.withList((l) => {
          l.custom("decimal", "decimal", "none")
          l.withItem((i) => i.withText("number"))
        })
      })
    )
    const lists = findGroups(onlyGroup(rtf, "listtable"), "list")
    const overrides = findGroups(onlyGroup(rtf, "listoverridetable"), "listoverride")

    expect(lists).toHaveLength(2)
    expect(findGroups(lists[0], "listlevel")).toHaveLength(9)
    expect(findGroups(lists[1], "listlevel")).toHaveLength(3)
    expect(controlWords(lists[0])).toContain("\\listid1")
    expect(controlWords(lists[1])).toContain("\\listid2")
    expect(overrides.map((o) => controlWords(o))).toEqual([
      ["\\listoverride", "\\listid1", "\\listoverridecount0", "\\ls1"],
      ["\\listoverride", "\\listid2", "\\listoverridecount0", "\\ls2"],
    ])
  })

  it("maps level formats, start numbers, justification, restart and indentation", () => {
    const rtf = rtfOf(
      section((s) =>
        s.body.withList((l) => {
          l.levels(
            { format: "decimal", startAt: 3, justification: "right" },
            { format: "bullet", restartAfterLevel: 0, leftIndent: inch(1), firstLineIndent: pt(-9) },
            { format: "none", justification: "center" }
          )
          l.restartEachSection()
          l.withItem((i) => i.withText("x"))
        })
      )
    )
    const list = onlyGroup(rtf, "list")
    const levels = findGroups(list, "listlevel").map((level) => controlWords(level))

    expect(controlWords(list)).toContain("\\listrestarthdn1")
    expect(levels[0]).toEqual(expect.arrayContaining(["\\levelnfc0", "\\leveljc2", "\\levelstartat3", "\\fi-360", "\\li720"]))
    expect(levels[1]).toEqual(expect.arrayContaining(["\\levelnfc23", "\\leveljc0", "\\levelstartat1", "\\fi-180", "\\li1440"]))
    expect(levels[2]).toEqual(expect.arrayContaining(["\\levelnfc255", "\\leveljc1"]))
  })

  it("uses the level number placeholder in decimal level text", () => {
    const rtf = rtfOf(
      section((s) =>
        s.body.withList((l) => {
          l.custom("decimal", "decimal")
          l.withItem((i) => i.withText("x"))
        })
      )
    )
    const levelTexts = findGroups(rtf, "leveltext").map((group) =>
      group.children.filter((node) => node.kind === "symbol").map((node) => (node as { hex?: number }).hex)
    )

    expect(levelTexts).toEqual([
      [2, 0],
      [2, 1],
    ])
  })
})

describe("info group", () => {
  it("writes escaped document properties", () => {
    const rtf = rtfOf(
      doc((b) => {
        b.info({ title: "Titlé", subject: "Subject", author: "Ann", manager: "Boss", company: "ACME", category: "Cat", keywords: "a, b", comment: "Note" })
        b.withSection((s) => s.body.withText("x"))
      })
    )
    const info = onlyGroup(rtf, "info")
    const field = (name: string) => plainText({ kind: "group", children: onlyGroup(info, name).children })

    expect(field("title")).toBe("Titlé")
    expect(controlWords(onlyGroup(info, "title"))).toEqual(["\\title", "\\u233"])
    expect(field("subject")).toBe("Subject")
    expect(field("author")).toBe("Ann")
    expect(field("manager")).toBe("Boss")
    expect(field("company")).toBe("ACME")
    expect(field("category")).toBe("Cat")
    expect(field("keywords")).toBe("a, b")
    expect(field("comment")).toBe("Note")
  })

  it("writes creation time, versions and generator only when given as render options", () => {
    const builder = simple()
    const bare = rtfOf(builder)
    const full = rtfOf(builder, { generator: "rtfbuilder-test 1.0", creationTime: FIXED_DATE, version: 3, internalVersion: 7 })

    expect(findGroups(bare, "creatim")).toHaveLength(0)
    expect(findGroups(bare, "generator")).toHaveLength(0)
    expect(controlWords(onlyGroup(full, "creatim"))).toEqual(["\\creatim", "\\yr2024", "\\mo1", "\\dy15", "\\hr10", "\\min30", "\\sec0"])
    expect(controlWords(onlyGroup(full, "version"))).toEqual(["\\version3"])
    expect(controlWords(onlyGroup(full, "vern"))).toEqual(["\\vern7"])
    expect(literalText(onlyGroup(full, "generator"))).toBe("rtfbuilder-test 1.0;")
  })

  it("computes statistics from the content, including tables, notes and page breaks", () => {
    const rtf = rtfOf(
      section((s) => {
        s.body.withText("one two  three").withFootnote("", "four").closeParagraph()
        s.body.withText({ special: "pageBreak" }, "five").closeParagraph()
        s.body.withSimpleTable([], [["six seven"]])
      })
    )
    const info = onlyGroup(rtf, "info")
    const stat = (name: string) => controlWords(onlyGroup(info, name))[0]

    expect(stat("nofpages")).toBe("\\nofpages2")
    expect(stat("nofwords")).toBe("\\nofwords7")
    expect(stat("nofchars")).toBe(`\\nofchars${"onetwothreefourfivesixseven".length}`)
    expect(stat("nofcharsws")).toBe(`\\nofcharsws${"one two  threefourfivesix seven".length}`)
  })
})

describe("languages and right-to-left text", () => {
  it("writes the default languages of the document in the header and in the default style", () => {
    const rtf = rtfOf(doc((b) => b.language("fr-CH", { eastAsia: "ja-JP", complex: "ar" }).withSection((s) => s.body.withText("x"))))
    const header = controlWords(preambleOf(rtf)).slice(0, 6)

    expect(header).toEqual(["\\rtf1", "\\ansi", "\\deff0", "\\deflang4108", "\\deflangfe1041", "\\adeflang1025"])
    expect(controlWords(findGroups(onlyGroup(rtf, "stylesheet"), "s")[0])).toEqual(expect.arrayContaining(["\\lang4108", "\\langfe1041", "\\alang1025"]))
  })

  it("leaves out languages it cannot map to a Windows LCID", () => {
    const header = controlWords(preambleOf(rtfOf(doc((b) => b.language("tlh").withSection((s) => s.body.withText("x"))))))

    expect(header.filter((word) => word.includes("lang"))).toEqual([])
  })

  it("writes right-to-left paragraphs and runs with their complex script font and properties, and East Asian runs", () => {
    const rtf = rtfOf(
      doc((b) => {
        b.withFont("arabic", { name: "Arial", family: "swiss" })
        b.withFont("jp", { name: "MS Mincho", family: "roman" })
        b.withSection((s) => {
          s.body.withParagraph((p) =>
            p.rtl().withText({ rtl: true, complexFontAlias: "arabic", complexLanguage: "ar-SA", bold: true, fontSize: pt(14) }, "rtl")
          )
          s.body.withParagraph((p) => p.rtl().right().withText("end"))
          s.body.withText({ eastAsianFontAlias: "jp", eastAsianLanguage: 1041, language: "de-DE" }, "ea")
        })
      })
    )
    const words = bodyWords(rtf)

    // the start of a right-to-left paragraph is on the right (\qr), its end on the left (\ql)
    expect(words.filter((word) => /^\\(rtlpar|ql|qr)$/.test(word))).toEqual(["\\rtlpar", "\\qr", "\\rtlpar", "\\ql"])
    expect(rtf).toContain("\\rtlch\\af1\\alang1025\\ab\\afs28")
    expect(words).not.toContain("\\ltrch")
    expect(rtf).toContain("\\dbch\\af2\\langfe1041\\loch\\lang1031")
  })
})

describe("custom properties and variables", () => {
  it("writes custom properties with their type after the info group, then the document variables", () => {
    const rtf = rtfOf(
      doc((b) =>
        b
          .withProperty("Client {x}", "A\\B")
          .withProperty("Count", 42)
          .withProperty("Ratio", 0.5)
          .withProperty("Final", true)
          .withProperty("Due", new Date(Date.UTC(2024, 0, 15, 10, 30)))
          .withVariable("client", "ACME {Co}")
      )
    )
    const props = onlyGroup(rtf, "userprops")
    const names = findGroups(props, "propname").map(literalText)
    const values = findGroups(props, "staticval").map(literalText)
    const types = controlWords(props).filter((word) => word.startsWith("\\proptype"))
    const variables = findGroups(rtf, "docvar").map((group) => group.children.filter((node): node is RTFGroup => node.kind === "group").map(literalText))

    expect(names).toEqual(["Client {x}", "Count", "Ratio", "Final", "Due"])
    expect(types).toEqual(["\\proptype30", "\\proptype3", "\\proptype5", "\\proptype11", "\\proptype64"])
    expect(values).toEqual(["A\\B", "42", "0.5", "1", "2024. 01. 15."])
    expect(variables).toEqual([["client", "ACME {Co}"]])
    expect(rtf.indexOf("{\\info")).toBeLessThan(rtf.indexOf("{\\*\\userprops"))
    expect(rtf.indexOf("{\\*\\userprops")).toBeLessThan(rtf.indexOf("{\\*\\docvar"))
  })

  it("writes no custom properties or variables when there are none", () => {
    const rtf = rtfOf(doc())

    expect(findGroups(rtf, "userprops")).toHaveLength(0)
    expect(findGroups(rtf, "docvar")).toHaveLength(0)
  })
})

describe("document settings", () => {
  it("writes the builder default page setup (A4, 20mm margins)", () => {
    const words = controlWords(preambleOf(rtfOf(simple())))

    expect(words).toEqual(expect.arrayContaining(["\\paperw11906", "\\paperh16838", "\\margl1134", "\\margr1134", "\\margt1134", "\\margb1134"]))
    expect(words).not.toContain("\\landscape")
    expect(words).not.toContain("\\facingp")
  })

  it("writes custom page setup", () => {
    const words = controlWords(
      preambleOf(
        rtfOf(
          doc((b) => {
            b.pageSetup({
              paperWidth: inch(8.5),
              paperHeight: inch(11),
              margin: { left: inch(1) },
              gutter: mm(5),
              landscape: true,
              facingPages: true,
              marginMirror: true,
            })
            b.withSection((s) => s.body.withText("x"))
          })
        )
      )
    )

    expect(words).toEqual(expect.arrayContaining(["\\paperw12240", "\\paperh15840", "\\margl1440", "\\gutter283", "\\landscape", "\\facingp", "\\margmirror"]))
  })

  it("writes footnote defaults and separator", () => {
    const rtf = rtfOf(simple())
    const words = controlWords(preambleOf(rtf))

    expect(words).toEqual(expect.arrayContaining(["\\ftnbj", "\\ftnnar", "\\aftnnar", "\\ftnrstcont"]))
    expect(controlWords(onlyGroup(rtf, "ftnsep"))).toEqual(["\\ftnsep", "\\chftnsep"])
  })

  it.each([
    ["footnotePosition", "beneath", "\\ftntj"],
    ["footnotePosition", "section", "\\endnotes"],
    ["footnotePosition", "document", "\\enddoc"],
    ["footnoteNumbering", "lowercase", "\\ftnnalc"],
    ["footnoteNumbering", "uppercase", "\\ftnnauc"],
    ["footnoteNumbering", "lowerRoman", "\\ftnnrlc"],
    ["footnoteNumbering", "upperRoman", "\\ftnnruc"],
    ["footnoteNumbering", "chicago", "\\ftnnchi"],
    ["endnoteNumbering", "lowerRoman", "\\aftnnrlc"],
    ["endnoteNumbering", "chicago", "\\aftnnchi"],
    ["footnoteRestart", "page", "\\ftnrstpg"],
    ["footnoteRestart", "section", "\\ftnrestart"],
    ["footnoteStartNumber", 3, "\\ftnstart3"],
    ["endnoteStartNumber", 2, "\\aftnstart2"],
  ] as const)("maps %s=%s to %s", (key, value, word) => {
    const rtf = rtfOf(
      doc((b) => {
        b.pageSetup({ [key]: value })
        b.withSection((s) => s.body.withText("x"))
      })
    )

    expect(controlWords(preambleOf(rtf))).toContain(word)
  })

  it("writes typography settings", () => {
    const defaults = controlWords(preambleOf(rtfOf(simple())))
    const custom = controlWords(
      preambleOf(
        rtfOf(
          doc((b) => {
            b.typography({ tabWidth: inch(1), autoHyphenation: true, hyphenationHotZone: pt(18), consecutiveHyphens: 2, hyphenateCaps: true })
            b.withSection((s) => s.body.withText("x"))
          })
        )
      )
    )

    expect(defaults).toContain("\\deftab720")
    expect(defaults).not.toContain("\\hyphauto")
    expect(custom).toEqual(expect.arrayContaining(["\\deftab1440", "\\hyphhotz360", "\\hyphconsec2", "\\hyphcaps", "\\hyphauto"]))
  })

  it("writes view settings", () => {
    const defaults = controlWords(preambleOf(rtfOf(simple())))
    const custom = controlWords(
      preambleOf(
        rtfOf(
          doc((b) => {
            b.viewSettings({ viewKind: "normal", viewScale: 150, viewZoomKind: "bestFit" })
            b.withSection((s) => s.body.withText("x"))
          })
        )
      )
    )

    expect(defaults).toEqual(expect.arrayContaining(["\\viewkind1", "\\viewscale100"]))
    expect(custom).toEqual(expect.arrayContaining(["\\viewkind4", "\\viewscale150", "\\viewzk2"]))
  })
})

describe("sections", () => {
  it("writes columns of different widths, line numbering and page borders", () => {
    const words = bodyWords(
      rtfOf(
        doc((b) => {
          b.withColor("red", { red: 255, green: 0, blue: 0 })
          b.withSection((s) =>
            s
              .columns([pt(100), pt(200), pt(150)], pt(10))
              .lineNumbering({ countBy: 5, start: 3, distance: pt(12), restart: "page" })
              .pageBorder("all", { style: "double", width: pt(1), colorAlias: "red", spacing: pt(4) }, "text")
              .body.withText("x")
          )
        })
      )
    )
    const section = words.slice(words.indexOf("\\cols3"), words.indexOf("\\pard"))

    expect(section).toEqual([
      "\\cols3",
      "\\colno1",
      "\\colw2000",
      "\\colsr200",
      "\\colno2",
      "\\colw4000",
      "\\colsr200",
      "\\colno3",
      "\\colw3000",
      "\\linemod5",
      "\\linex240",
      "\\linestarts3",
      "\\lineppage",
      "\\pgbrdrt",
      "\\brdrdb",
      "\\brdrw20",
      "\\brdrcf4",
      "\\brsp80",
      "\\pgbrdrb",
      "\\brdrdb",
      "\\brdrw20",
      "\\brdrcf4",
      "\\brsp80",
      "\\pgbrdrl",
      "\\brdrdb",
      "\\brdrw20",
      "\\brdrcf4",
      "\\brsp80",
      "\\pgbrdrr",
      "\\brdrdb",
      "\\brdrw20",
      "\\brdrcf4",
      "\\brsp80",
      "\\pgbrdropt8",
    ])
  })

  it("writes the line numbering of a section style in its stylesheet entry", () => {
    const rtf = rtfOf(
      doc((b) => {
        b.withStyle("numbered", { type: "section", sectionFormatting: { lineNumbering: { countBy: 1, restart: "continuous" } } })
        b.withSection((s) => s.style("numbered").body.withText("x"))
      })
    )

    expect(controlWords(onlyGroup(rtf, "stylesheet"))).toEqual(expect.arrayContaining(["\\linemod1", "\\linecont"]))
    expect(bodyWords(rtf)).toEqual(expect.arrayContaining(["\\linemod1", "\\linecont"]))
  })

  it("starts each section with \\sectd and separates sections with \\sect", () => {
    const rtf = rtfOf(
      doc((b) => {
        b.withSection((s) => s.body.withText("one"))
        b.withSection((s) => s.body.withText("two"))
        b.withSection((s) => s.body.withText("three"))
      })
    )
    const words = bodyWords(rtf)

    expect(countWord(words, "sectd")).toBe(3)
    expect(countWord(words, "sect")).toBe(2)
    expect(plainText(rtf)).toBe("one\ntwo\nthree")
  })

  it("inherits page size, margins and gutter from the page setup", () => {
    const words = bodyWords(rtfOf(simple()))

    expect(words.slice(0, 8)).toEqual([
      "\\sectd",
      "\\pgwsxn11906",
      "\\pghsxn16838",
      "\\marglsxn1134",
      "\\margrsxn1134",
      "\\margtsxn1134",
      "\\margbsxn1134",
      "\\guttersxn0",
    ])
  })

  it("writes section overrides", () => {
    const words = bodyWords(
      rtfOf(
        section((s) => {
          s.pageWidth(inch(5))
            .pageHeight(inch(7))
            .margin({ left: inch(1), top: pt(36) })
            .gutter(pt(9))
            .titlePage()
          s.headerDistance(pt(20)).footerDistance(pt(30)).columns(2).columnSpacing(pt(36))
          s.with({ lineBetweenColumns: true, pageNumberStart: 5, pageNumberRestart: true, endnotesHere: true, suppressEndnotes: true })
          s.body.withText("x")
        })
      )
    )

    expect(words).toEqual(
      expect.arrayContaining([
        "\\pgwsxn7200",
        "\\pghsxn10080",
        "\\marglsxn1440",
        "\\margtsxn720",
        "\\margrsxn1134",
        "\\guttersxn180",
        "\\headery400",
        "\\footery600",
        "\\cols2",
        "\\colsx720",
        "\\linebetcol",
        "\\pgnstarts5",
        "\\pgnrestart",
        "\\endnhere",
        "\\noendnotes",
        "\\titlepg",
      ])
    )
  })

  it("swaps the page dimensions of a landscape section", () => {
    const words = bodyWords(rtfOf(section((s) => s.landscape().body.withText("x"))))

    expect(words).toEqual(expect.arrayContaining(["\\pgwsxn16838", "\\pghsxn11906", "\\lndscpsxn"]))
  })

  it.each([
    ["column", "\\sbkcol"],
    ["evenPage", "\\sbkeven"],
    ["oddPage", "\\sbkodd"],
  ] as const)("writes a %s section break as %s", (sectionBreak, word) => {
    const words = bodyWords(rtfOf(section((s) => s.with({ sectionBreak }).body.withText("x"))))

    expect(words).toContain(word)
  })

  it.each([
    ["top", "\\vertalt"],
    ["center", "\\vertalc"],
    ["bottom", "\\vertalb"],
    ["justified", "\\vertalj"],
  ] as const)("writes %s vertical alignment as %s", (valign, word) => {
    expect(bodyWords(rtfOf(section((s) => s.valign(valign).body.withText("x"))))).toContain(word)
  })

  it.each([
    ["decimal", "\\pgndec"],
    ["upperRoman", "\\pgnucrm"],
    ["lowerRoman", "\\pgnlcrm"],
    ["upperLetter", "\\pgnucltr"],
    ["lowerLetter", "\\pgnlcltr"],
  ] as const)("writes %s page numbers as %s", (pageNumberFormat, word) => {
    expect(bodyWords(rtfOf(section((s) => s.with({ pageNumberFormat }).body.withText("x"))))).toContain(word)
  })

  it("writes \\pgncont when page numbering explicitly continues", () => {
    expect(bodyWords(rtfOf(section((s) => s.with({ pageNumberRestart: false }).body.withText("x"))))).toContain("\\pgncont")
  })
})

describe("headers and footers", () => {
  const destinations = (rtf: string) =>
    bodyOf(rtf)
      .children.filter((node) => node.kind === "group")
      .map((group) => controlWords(group as RTFGroup)[0])
      .filter((word) => /^\\(header|footer)/.test(word))

  it("writes the default header and footer for both left and right pages", () => {
    const rtf = rtfOf(
      section((s) => {
        s.header.withText("head")
        s.footer.withText("foot")
        s.body.withText("body")
      })
    )

    expect(destinations(rtf)).toEqual(["\\headerl", "\\headerr", "\\footerl", "\\footerr"])
    expect(plainText(onlyGroup(rtf, "headerl"), { headers: true })).toBe("head")
    expect(plainText(onlyGroup(rtf, "headerr"), { headers: true })).toBe("head")
    expect(plainText(onlyGroup(rtf, "footerl"), { headers: true })).toBe("foot")
    expect(plainText(onlyGroup(rtf, "footerr"), { headers: true })).toBe("foot")
    expect(plainText(rtf)).toBe("body")
  })

  it("omits headers and footers when there are none", () => {
    expect(destinations(rtfOf(simple()))).toEqual([])
  })

  it("uses the even header and footer for left pages with facing pages", () => {
    const rtf = rtfOf(
      doc((b) => {
        b.pageSetup({ facingPages: true })
        b.withSection((s) => {
          s.header.withText("odd head")
          s.evenHeader.withText("even head")
          s.footer.withText("odd foot")
          s.evenFooter.withText("even foot")
          s.body.withText("body")
        })
      })
    )

    expect(plainText(onlyGroup(rtf, "headerl"), { headers: true })).toBe("even head")
    expect(plainText(onlyGroup(rtf, "headerr"), { headers: true })).toBe("odd head")
    expect(plainText(onlyGroup(rtf, "footerl"), { headers: true })).toBe("even foot")
    expect(plainText(onlyGroup(rtf, "footerr"), { headers: true })).toBe("odd foot")
  })

  it("ignores even headers and footers without facing pages", () => {
    const rtf = rtfOf(
      section((s) => {
        s.header.withText("head")
        s.evenHeader.withText("even head")
        s.body.withText("body")
      })
    )

    expect(plainText(onlyGroup(rtf, "headerl"), { headers: true })).toBe("head")
    expect(plainText(rtf, { headers: true })).not.toContain("even head")
  })

  it("writes the first page header and footer with a title page", () => {
    const rtf = rtfOf(
      section((s) => {
        s.titlePage()
        s.header.withText("head")
        s.firstHeader.withText("first head")
        s.firstFooter.withText("first foot")
        s.body.withText("body")
      })
    )

    expect(destinations(rtf)).toEqual(["\\headerf", "\\footerf", "\\headerl", "\\headerr"])
    expect(plainText(onlyGroup(rtf, "headerf"), { headers: true })).toBe("first head")
    expect(plainText(onlyGroup(rtf, "footerf"), { headers: true })).toBe("first foot")
    expect(bodyWords(rtf)).toContain("\\titlepg")
  })

  it("does not write first page headers without a title page", () => {
    const rtf = rtfOf(
      section((s) => {
        s.firstHeader.withText("first head")
        s.firstFooter.withText("first foot")
        s.body.withText("body")
      })
    )

    expect(destinations(rtf)).toEqual([])
    expect(bodyWords(rtf)).not.toContain("\\titlepg")
  })

  it("strips the trailing \\par of the last header paragraph", () => {
    const rtf = rtfOf(
      section((s) => {
        s.header.withText("one").closeParagraph()
        s.header.withText("two").closeParagraph()
        s.body.withText("body")
      })
    )

    expect(countWord(controlWords(onlyGroup(rtf, "headerr")), "par")).toBe(1)
  })
})

describe("regressions", () => {
  it("writes a nextPage section break as \\sbkpage", () => {
    const words = bodyWords(rtfOf(section((s) => s.with({ sectionBreak: "nextPage" }).body.withText("x"))))

    expect(words).toContain("\\sbkpage")
  })

  it("writes a 'none' section break as \\sbknone", () => {
    const words = bodyWords(rtfOf(section((s) => s.with({ sectionBreak: "none" }).body.withText("x"))))

    expect(words).toContain("\\sbknone")
  })

  it("writes the operator, doccomm and hlinkbase document properties", () => {
    const rtf = rtfOf(
      doc((b) => {
        b.info({ operator: "Op", doccomm: "Doc comment", hlinkbase: "https://example.com/" })
        b.withSection((s) => s.body.withText("x"))
      })
    )
    const info = onlyGroup(rtf, "info")

    expect(findGroups(info, "operator").length + findGroups(info, "doccomm").length + findGroups(info, "hlinkbase").length).toBe(3)
  })

  it("gives an explicitly landscape section in a landscape document the document page dimensions", () => {
    const rtf = rtfOf(
      doc((b) => {
        b.pageSetup({ landscape: true })
        b.withSection((s) => s.body.withText("inherits"))
        b.withSection((s) => s.landscape().body.withText("explicit"))
      })
    )
    const widths = bodyWords(rtf).filter((word) => word.startsWith("\\pgwsxn"))

    expect(widths[1]).toBe(widths[0])
  })

  it("references the section style with \\ds and writes its properties with the section", () => {
    const rtf = rtfOf(
      doc((b) => {
        b.withStyle("wide", { type: "section", name: "Wide", sectionFormatting: { columnCount: 2 } })
        b.withSection((s) => s.style("wide").body.withText("x"))
      })
    )

    expect(bodyWords(rtf)).toContain("\\ds1")
    expect(bodyWords(rtf)).toContain("\\cols2")
  })

  it("writes section marginMirror as \\margmirsxn", () => {
    expect(bodyWords(rtfOf(section((s) => s.with({ marginMirror: true }).body.withText("x"))))).toContain("\\margmirsxn")
  })

  it("writes no \\par after the last paragraph of a footnote or a comment (the group ends the paragraph)", () => {
    const rtf = rtfOf(
      section((s) =>
        s.body.withParagraph((p) => {
          p.withFootnote("[1]", "note")
          p.withChunk((c) => {
            c.text("commented")
            c.comment.withText("one")
            c.comment.newParagraph().withText("two")
          })
        })
      )
    )

    expect(countWord(controlWords(onlyGroup(rtf, "footnote")), "par")).toBe(0)
    expect(countWord(controlWords(onlyGroup(rtf, "annotation")), "par")).toBe(1)
  })

  it("keeps the \\par of the last paragraph of a section when that paragraph is empty", () => {
    const empty = rtfOf(
      section((s) => {
        s.body.withText("x").closeParagraph()
        s.body.withParagraph(() => {})
      })
    )
    const filled = rtfOf(section((s) => s.body.withText("x").closeParagraph().withText("y").closeParagraph()))

    expect(countWord(bodyWords(empty), "par")).toBe(2)
    expect(countWord(bodyWords(filled), "par")).toBe(1)
  })

  it("escapes non-ASCII font and style names (RTF output must be 7-bit ASCII)", () => {
    const rtf = rtfOf(
      doc((b) => {
        b.withFont("jp", { name: "Méiryo", family: "swiss" })
        b.withStyle("title", { type: "paragraph", name: "Überschrift" })
        b.withSection((s) => s.body.withText("x"))
      })
    )

    expect(rtf).toMatch(/^[\x00-\x7f]*$/)
  })
})
