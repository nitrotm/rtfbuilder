import { describe, expect, it } from "vitest"

import { inch, pt } from "../../lib"
import { ParagraphBuilder } from "../../lib/builder/paragraph"
import { SectionContentBuilder } from "../../lib/builder/section"
import { RTFDocument } from "../../lib/rtf"
import { RTFCharacterFormatting, RTFFrame, RTFParagraphFlag } from "../../lib/types"
import { doc, FIXED_DATE, JPEG_PICTURE, PNG_PICTURE, section, useFixedTime } from "../helpers/fixtures"
import { controlWords, findGroups, groupDestination, plainText, RTFGroup } from "../helpers/rtf"
import { bodyOf, bodyWords, countWord, literalText, onlyGroup, rtfOf } from "./utils"

useFixedTime()

const COLORS = (b: { withColor: (alias: string, color: { red: number; green: number; blue: number }) => unknown }) => {
  b.withColor("blue", { red: 0, green: 0, blue: 255 })
  b.withColor("yellow", { red: 255, green: 255, blue: 0 })
}

/** Row groups of the document body (groups starting with \trowd) */
const rows = (rtf: string): RTFGroup[] => findGroups(bodyOf(rtf), "trowd")

/** Text of each \listtext group, as a reader that does not understand lists decodes it */
const listTexts = (rtf: string): string[] =>
  findGroups(rtf, "listtext").map((group) => plainText({ kind: "group", children: [{ kind: "group", children: group.children.slice(1) }] }))

/** Hex string of picture bytes */
const hex = (data: Uint8Array) => Array.from(data, (byte) => byte.toString(16).padStart(2, "0")).join("")

/** Dotted-time DTTM value as computed by the RTF spec for FIXED_DATE (Monday 2024-01-15 10:30 UTC) */
const FIXED_DTTM = (1 << 29) | (124 << 20) | (1 << 16) | (15 << 11) | (10 << 6) | 30

describe("paragraph formatting", () => {
  it("starts every paragraph with \\pard\\plain and the default style formatting", () => {
    const words = bodyWords(rtfOf(section((s) => s.body.withText("x"))))

    expect(words).toEqual(expect.arrayContaining(["\\pard", "\\plain", "\\f0", "\\fs24"]))
  })

  it.each([
    ["left", "\\ql"],
    ["center", "\\qc"],
    ["right", "\\qr"],
    ["justify", "\\qj"],
    ["distribute", "\\qd"],
  ] as const)("writes %s alignment as %s", (align, word) => {
    expect(bodyWords(rtfOf(section((s) => s.body.withParagraph((p) => p.align(align).withText("x")))))).toContain(word)
  })

  it("writes indentation, spacing and line spacing in twips", () => {
    const words = bodyWords(
      rtfOf(
        section((s) => s.body.withParagraph((p) => p.indent(pt(10), pt(20), pt(30)).spaceBefore(pt(6)).spaceAfter(pt(9)).lineSpacing(pt(14)).withText("x")))
      )
    )

    expect(words).toEqual(expect.arrayContaining(["\\fi200", "\\li400", "\\ri600", "\\sb120", "\\sa180", "\\sl280", "\\slmult0"]))
  })

  it("writes borders with style, width, color and spacing", () => {
    const rtf = rtfOf(
      doc((b) => {
        COLORS(b)
        b.withSection((s) =>
          s.body.withParagraph((p) =>
            p
              .border("top", { width: pt(1), style: "double", colorAlias: "blue", spacing: pt(2) })
              .border("bottom")
              .withText("x")
          )
        )
      })
    )

    expect(rtf).toContain("\\brdrt\\brdrdb\\brdrw20\\brdrcf4\\brsp40")
    expect(rtf).toContain("\\brdrb\\brdrs\\brdrw20")
  })

  it.each([
    ["single", "\\brdrs"],
    ["double", "\\brdrdb"],
    ["dotted", "\\brdrdot"],
    ["dashed", "\\brdrdash"],
    ["triple", "\\brdrtriple"],
    ["wave", "\\brdrwavy"],
  ] as const)("writes %s borders as %s", (style, word) => {
    expect(bodyWords(rtfOf(section((s) => s.body.withParagraph((p) => p.border("left", { style }).withText("x")))))).toEqual(
      expect.arrayContaining(["\\brdrl", word])
    )
  })

  it("writes the background color as \\cbpat", () => {
    const rtf = rtfOf(doc((b) => (COLORS(b), b.withSection((s) => s.body.withParagraph((p) => p.backgroundColor("yellow").withText("x"))))))

    expect(bodyWords(rtf)).toContain("\\cbpat5")
  })

  it.each([
    ["keepLines", "\\keep"],
    ["keepNext", "\\keepn"],
    ["pageBreakBefore", "\\pagebb"],
    ["suppressLineNumbers", "\\noline"],
  ] as [RTFParagraphFlag, string][])("writes the %s flag as %s", (flag, word) => {
    expect(bodyWords(rtfOf(section((s) => s.body.withParagraph((p) => p.flags(flag).withText("x")))))).toContain(word)
  })

  it("ends paragraphs with \\par except the last one of a section", () => {
    const rtf = rtfOf(
      section((s) => {
        s.body.withText("one").closeParagraph()
        s.body.withText("two").closeParagraph()
      })
    )

    expect(countWord(bodyWords(rtf), "par")).toBe(1)
    expect(plainText(rtf)).toBe("one\ntwo")
  })

  it("writes custom tab stops with their alignment and leader before their position", () => {
    const words = bodyWords(
      rtfOf(
        section((s) =>
          s.body.withParagraph((p) =>
            p
              .tabStop(pt(10))
              .tabStop(pt(20), { align: "center", leader: "hyphen" })
              .tabStop(pt(30), { align: "right", leader: "dot" })
              .tabStop(pt(40), { align: "decimal", leader: "underscore" })
              .tabStop(pt(50), { leader: "middleDot" })
              .tabStop(pt(60), { leader: "heavy" })
              .withText("a", { special: "tab" }, "b")
          )
        )
      )
    )
    const tabs = words.slice(words.indexOf("\\tx200"), words.indexOf("\\tx1200") + 1)

    expect(tabs).toEqual([
      "\\tx200",
      "\\tqc",
      "\\tlhyph",
      "\\tx400",
      "\\tqr",
      "\\tldot",
      "\\tx600",
      "\\tqdec",
      "\\tlul",
      "\\tx800",
      "\\tlmdot",
      "\\tx1000",
      "\\tlth",
      "\\tx1200",
    ])
  })

  it("writes the tab stops of a paragraph style in the stylesheet", () => {
    const rtf = rtfOf(
      doc((b) => {
        b.withStyle("footer", { type: "paragraph", paragraphFormatting: { tabs: [{ position: pt(100), align: "right" }] } })
        b.withSection((s) => s.body.withParagraph((p) => p.style("footer").withText("x")))
      })
    )

    expect(controlWords(onlyGroup(rtf, "stylesheet"))).toEqual(expect.arrayContaining(["\\tqr", "\\tx2000"]))
  })

  it("writes positioned frames with their size, position, anchors, wrapping and distance", () => {
    const words = (frame: RTFFrame) => {
      const all = bodyWords(rtfOf(section((s) => s.body.withParagraph((p) => p.frame(frame).withText("x")))))

      return all.slice(all.indexOf("\\fs24") + 1)
    }

    expect(
      words({
        width: pt(100),
        height: pt(50),
        heightRule: "exact",
        x: pt(-10),
        y: pt(20),
        horizontalAnchor: "page",
        verticalAnchor: "margin",
        wrap: "tight",
        distance: pt(5),
      })
    ).toEqual(["\\absw2000", "\\absh-1000", "\\phpg", "\\posnegx200", "\\pvmrg", "\\posy400", "\\wraptight", "\\dfrmtxtx100", "\\dfrmtxty100"])
    expect(words({ x: "center", y: "inline", wrap: "notBeside", distance: { vertical: pt(2) } })).toEqual([
      "\\phcol",
      "\\posxc",
      "\\pvpara",
      "\\posyil",
      "\\nowrap",
      "\\dfrmtxty40",
    ])
    expect(words({ height: pt(10), x: "outside", y: "bottom", wrap: "none" })).toEqual(["\\absh200", "\\phcol", "\\posxo", "\\pvpara", "\\posyb", "\\overlay"])
  })

  it("writes the outline level of a paragraph as \\outlinelevel", () => {
    expect(bodyWords(rtfOf(section((s) => s.body.withParagraph((p) => p.outlineLevel(4).withText("x")))))).toContain("\\outlinelevel4")
  })

  it("writes headings with the built-in heading style, whose definition has the outline level", () => {
    const rtf = rtfOf(section((s) => s.body.withHeading("Intro", 2).withTitle("Doc")))
    const styles = findGroups(onlyGroup(rtf, "stylesheet"), "s")
    const heading = styles.find((group) => literalText(group) === "heading 2;")!
    const title = styles.find((group) => literalText(group) === "Title;")!
    const headingIndex = controlWords(heading)[0]

    expect(controlWords(heading)).toEqual(expect.arrayContaining(["\\b", "\\fs40", "\\outlinelevel1", "\\keepn", "\\sbasedon0"]))
    expect(controlWords(title)).toEqual(expect.arrayContaining(["\\qc", "\\keepn"]))
    expect(controlWords(title).some((word) => word.startsWith("\\outlinelevel"))).toBe(false)
    expect(bodyWords(rtf)).toEqual(expect.arrayContaining([headingIndex, "\\outlinelevel1"]))
    expect(plainText(rtf)).toBe("Intro\nDoc")
  })

  it("writes a column break as \\column", () => {
    const rtf = rtfOf(
      section((s) => {
        s.columns(2)
        s.body.withText("left").closeParagraph()
        s.body.columnBreak()
        s.body.withText("right").closeParagraph()
      })
    )

    expect(bodyWords(rtf)).toContain("\\column")
    expect(plainText(rtf)).toBe("left\n\nright")
  })
})

describe("character formatting", () => {
  it.each([
    [{ bold: true }, "\\b"],
    [{ italic: true }, "\\i"],
    [{ underline: true }, "\\ul"],
    [{ underline: "double" }, "\\uldb"],
    [{ underline: "dotted" }, "\\uld"],
    [{ underline: "dash" }, "\\uldash"],
    [{ underline: "wave" }, "\\ulwave"],
    [{ strikethrough: true }, "\\strike"],
    [{ strikethrough: "double" }, "\\striked"],
    [{ fontSize: pt(9) }, "\\fs18"],
    [{ kerning: pt(8) }, "\\kerning16"],
    [{ characterSpacing: pt(1) }, "\\expndtw20"],
    [{ horizontalScaling: 1.5 }, "\\charscalex150"],
    [{ colorAlias: "blue" }, "\\cf4"],
    [{ highlightColorAlias: "yellow" }, "\\chcbpat5"],
    [{ highlight: "green" }, "\\highlight6"],
    [{ position: pt(3) }, "\\up6"],
    [{ position: pt(-2) }, "\\dn4"],
    [{ language: 1036 }, "\\lang1036"],
    [{ flags: ["superscript"] }, "\\super"],
    [{ flags: ["subscript"] }, "\\sub"],
    [{ flags: ["smallCaps"] }, "\\scaps"],
    [{ flags: ["allCaps"] }, "\\caps"],
    [{ flags: ["hidden"] }, "\\v"],
    [{ flags: ["noProof"] }, "\\noproof"],
    [{ flags: ["outline"] }, "\\outl"],
    [{ flags: ["shadow"] }, "\\shad"],
    [{ flags: ["emboss"] }, "\\embo"],
    [{ flags: ["imprint"] }, "\\impr"],
  ] as [Partial<RTFCharacterFormatting>, string][])("writes %o as %s", (formatting, word) => {
    const rtf = rtfOf(doc((b) => (COLORS(b), b.withSection((s) => s.body.withText(formatting, "run")))))

    expect(bodyWords(rtf)).toContain(word)
    expect(plainText(rtf)).toBe("run")
  })

  it("writes shading with \\chshdng0, and appends the highlight colors to the color table in a fixed order", () => {
    const rtf = rtfOf(
      doc((b) => {
        COLORS(b)
        b.withStyle("marked", { type: "character", characterFormatting: { highlight: "darkRed" } })
        b.withSection((s) => {
          s.header.withText({ highlight: "yellow" }, "header")
          s.body.withText({ highlight: "cyan", highlightColorAlias: "blue" }, "run")
        })
      })
    )
    const colors = literalText(onlyGroup(rtf, "colortbl")).split(";")

    expect(controlWords(onlyGroup(rtf, "colortbl")).slice(-9)).toEqual([
      "\\red0",
      "\\green255",
      "\\blue255",
      "\\red255",
      "\\green255",
      "\\blue0",
      "\\red128",
      "\\green0",
      "\\blue0",
    ])
    expect(colors).toHaveLength(10)
    expect(bodyWords(rtf)).toEqual(expect.arrayContaining(["\\chshdng0", "\\chcbpat4", "\\highlight6"]))
  })

  it("wraps formatted runs in a group so formatting does not leak", () => {
    const rtf = rtfOf(section((s) => s.body.withText("plain ", { bold: true, italic: true }, "strong", {}, " plain")))
    const group = bodyOf(rtf).children.find((node) => node.kind === "group") as RTFGroup

    expect(controlWords(group)).toEqual(["\\b", "\\i"])
    expect(plainText(group)).toBe("strong")
    expect(plainText(rtf)).toBe("plain strong plain")
  })

  it("references fonts by index", () => {
    const rtf = rtfOf(
      doc((b) => {
        b.withFont("mono", { name: "Courier New", family: "modern" })
        b.withSection((s) => s.body.withParagraph((p) => p.withChunk((c) => c.font("mono").text("code"))))
      })
    )

    expect(rtf).toContain("{\\f1 code}")
  })

  it("references character styles with \\cs and applies their formatting", () => {
    const rtf = rtfOf(
      doc((b) => {
        b.withStyle("strong", { type: "character", name: "Strong", characterFormatting: { bold: true } })
        b.withSection((s) => s.body.withParagraph((p) => p.withChunk((c) => c.style("strong").text("styled")).withChunk((c) => c.text(" plain"))))
      })
    )

    expect(rtf).toContain("{\\cs1\\b styled} plain")
  })
})

describe("tables", () => {
  const twoByTwo = () =>
    section((s) =>
      s.body.withTable((t) => {
        t.withRow((r) => {
          r.newCell().withText("a")
          r.newCell().withText("b")
        })
        t.withRow((r) => {
          r.newCell().withText("c")
          r.newCell().withText("d")
        })
      })
    )

  it("writes each row as a \\trowd ... \\row group with one \\cellx and one \\cell per cell", () => {
    const rtf = rtfOf(twoByTwo())
    const groups = rows(rtf)

    expect(groups).toHaveLength(2)
    for (const row of groups) {
      const words = controlWords(row)

      expect(words[0]).toBe("\\trowd")
      expect(words[words.length - 1]).toBe("\\row")
      expect(countWord(words, "cellx")).toBe(2)
      expect(countWord(words, "cell")).toBe(2)
    }
    expect(plainText(rtf)).toBe("a|b|\nc|d|\n")
  })

  it("splits the content width equally between flexible columns", () => {
    const words = controlWords(rows(rtfOf(twoByTwo()))[0])

    expect(words.filter((word) => word.startsWith("\\cellx"))).toEqual(["\\cellx4819", "\\cellx9638"])
  })

  it("honors fixed column widths, weights and the table width", () => {
    const cellx = (f: Parameters<typeof section>[0]) => controlWords(rows(rtfOf(section(f)))[0]).filter((word) => word.startsWith("\\cellx"))
    const row = (t: { withRow: (f: (r: { newCell: () => { withText: (s: string) => unknown } }) => void) => unknown }) =>
      t.withRow((r) => {
        r.newCell().withText("x")
        r.newCell().withText("y")
      })

    expect(cellx((s) => s.body.withTable((t) => (t.column(0, inch(2)), row(t))))).toEqual(["\\cellx2880", "\\cellx9638"])
    expect(cellx((s) => s.body.withTable((t) => (t.column(0, undefined, 1).column(1, undefined, 3), row(t))))).toEqual(["\\cellx2409", "\\cellx9637"])
    expect(cellx((s) => s.body.withTable((t) => (t.width(inch(6)), row(t))))).toEqual(["\\cellx4320", "\\cellx8640"])
  })

  it("writes row properties: alignment, indents, height and flags", () => {
    const rtf = rtfOf(
      section((s) =>
        s.body.withTable((t) => {
          t.center().leftIndent(pt(10)).rightIndent(pt(20))
          t.withHeaderRow((r) => r.newCell().withText("head"))
          t.withRow((r) => r.height(pt(30)).flags("keepTogether", "lastRow").newCell().withText("body"))
        })
      )
    )
    const [header, body] = rows(rtf).map((row) => controlWords(row))

    expect(header).toEqual(expect.arrayContaining(["\\trqc", "\\trleft200", "\\trhdr"]))
    expect(header.filter((word) => word.startsWith("\\trright"))).toEqual([])
    expect(body).toEqual(expect.arrayContaining(["\\trqc", "\\trrh600", "\\trkeep", "\\lastrow"]))
    expect(body).not.toContain("\\trhdr")
  })

  it.each([
    ["left", "\\trql"],
    ["right", "\\trqr"],
  ] as const)("writes %s table alignment as %s", (align, word) => {
    const rtf = rtfOf(section((s) => s.body.withTable((t) => t.align(align).withRow((r) => r.newCell().withText("x")))))

    expect(controlWords(rows(rtf)[0])).toContain(word)
  })

  it("writes cell merges, vertical alignment, borders and background colors", () => {
    const rtf = rtfOf(
      doc((b) => {
        COLORS(b)
        b.withSection((s) =>
          s.body.withTable((t) => {
            t.backgroundColor("blue")
            t.withRow((r) => {
              r.newCell()
                .hspan("first")
                .vspan("first")
                .top()
                .border("top", { width: pt(2) })
                .backgroundColor("yellow")
                .withText("merged")
              r.newCell().hspan("next").middle()
              r.newCell().bottom()
            })
            t.withRow((r) => {
              r.newCell().vspan("next")
              r.newCell()
              r.newCell()
            })
          })
        )
      })
    )
    const [first, second] = rows(rtf).map((row) => controlWords(row))

    expect(first).toEqual(
      expect.arrayContaining(["\\clmgf", "\\clvmgf", "\\clvertalt", "\\clbrdrt", "\\brdrw40", "\\clcbpat5", "\\clmrg", "\\clvertalc", "\\clvertalb"])
    )
    expect(countWord(first, "clcbpat")).toBe(3)
    expect(first.filter((word) => word.startsWith("\\clcbpat"))).toEqual(["\\clcbpat5", "\\clcbpat4", "\\clcbpat4"])
    expect(second).toContain("\\clvmrg")
  })

  it("applies table borders to the outer edges and inner lines", () => {
    const rtf = rtfOf(twoByTwo())
    const bordered = rtfOf(
      section((s) =>
        s.body.withTable((t) => {
          t.border("all")
          t.withRow((r) => (r.newCell().withText("a"), r.newCell().withText("b")))
        })
      )
    )

    expect(countWord(controlWords(rows(rtf)[0]), "clbrdrt")).toBe(0)
    expect(controlWords(rows(bordered)[0])).toEqual(expect.arrayContaining(["\\clbrdrt", "\\clbrdrb", "\\clbrdrl", "\\clbrdrr", "\\brdrs", "\\brdrw20"]))
    expect(countWord(controlWords(rows(bordered)[0]), "clbrdrl")).toBe(2)
  })

  it("writes cell padding from the cell or the table default", () => {
    const rtf = rtfOf(
      section((s) =>
        s.body.withTable((t) => {
          t.cellPadding({ left: pt(1), right: pt(1) })
          t.withRow((r) => {
            r.newCell()
              .padding({ top: pt(2), bottom: pt(3) })
              .withText("own")
            r.newCell().withText("default")
          })
        })
      )
    )
    const words = controlWords(rows(rtf)[0])

    expect(words).toEqual(expect.arrayContaining(["\\clpadt40", "\\clpadb60", "\\clpadl20", "\\clpadr20"]))
  })

  it("writes several paragraphs, lists and formatting inside a cell", () => {
    const rtf = rtfOf(
      section((s) =>
        s.body.withTable((t) =>
          t.withRow((r) => {
            r.newCell().withText("one").closeParagraph().withText({ bold: true }, "two")
            r.newCell().withList((l) => l.withItem((i) => i.withText("item")))
          })
        )
      )
    )

    expect(plainText(rtf)).toBe("one\ntwo|item|\n")
    expect(controlWords(rows(rtf)[0])).toEqual(expect.arrayContaining(["\\b", "\\ls1", "\\ilvl0"]))
  })

  it("writes the header row of a simple table", () => {
    const rtf = rtfOf(section((s) => s.body.withSimpleTable(["A", "B"], [["1", "2"]])))

    expect(controlWords(rows(rtf)[0])).toContain("\\trhdr")
    expect(plainText(rtf)).toBe("A|B|\n1|2|\n")
  })
})

describe("pictures", () => {
  it("embeds PNG pictures as hex with their pixel size", () => {
    const rtf = rtfOf(section((s) => s.body.withPicture(PNG_PICTURE)))
    const pict = onlyGroup(rtf, "pict")

    expect(controlWords(pict)).toEqual(["\\pict", "\\pngblip", "\\picw10", "\\pich10"])
    expect(literalText(pict)).toBe(hex(PNG_PICTURE.data))
    expect(plainText(rtf)).toBe("")
  })

  it("writes the alternative text and title as picture shape properties", () => {
    const pict = onlyGroup(rtfOf(section((s) => s.body.withPicture(PNG_PICTURE, { altText: "A {red} square", title: "Logo" }))), "pict")
    const properties = findGroups(onlyGroup(pict, "picprop"), "sp").map((sp) => [literalText(onlyGroup(sp, "sn")), literalText(onlyGroup(sp, "sv"))])

    expect(properties).toEqual([
      ["wzDescription", "A {red} square"],
      ["wzName", "Logo"],
    ])
    expect(controlWords(pict).slice(0, 2)).toEqual(["\\pict", "\\picprop"])
  })

  it("writes floating pictures as picture shapes, with their position, wrapping and an inline picture for other readers", () => {
    const rtf = rtfOf(
      section((s) =>
        s.body
          .withPicture(PNG_PICTURE, { displayWidth: pt(50), altText: "logo", float: { align: "right", wrap: "square", distance: pt(6) } })
          .withPicture(PNG_PICTURE, { float: { x: pt(10), y: pt(20), horizontalRelativeTo: "page", verticalRelativeTo: "margin", wrap: "behind" } })
          .closeParagraph()
      )
    )
    const [aligned, offset] = findGroups(rtf, "shp")
    const properties = (shape: RTFGroup) =>
      Object.fromEntries(findGroups(onlyGroup(shape, "shpinst"), "sp").map((sp) => [literalText(onlyGroup(sp, "sn")), literalText(onlyGroup(sp, "sv"))]))

    expect(controlWords(onlyGroup(aligned, "shpinst")).slice(1, 14)).toEqual([
      "\\shpleft8638",
      "\\shptop0",
      "\\shpright9638",
      "\\shpbottom1000",
      "\\shpfhdr0",
      "\\shpbxcolumn",
      "\\shpbxignore",
      "\\shpbypara",
      "\\shpbyignore",
      "\\shpwr2",
      "\\shpwrk0",
      "\\shpfblwtxt0",
      "\\shpz1",
    ])
    expect(properties(aligned)).toMatchObject({
      shapeType: "75",
      posh: "3",
      posrelh: "2",
      posv: "0",
      posrelv: "2",
      dxWrapDistLeft: "76200",
      wzDescription: "logo",
    })
    expect(findGroups(onlyGroup(aligned, "shpinst"), "pict")).toHaveLength(1)
    expect(findGroups(onlyGroup(aligned, "shprslt"), "pict")).toHaveLength(1)
    expect(controlWords(onlyGroup(offset, "shpinst")).slice(1, 5)).toEqual(["\\shpleft200", "\\shptop400", "\\shpright350", "\\shpbottom550"])
    expect(controlWords(onlyGroup(offset, "shpinst"))).toEqual(expect.arrayContaining(["\\shpwr3", "\\shpfblwtxt1", "\\shpz2", "\\shplid1026"]))
    expect(properties(offset)).toMatchObject({ posh: "0", posrelh: "1", posrelv: "0", fBehindDocument: "1" })
  })

  it("embeds metafiles with their size in hundredths of millimeters", () => {
    const emf = { format: "emf" as const, data: new Uint8Array([1, 2]), width: 96, height: 48 }
    const wmf = { ...emf, format: "wmf" as const }

    expect(controlWords(onlyGroup(rtfOf(section((s) => s.body.withPicture(emf))), "pict"))).toEqual(["\\pict", "\\emfblip", "\\picw2540", "\\pich1270"])
    expect(controlWords(onlyGroup(rtfOf(section((s) => s.body.withPicture(wmf))), "pict"))).toEqual(["\\pict", "\\wmetafile8", "\\picw2540", "\\pich1270"])
  })

  it("writes the fallback of gif and svg pictures, displayed at the size of the picture", () => {
    const svg = { format: "svg" as const, data: new Uint8Array([60, 115]), width: 20, height: 20, fallback: PNG_PICTURE }
    const pict = onlyGroup(rtfOf(section((s) => s.body.withPicture(svg, { altText: "vector" }))), "pict")

    expect(controlWords(pict)).toEqual(expect.arrayContaining(["\\pngblip", "\\picw10", "\\pich10", "\\picwgoal300", "\\pichgoal300"]))
    expect(literalText(pict)).toContain(hex(PNG_PICTURE.data))
    expect(findGroups(pict, "sv").map(literalText)).toEqual(["vector"])
  })

  it("embeds JPEG pictures with \\jpegblip", () => {
    const pict = onlyGroup(rtfOf(section((s) => s.body.withPicture(JPEG_PICTURE))), "pict")

    expect(controlWords(pict)).toEqual(["\\pict", "\\jpegblip", "\\picw1", "\\pich1"])
    expect(literalText(pict)).toBe(hex(JPEG_PICTURE.data))
  })

  it("writes the display size in twips and crop values", () => {
    const pict = onlyGroup(
      rtfOf(
        section((s) => s.body.withPicture(PNG_PICTURE, { displayWidth: pt(20), displayHeight: inch(1), cropTop: 1, cropBottom: 2, cropLeft: 3, cropRight: 4 }))
      ),
      "pict"
    )

    // like Word: the goal is the uncropped size (10 px = 150 twips), the crop is in twips of it, and the scale sizes the
    // visible part (45 x 105 twips) to the display size (400 x 1440 twips)
    expect(controlWords(pict)).toEqual(
      expect.arrayContaining([
        "\\picscalex889",
        "\\picscaley1371",
        "\\picwgoal150",
        "\\pichgoal150",
        "\\piccropt15",
        "\\piccropb30",
        "\\piccropl45",
        "\\piccropr60",
      ])
    )
  })

  it("keeps surrounding text in place", () => {
    const rtf = rtfOf(section((s) => s.body.withText("before ").withPicture(PNG_PICTURE).withText({}, " after")))

    expect(plainText(rtf)).toBe("before  after")
    expect(findGroups(rtf, "pict")).toHaveLength(1)
  })
})

describe("footnotes and endnotes", () => {
  it("writes a footnote with an automatic mark in the text and in the note", () => {
    const rtf = rtfOf(section((s) => s.body.withText("Text").withFootnote("", "A note").withText({}, " after")))
    const footnote = onlyGroup(rtf, "footnote")

    expect(controlWords(footnote)).toEqual(expect.arrayContaining(["\\footnote", "\\chftn", "\\tab"]))
    expect(controlWords(footnote)).not.toContain("\\ftnalt")
    expect(plainText(rtf)).toBe("Text after")
    expect(plainText(rtf, { notes: true })).toContain("A note")
  })

  it("superscripts the reference mark with the footnote colors", () => {
    const rtf = rtfOf(section((s) => s.body.withText("Text").withFootnote("", "A note")))
    const reference = bodyOf(rtf).children.find((node) => node.kind === "group" && findGroups(node, "footnote").length > 0) as RTFGroup

    expect(controlWords(reference).slice(0, 4)).toEqual(["\\super", "\\cf2", "\\cb3", "\\chftn"])
  })

  it("writes notes of several paragraphs, with the mark in the first one", () => {
    const rtf = rtfOf(
      section((s) =>
        s.body.withParagraph((p) =>
          p.withChunk((c) =>
            c.text("Text").withFootnote((f) => {
              f.withText("First paragraph.")
              f.withParagraph((np) => np.withText("Second paragraph."))
              f.closeParagraph().withText("Third paragraph.")
            })
          )
        )
      )
    )
    const footnote = onlyGroup(rtf, "footnote")

    expect(countWord(controlWords(footnote), "chftn")).toBe(1)
    expect(countWord(controlWords(footnote), "par")).toBe(2)
    expect(plainText(footnote, { notes: true })).toBe("\tFirst paragraph.\nSecond paragraph.\nThird paragraph.")
  })

  it("still writes notes whose content is a single paragraph", () => {
    const note = {
      type: "footnote" as const,
      content: {
        type: "paragraph" as const,
        formatting: { footnoteMark: true as const },
        content: [{ type: "character" as const, formatting: {}, content: [{ type: "text" as const, text: "old" }] }],
      },
    }
    const rtf = new RTFDocument()
      .sections({ formatting: {}, content: [{ type: "paragraph", formatting: {}, content: [{ type: "character", formatting: {}, content: [note] }] }] })
      .render()

    expect(plainText(onlyGroup(rtf, "footnote"), { notes: true })).toBe("\told")
  })

  it("marks endnotes with \\ftnalt", () => {
    const rtf = rtfOf(section((s) => s.body.withText("Text").withEndnote("", "An endnote")))

    expect(controlWords(onlyGroup(rtf, "footnote"))).toContain("\\ftnalt")
    expect(plainText(rtf, { notes: true })).toContain("An endnote")
  })

  it("uses a custom mark instead of \\chftn", () => {
    const rtf = rtfOf(section((s) => s.body.withParagraph((p) => p.withChunk((c) => c.text("star").withFootnote((f) => f.customMark("*").withText("custom"))))))
    const footnote = onlyGroup(rtf, "footnote")

    expect(controlWords(footnote)).not.toContain("\\chftn")
    expect(plainText(footnote, { notes: true })).toBe("*\tcustom")
    expect(plainText(rtf)).toBe("star*")
  })

  it("supports several notes and formatting inside notes", () => {
    const rtf = rtfOf(
      section((s) =>
        s.body.withParagraph((p) =>
          p
            .withText("one")
            .withFootnote("", "first")
            .withChunk((c) => c.text(" two").withFootnote((f) => f.withText({ italic: true }, "second")))
        )
      )
    )
    const notes = findGroups(rtf, "footnote")

    expect(notes).toHaveLength(2)
    expect(controlWords(notes[1])).toContain("\\i")
    expect(plainText(rtf)).toBe("one two")
  })
})

describe("comments", () => {
  it("wraps the commented text in \\atrfstart/\\atrfend and writes the annotation", () => {
    const rtf = rtfOf(
      section((s) =>
        s.body.withParagraph((p) =>
          p.withChunk((c) => {
            c.text("commented text")
            c.comment.author("Jane Doe").timestamp(FIXED_DATE).withText("A comment")
          })
        )
      )
    )

    expect(literalText(onlyGroup(rtf, "atrfstart"))).toBe("1")
    expect(literalText(onlyGroup(rtf, "atrfend"))).toBe("1")
    expect(literalText(onlyGroup(rtf, "atnid"))).toBe("JD")
    expect(literalText(onlyGroup(rtf, "atnauthor"))).toBe("Jane Doe")
    expect(bodyWords(rtf)).toContain("\\chatn")

    const annotation = onlyGroup(rtf, "annotation")

    expect(literalText(onlyGroup(annotation, "atndate"))).toBe(String(FIXED_DTTM))
    expect(literalText(onlyGroup(annotation, "atnref"))).toBe("1")
    expect(plainText(annotation, { notes: true })).toBe("A comment")
    expect(plainText(rtf)).toBe("commented text")
  })

  it("defaults the author to the document author and the date to the creation date", () => {
    const rtf = rtfOf(section((s) => s.body.withParagraph((p) => p.withChunk((c) => (c.text("x"), c.comment.withText("note"))))))

    expect(literalText(onlyGroup(rtf, "atnauthor"))).toBe("Unknown")
    expect(literalText(onlyGroup(rtf, "atnid"))).toBe("U")
    expect(literalText(onlyGroup(rtf, "atndate"))).toBe(String(FIXED_DTTM))
  })

  it("escapes the author name", () => {
    const rtf = rtfOf(section((s) => s.body.withParagraph((p) => p.withChunk((c) => (c.text("x"), c.comment.author("Zoë {Z}").withText("note"))))))

    expect(plainText({ kind: "group", children: onlyGroup(rtf, "atnauthor").children.slice(2) })).toBe("Zoë {Z}")
  })

  it("can highlight only the first word", () => {
    const rtf = rtfOf(
      section((s) =>
        s.body.withParagraph((p) =>
          p.withChunk((c) => {
            c.text("first word only")
            c.comment.highlight("firstWord").withText("note")
          })
        )
      )
    )
    const body = bodyOf(rtf).children
    const start = body.findIndex((node) => node.kind === "group" && controlWords(node).includes("\\atrfstart"))
    const end = body.findIndex((node) => node.kind === "group" && controlWords(node).includes("\\atrfend"))

    expect(body.slice(start + 1, end)).toEqual([{ kind: "text", text: "first" }])
    expect(plainText(rtf)).toBe("first word only")
  })

  it("numbers comments in order", () => {
    const rtf = rtfOf(
      section((s) =>
        s.body.withParagraph((p) => {
          p.withChunk((c) => (c.text("one"), c.comment.withText("first")))
          p.withChunk((c) => (c.text(" two"), c.comment.withText("second")))
        })
      )
    )

    expect(findGroups(rtf, "atnref").map(literalText)).toEqual(["1", "2"])
  })
})

describe("bookmarks and hyperlinks", () => {
  it("wraps bookmarked text in \\bkmkstart/\\bkmkend", () => {
    const rtf = rtfOf(section((s) => s.body.withHeading("Intro", 1, "intro")))
    const body = bodyOf(rtf)

    expect(literalText(onlyGroup(body, "bkmkstart"))).toBe("intro")
    expect(literalText(onlyGroup(body, "bkmkend"))).toBe("intro")
    expect(plainText(rtf)).toBe("Intro")
  })

  it("names bookmarks with their (valid) names", () => {
    const rtf = rtfOf(
      section((s) => {
        s.body.withHeading("One", 1, "one")
        s.body.withHeading("Two", 1, "two")
      })
    )

    expect(findGroups(rtf, "bkmkstart").map(literalText)).toEqual(["one", "two"])
  })

  it("writes external links as HYPERLINK fields", () => {
    const rtf = rtfOf(section((s) => s.body.withText("see ").withExternalLink("https://example.com/?a=1&b=2", "site")))
    const field = onlyGroup(rtf, "field")

    expect(literalText(onlyGroup(field, "fldinst"))).toBe('HYPERLINK "https://example.com/?a=1&b=2"')
    expect(plainText(onlyGroup(field, "fldrslt"))).toBe("site")
    expect(plainText(rtf)).toBe("see site")
  })

  it("encodes email links as mailto URLs", () => {
    const rtf = rtfOf(section((s) => s.body.withParagraph((p) => p.withChunk((c) => c.emailLink("a@example.com", "Hi there", "x&y").text("mail")))))

    expect(literalText(onlyGroup(rtf, "fldinst"))).toBe('HYPERLINK "mailto:a@example.com?subject=Hi%20there&body=x%26y"')
  })

  it("applies link formatting to the run around the field", () => {
    const rtf = rtfOf(
      doc((b) => (COLORS(b), b.withSection((s) => s.body.withExternalLink("https://example.com", "site", { colorAlias: "blue", underline: true }))))
    )

    const run = bodyOf(rtf).children.find((node) => node.kind === "group" && findGroups(node, "field").length > 0) as RTFGroup

    expect(controlWords(run).slice(0, 2)).toEqual(["\\cf4", "\\ul"])
    expect(plainText(run)).toBe("site")
  })
})

describe("lists", () => {
  it("marks list items with \\listtext, \\ls and \\ilvl", () => {
    const rtf = rtfOf(
      section((s) =>
        s.body.withList((l) => {
          l.withItem((i) => i.withText("one"))
          l.withItem((i) => i.withText("two"))
        })
      )
    )
    const words = bodyWords(rtf)

    expect(findGroups(rtf, "listtext")).toHaveLength(2)
    expect(countWord(words, "ls")).toBe(2)
    expect(words).toEqual(expect.arrayContaining(["\\ls1", "\\ilvl0", "\\fi-360", "\\li720"]))
    expect(plainText(rtf)).toBe("one\ntwo")
  })

  it("indents nested items by level", () => {
    const rtf = rtfOf(
      section((s) =>
        s.body.withList((l) =>
          l.withItem((i) => {
            i.withText("parent")
            i.withItem((j) => {
              j.withText("child")
              j.withItem((k) => k.withText("grandchild"))
            })
          })
        )
      )
    )
    const words = bodyWords(rtf)

    expect(words).toEqual(expect.arrayContaining(["\\ilvl0", "\\li720", "\\ilvl1", "\\li1080", "\\ilvl2", "\\li1440"]))
    expect(plainText(rtf)).toBe("parent\nchild\ngrandchild")
  })

  it("writes continuation paragraphs of an item without a list mark", () => {
    const rtf = rtfOf(
      section((s) =>
        s.body.withList((l) =>
          l.withItem((i) => {
            i.withText("item")
            i.withParagraph((p) => p.withText("continued"))
          })
        )
      )
    )

    expect(findGroups(rtf, "listtext")).toHaveLength(1)
    expect(countWord(bodyWords(rtf), "li")).toBe(2)
    expect(plainText(rtf)).toBe("item\ncontinued")
  })

  it("writes number formats as \\levelnfc with their level text, and numbers the items in that format", () => {
    const rtf = rtfOf(
      section((s) =>
        s.body.withList((l) => {
          l.custom("lowerRoman", "upperLetter", "upperRoman", "lowerLetter")
          l.withItem((i) => i.withText("one"))
          l.withItem((i) => {
            i.withText("two")
            i.withItem((j) => j.withText("two-a"))
            i.withItem((j) => j.withText("two-b"))
          })
        })
      )
    )
    const levels = findGroups(rtf, "listlevel")

    expect(levels.slice(0, 4).map((level) => controlWords(level)[1])).toEqual(["\\levelnfc2", "\\levelnfc3", "\\levelnfc1", "\\levelnfc4"])
    expect(rtf).toContain("{\\leveltext\\'02\\'00.;}{\\levelnumbers\\'01;}")
    expect(rtf).toContain("{\\leveltext\\'02\\'01.;}{\\levelnumbers\\'01;}")
    expect(listTexts(rtf)).toEqual(["i.\t", "ii.\t", "A.\t", "B.\t"])
  })

  it("writes level text templates with the numbers of the levels they reference", () => {
    const rtf = rtfOf(
      section((s) =>
        s.body.withList((l) => {
          l.levels({ format: "decimal" }, { format: "lowerLetter", text: "%1.%2)" }, { format: "decimal", text: "(%3;)" })
          l.withItem((i) => {
            i.withText("one")
            i.withItem((j) => j.withText("one-a"))
            i.withItem((j) => {
              j.withText("one-b")
              j.withItem((k) => k.withText("deep"))
            })
          })
        })
      )
    )

    expect(rtf).toContain("{\\leveltext\\'04\\'00.\\'01);}{\\levelnumbers\\'01\\'03;}")
    expect(rtf).toContain("{\\leveltext\\'04(\\'02\\'3b);}{\\levelnumbers\\'02;}")
    expect(listTexts(rtf)).toEqual(["1.\t", "1.a)\t", "1.b)\t", "(1;)\t"])
  })

  it("writes a custom bullet with its font in the level and in the list text", () => {
    const rtf = rtfOf(
      doc((b) => {
        b.withFont("symbol", { name: "Symbol", family: "tech" })
        b.withSection((s) =>
          s.body.withList((l) => l.level(0, { format: "bullet", bullet: { char: "\uf0b7", fontAlias: "symbol" } }).withItem((i) => i.withText("x")))
        )
      })
    )
    const level = findGroups(rtf, "listlevel")[0]

    expect(rtf).toContain("{\\leveltext\\'01\\u-3913?;}{\\levelnumbers;}")
    expect(controlWords(level)).toContain("\\f1")
    expect(controlWords(findGroups(rtf, "listtext")[0])).toEqual(["\\listtext", "\\f1", "\\u-3913", "\\tab"])
  })

  it("indents list items by the first line indent of their level", () => {
    const rtf = rtfOf(
      section((s) => s.body.withList((l) => l.levels({ format: "decimal", text: "%1.", firstLineIndent: pt(-30) }).withItem((i) => i.withText("x"))))
    )

    expect(bodyWords(rtf)).toEqual(expect.arrayContaining(["\\fi-600", "\\li720"]))
  })

  it("references each list by its own override number", () => {
    const rtf = rtfOf(
      section((s) => {
        s.body.withList((l) => l.withItem((i) => i.withText("a")))
        s.body.withList((l) => l.withItem((i) => i.withText("b")))
      })
    )
    const words = bodyWords(rtf)

    expect(words).toContain("\\ls1")
    expect(words).toContain("\\ls2")
  })
})

describe("table layout", () => {
  it("writes the width of each cell, the auto layout and the text direction", () => {
    const rtf = rtfOf(
      section((s) =>
        s.body.withTable((t) =>
          t
            .layout("auto")
            .column(0, pt(100))
            .column(1, pt(100))
            .column(2, pt(100))
            .withRow((r) => {
              r.newCell().width(pt(60)).textDirection("btlr").withText("a")
              r.newCell().hspan("first").textDirection("tbrl").withText("b")
              r.newCell().hspan("next")
            })
        )
      )
    )
    const words = controlWords(rows(rtf)[0])

    expect(words.slice(0, 4)).toEqual(["\\trowd", "\\trautofit1", "\\trftsWidth1", "\\trql"])
    expect(words.filter((word) => /^\\(cltx|clwWidth|cellx)/.test(word))).toEqual([
      "\\cltxbtlr",
      "\\clwWidth1200",
      "\\cellx2000",
      "\\cltxtbrl",
      "\\clwWidth2000",
      "\\cellx4000",
      "\\clwWidth2000",
      "\\cellx6000",
    ])
  })

  it("writes the preferred width of a table with a width, and no auto layout by default", () => {
    const words = controlWords(rows(rtfOf(section((s) => s.body.withTable((t) => t.width(pt(300)).withRow((r) => r.newCell().withText("a"))))))[0])

    expect(words).toEqual(expect.arrayContaining(["\\trftsWidth3", "\\trwWidth6000", "\\clwWidth6000"]))
    expect(words).not.toContain("\\trautofit1")
  })
})

describe("nested tables", () => {
  const nested = () =>
    rtfOf(
      section((s) =>
        s.body.withTable((t) => {
          t.cellPadding({ left: pt(5), right: pt(5) })
          t.withRow((r) => {
            r.newCell().withText("a")
            r.newCell()
              .withText("b")
              .withTable((n) => {
                n.withRow((nr) => {
                  nr.newCell().withText("n1")
                  nr.newCell()
                })
              })
          })
        })
      )
    )

  it("writes the cells of nested rows with \\nestcell and their definition in \\nesttableprops after them", () => {
    const rtf = nested()
    const props = onlyGroup(rtf, "nesttableprops")
    const words = bodyWords(rtf)

    expect(countWord(words, "nestcell")).toBe(2)
    expect(controlWords(props)).toEqual(expect.arrayContaining(["\\trowd", "\\cellx2309", "\\cellx4618", "\\nestrow"]))
    expect(findGroups(rtf, "nonesttables")).toHaveLength(1)
    expect(plainText(rtf)).toBe("a|b\nn1|||\n")
  })

  it("writes the nesting level of the paragraphs of nested cells, and closes the outer cell with a paragraph of its own", () => {
    const words = bodyWords(nested())
    const nestedCell = words.indexOf("\\nestcell")
    const outerCell = words.lastIndexOf("\\cell")

    expect(words.slice(nestedCell - 6, nestedCell)).toEqual(["\\pard", "\\plain", "\\intbl", "\\itap2", "\\f0", "\\fs24"])
    expect(words.slice(outerCell - 4, outerCell)).toEqual(["\\pard", "\\plain", "\\intbl", "\\itap1"])
    expect(countWord(words, "trowd")).toBe(3)
    expect(words.filter((word) => word.startsWith("\\itap"))).toEqual(["\\itap2", "\\itap2", "\\itap1", "\\itap1"])
  })
})

describe("captions", () => {
  it("writes the caption and description of a table in its row definitions", () => {
    const rtf = rtfOf(
      section((s) =>
        s.body.withTable((t) =>
          t
            .caption("Sales")
            .description("Sales {by} month")
            .withRow((r) => r.newCell().withText("x"))
        )
      )
    )

    expect(findGroups(rows(rtf)[0], "tblcaption").map(literalText)).toEqual(["Sales"])
    expect(findGroups(rows(rtf)[0], "tbldescription").map(literalText)).toEqual(["Sales {by} month"])
    expect(plainText(rtf)).toBe("x|\n")
  })

  it("writes numbered caption paragraphs with a sequence field, and references to them", () => {
    const rtf = rtfOf(
      section((s) => {
        s.body.withTable((t) => t.withCaptionParagraph("Sales").withRow((r) => r.newCell().withText("x")))
        s.body.withPicture(PNG_PICTURE).closeParagraph()
        s.body.withCaption("Figure", "Logo", { bookmark: "logo" })
        s.body.withText("See ", { special: "ref", bookmark: "logo" }, ".")
      })
    )
    const caption = findGroups(onlyGroup(rtf, "stylesheet"), "s").find((group) => literalText(group) === "caption;")!
    const fields = findGroups(bodyOf(rtf), "fldinst").map((group) => literalText(group).trim())

    expect(fields).toEqual(["SEQ Table \\* ARABIC", "SEQ Figure \\* ARABIC", "REF logo \\h"])
    expect(countWord(bodyWords(rtf), controlWords(caption)[0].slice(1))).toBe(2)
    expect(plainText(rtf)).toBe("Table 1: Sales\nx|\n\nFigure 1: Logo\nSee Figure 1.")
  })
})

describe("tables of contents", () => {
  /** Direct child group of a group with a destination */
  const child = (group: RTFGroup, name: string) => group.children.find((node): node is RTFGroup => node.kind === "group" && groupDestination(node) === name)!
  const withHeadings = (options: Parameters<SectionContentBuilder["withTableOfContents"]>[0] = {}) =>
    rtfOf(
      section((s) => {
        s.body.withTableOfContents(options)
        s.body.withHeading("One", 1)
        s.body.withText("text").closeParagraph()
        s.body.withHeading("Two", 2, "two")
        s.body.withHeading("Deep", 4)
        s.body.withParagraph((p) => p.outlineLevel(2).withText("Three"))
      })
    )

  it("writes a TOC field whose result has an entry per heading in range, linked to a bookmark around the heading", () => {
    const rtf = withHeadings({ title: "Contents" })
    const toc = findGroups(bodyOf(rtf), "field")[0]
    const links = findGroups(child(toc, "fldrslt"), "field")

    expect(literalText(child(toc, "fldinst")).trim()).toBe('TOC \\o "1-3" \\h \\z \\u')
    expect(links.map((link) => [literalText(onlyGroup(link, "fldinst")).trim(), literalText(onlyGroup(link, "fldrslt"))])).toEqual([
      ['HYPERLINK \\l "_Toc1"', "One"],
      ['HYPERLINK \\l "_Toc2"', "Two"],
      ['HYPERLINK \\l "_Toc3"', "Three"],
    ])
    expect(findGroups(rtf, "bkmkstart").map(literalText)).toEqual(["_Toc1", "_Toc2", "two", "_Toc3"])
    expect(findGroups(rtf, "bkmkend").map(literalText)).toEqual(["_Toc1", "two", "_Toc2", "_Toc3"])
    expect(plainText(rtf)).toBe("Contents\nOne\nTwo\nThree\nOne\ntext\nTwo\nDeep\nThree")
  })

  it("writes the entries in the built-in toc styles, with page numbers at the right margin", () => {
    const rtf = withHeadings()
    const styles = findGroups(onlyGroup(rtf, "stylesheet"), "s")
    const toc2 = styles.find((group) => literalText(group) === "toc 2;")!

    expect(controlWords(toc2)).toEqual(expect.arrayContaining(["\\li220", "\\tqr", "\\tldot", "\\tx9638"]))
    expect(bodyWords(rtf)).toContain(controlWords(toc2)[0])
  })

  it("writes the entries without links, and the levels asked", () => {
    const rtf = withHeadings({ levels: [2, 4], hyperlinks: false })
    const toc = findGroups(bodyOf(rtf), "field")[0]

    expect(literalText(child(toc, "fldinst")).trim()).toBe('TOC \\o "2-4" \\z \\u')
    expect(findGroups(child(toc, "fldrslt"), "field")).toHaveLength(0)
    expect(plainText(child(toc, "fldrslt"))).toBe("Two\nDeep\nThree")
  })

  it("writes the placeholder when there are no headings, and no bookmarks", () => {
    const rtf = rtfOf(section((s) => s.body.withTableOfContents({ placeholder: "No headings" }).withText("text")))

    expect(plainText(rtf)).toBe("No headings\ntext")
    expect(findGroups(rtf, "bkmkstart")).toHaveLength(0)
  })

  it("writes no heading bookmarks without a table of contents", () => {
    expect(findGroups(rtfOf(section((s) => s.body.withHeading("One", 1))), "bkmkstart")).toHaveLength(0)
  })
})

describe("regressions", () => {
  it("writes the bullet level text with a \\'b7 fallback", () => {
    const rtf = rtfOf(section((s) => s.body.withList((l) => l.withItem((i) => i.withText("x")))))
    const levelText = findGroups(rtf, "leveltext")[0]

    expect(plainText(levelText)).toBe("\x01•;")
  })

  it("does not write restartAfterLevel as \\levelrestart, which is not an RTF control word", () => {
    const rtf = rtfOf(
      section((s) =>
        s.body.withList((l) => {
          l.levels({ format: "decimal" }, { format: "decimal", restartAfterLevel: 0 })
          l.withItem((i) => i.withText("x"))
        })
      )
    )

    expect(controlWords(onlyGroup(rtf, "listtable")).filter((word) => word.startsWith("\\levelrestart"))).toEqual([])
  })

  it("writes \\levelnorestart1 for list levels that never restart (restartAfterLevel 0)", () => {
    const rtf = rtfOf(
      section((s) =>
        s.body.withList((l) => {
          l.levels({ format: "decimal" }, { format: "decimal", restartAfterLevel: 1 }, { format: "decimal", restartAfterLevel: 0 })
          l.withItem((i) => i.withText("x"))
        })
      )
    )
    const levels = findGroups(onlyGroup(rtf, "listtable"), "listlevel")

    expect(levels.slice(0, 3).map((level) => controlWords(level).filter((word) => word.startsWith("\\levelnorestart")))).toEqual([
      [],
      [],
      ["\\levelnorestart1"],
    ])
  })

  it("writes bookmark links as HYPERLINK fields with an \\l switch naming the bookmark", () => {
    const rtf = rtfOf(
      section((s) => {
        s.body.withHeading("Intro", 1, "intro")
        s.body.withBookmarkLink("intro", "go to intro")
      })
    )
    const bookmark = literalText(onlyGroup(rtf, "bkmkstart"))

    expect(literalText(onlyGroup(rtf, "fldinst"))).toContain(`\\l "${bookmark}"`)
  })

  it("escapes external link URLs, for RTF and as a field code argument", () => {
    const url = 'https://example.com/a{b}c\\d"e'
    const rtf = rtfOf(section((s) => s.body.withExternalLink(url, "link")))

    // in a field code argument, backslashes are doubled and quotes escaped
    expect(literalText(onlyGroup(rtf, "fldinst"))).toBe('HYPERLINK "https://example.com/a{b}c\\\\d\\"e"')
  })

  it("keeps the \\lang of a run out of the following runs", () => {
    const rtf = rtfOf(section((s) => s.body.withParagraph((p) => p.withChunk((c) => c.language(1036).text("français")).withChunk((c) => c.text(" english")))))
    const body = bodyOf(rtf).children
    const lang = body.findIndex((node) => node.kind === "word" && node.name === "lang")
    const english = body.findIndex((node) => node.kind === "text" && node.text.includes("english"))

    expect(lang === -1 || english < lang).toBe(true)
  })

  it("keeps the \\cs of a character style without other formatting out of the following runs", () => {
    const rtf = rtfOf(
      doc((b) => {
        b.withStyle("marker", { type: "character", name: "Marker" })
        b.withSection((s) => s.body.withParagraph((p) => p.withChunk((c) => c.style("marker").text("styled")).withChunk((c) => c.text(" plain"))))
      })
    )
    const body = bodyOf(rtf).children
    const cs = body.findIndex((node) => node.kind === "word" && node.name === "cs")
    const plain = body.findIndex((node) => node.kind === "text" && node.text.includes("plain"))

    expect(cs === -1 || plain < cs).toBe(true)
  })

  it("balances \\atrfstart and \\atrfend for a first-word comment on a run without text", () => {
    const rtf = rtfOf(
      section((s) =>
        s.body.withParagraph((p) =>
          p.withChunk((c) => {
            c.special("tab")
            c.comment.highlight("firstWord").withText("note")
          })
        )
      )
    )

    expect(findGroups(rtf, "atrfstart")).toHaveLength(findGroups(rtf, "atrfend").length)
  })

  it("marks paragraphs inside table cells with \\intbl", () => {
    const rtf = rtfOf(section((s) => s.body.withTable((t) => t.withRow((r) => (r.newCell().withText("a"), r.newCell().withText("b"))))))
    const words = controlWords(rows(rtf)[0])

    expect(countWord(words, "intbl")).toBe(countWord(words, "pard"))
  })

  it("pads a row with fewer cells than the table has columns, with one \\cellx per \\cell", () => {
    const rtf = rtfOf(
      section((s) =>
        s.body.withTable((t) => {
          t.withRow((r) => (r.newCell().withText("a"), r.newCell().withText("b")))
          t.withRow((r) => r.newCell().withText("c"))
        })
      )
    )
    const words = controlWords(rows(rtf)[1])

    expect(countWord(words, "cellx")).toBe(countWord(words, "cell"))
  })

  it("writes cell padding with \\clpadf* units", () => {
    const rtf = rtfOf(
      section((s) =>
        s.body.withTable((t) =>
          t.withRow((r) =>
            r
              .newCell()
              .padding({ left: pt(2) })
              .withText("x")
          )
        )
      )
    )

    expect(controlWords(rows(rtf)[0])).toEqual(expect.arrayContaining(["\\clpadl40", "\\clpadfl3"]))
  })

  it("writes table cellSpacing as \\trspd*", () => {
    const rtf = rtfOf(section((s) => s.body.withTable((t) => t.cellSpacing(pt(4)).withRow((r) => r.newCell().withText("x")))))

    expect(controlWords(rows(rtf)[0]).some((word) => word.startsWith("\\trspd"))).toBe(true)
  })

  it("writes contextualSpacing as \\contextualspace", () => {
    expect(bodyWords(rtfOf(section((s) => s.body.withParagraph((p) => p.flags("contextualSpacing").withText("x")))))).toContain("\\contextualspace")
  })

  it("writes suppressHyphenation as \\hyphpar0", () => {
    expect(bodyWords(rtfOf(section((s) => s.body.withParagraph((p) => p.flags("suppressHyphenation").withText("x")))))).toContain("\\hyphpar0")
  })

  it("writes noWidowControl as \\nowidctlpar", () => {
    expect(bodyWords(rtfOf(section((s) => s.body.withParagraph((p) => p.flags("noWidowControl").withText("x")))))).toContain("\\nowidctlpar")
  })

  it("writes the number of each list item as its \\listtext, restarting nested levels", () => {
    const rtf = rtfOf(
      section((s) => {
        s.body.withList((l) => {
          l.custom("decimal", "decimal")
          l.withItem((i) => {
            i.withText("a")
            i.withItem((j) => j.withText("a1"))
            i.withItem((j) => j.withText("a2"))
          })
          l.withItem((i) => i.withText("b").withItem((j) => j.withText("b1")))
        })
        s.body.withList((l) =>
          l
            .levels({ format: "decimal", startAt: 5 })
            .withItem((i) => i.withText("five"))
            .withItem((i) => i.withText("six"))
        )
      })
    )

    expect(listTexts(rtf)).toEqual(["1.\t", "1.\t", "2.\t", "2.\t", "1.\t", "5.\t", "6.\t"])
  })

  it("writes the bullet of each list level as its \\listtext, with a fallback character for readers without unicode", () => {
    const rtf = rtfOf(
      section((s) =>
        s.body.withList((l) =>
          l.withItem((i) => i.withText("0").withItem((j) => j.withText("1").withItem((k) => k.withText("2").withItem((m) => m.withText("3")))))
        )
      )
    )

    expect(listTexts(rtf)).toEqual(["•\t", "◦\t", "▪\t", "▫\t"])
    expect(rtf).toContain("{\\listtext \\u8226\\'95\\tab}")
  })

  it("continues the numbers of a list level that never restarts (restartAfterLevel 0)", () => {
    const rtf = rtfOf(
      section((s) =>
        s.body.withList((l) => {
          l.levels({ format: "decimal" }, { format: "decimal", restartAfterLevel: 0 })
          l.withItem((i) => i.withText("a").withItem((j) => j.withText("a1")))
          l.withItem((i) => i.withText("b").withItem((j) => j.withText("b1")))
        })
      )
    )

    expect(listTexts(rtf)).toEqual(["1.\t", "1.\t", "2.\t", "2.\t"])
  })

  it("restarts the \\listtext numbers of a list in each section only when restartEachSection is set", () => {
    const build = (restart: boolean) => {
      let alias = ""

      return rtfOf(
        doc((b) => {
          b.withSection((s) =>
            s.body.withList((l) => {
              alias = l.listAlias
              l.custom("decimal")
              if (restart) l.restartEachSection()
              l.withItem((i) => i.withText("one")).withItem((i) => i.withText("two"))
            })
          )
          b.withSection((s) => s.body.withParagraph((p) => p.with({ listAlias: alias, listItem: true, listLevel: 0 }).withText("three")))
        })
      )
    }

    expect(listTexts(build(true))).toEqual(["1.\t", "2.\t", "1.\t"])
    expect(listTexts(build(false))).toEqual(["1.\t", "2.\t", "3.\t"])
  })

  it("writes the bookmark name given by the user, made valid for Word like in docx", () => {
    const rtf = rtfOf(
      section((s) => {
        s.body.withHeading("Intro", 1, "intro")
        s.body.withParagraph((p) => p.withChunk((c) => c.text("odd").bookmark("odd", "1 odd name")))
        s.body.withBookmarkLink("intro", "to intro").withBookmarkLink("odd", "to odd")
      })
    )

    expect(findGroups(rtf, "bkmkstart").map(literalText)).toEqual(["intro", "bk_1_odd_name"])
    expect(findGroups(rtf, "bkmkend").map(literalText)).toEqual(["intro", "bk_1_odd_name"])
    expect(findGroups(rtf, "fldinst").map((group) => literalText(group).trim())).toEqual(['HYPERLINK \\l "intro"', 'HYPERLINK \\l "bk_1_odd_name"'])
  })

  it("computes cell edges from the column grid only, so that rows with different borders line up", () => {
    const rtf = rtfOf(
      section((s) =>
        s.body.withTable((t) => {
          t.column(0, inch(1)).column(1, inch(2))
          t.withRow((r) => {
            r.newCell()
              .border("all", { width: pt(3) })
              .withText("a")
            r.newCell()
              .border("right", { width: pt(6) })
              .withText("b")
          })
          t.withRow((r) => {
            r.newCell().withText("c")
            r.newCell().withText("d")
          })
        })
      )
    )
    const edges = rows(rtf).map((row) => controlWords(row).filter((word) => word.startsWith("\\cellx")))

    expect(edges).toEqual([
      ["\\cellx1440", "\\cellx4320"],
      ["\\cellx1440", "\\cellx4320"],
    ])
  })

  it("offsets the cell edges by the table left indent (\\trleft)", () => {
    const rtf = rtfOf(
      section((s) =>
        s.body.withTable((t) => {
          t.leftIndent(pt(10)).column(0, inch(1)).column(1, inch(1))
          t.withRow((r) => {
            r.newCell().withText("a")
            r.newCell().withText("b")
          })
        })
      )
    )
    const words = controlWords(rows(rtf)[0])

    expect(words).toContain("\\trleft200")
    expect(words.filter((word) => word.startsWith("\\cellx"))).toEqual(["\\cellx1640", "\\cellx3080"])
  })

  it("spans a table without a width from its left indent to its right indent, like docx", () => {
    const rtf = rtfOf(
      section((s) =>
        s.body.withTable((t) => {
          t.leftIndent(pt(10)).rightIndent(pt(20))
          t.withRow((r) => {
            r.newCell().withText("a")
            r.newCell().withText("b")
          })
        })
      )
    )

    // content width 9638 - 200 - 400 = 9038, split in two columns of 4519 starting at the left indent
    expect(controlWords(rows(rtf)[0]).filter((word) => word.startsWith("\\cellx"))).toEqual(["\\cellx4719", "\\cellx9238"])
  })

  it("writes the table cell padding as \\trgaph for readers without cell padding", () => {
    const words = controlWords(
      rows(rtfOf(section((s) => s.body.withTable((t) => t.cellPadding({ left: pt(3), right: pt(3) }).withRow((r) => r.newCell().withText("x"))))))[0]
    )

    expect(words).toContain("\\trgaph60")
  })

  it("writes line spacing rules with the same meaning as docx: at least (default), exact (negative \\sl), multiple (\\slmult1)", () => {
    const spacing = (f: (p: ParagraphBuilder) => ParagraphBuilder) =>
      bodyWords(rtfOf(section((s) => s.body.withParagraph((p) => f(p).withText("x"))))).filter((word) => /^\\sl(mult)?-?\d/.test(word))

    expect(spacing((p) => p.lineSpacing(pt(14)))).toEqual(["\\sl280", "\\slmult0"])
    expect(spacing((p) => p.lineSpacing(pt(14)).lineSpacingRule("atLeast"))).toEqual(["\\sl280", "\\slmult0"])
    expect(spacing((p) => p.lineSpacing(pt(14)).lineSpacingRule("exact"))).toEqual(["\\sl-280", "\\slmult0"])
    expect(spacing((p) => p.lineSpacingMultiple(1.5))).toEqual(["\\sl360", "\\slmult1"])
  })

  it("writes picture crop in twips: picture pixels at 96 dpi", () => {
    const pict = onlyGroup(rtfOf(section((s) => s.body.withPicture(PNG_PICTURE, { cropLeft: 2, cropTop: 1 }))), "pict")

    // without a display size, the cropped picture is displayed at its size (scale 100%)
    expect(controlWords(pict)).toEqual(
      expect.arrayContaining([
        "\\picw10",
        "\\pich10",
        "\\picscalex100",
        "\\picscaley100",
        "\\picwgoal150",
        "\\pichgoal150",
        "\\piccropl30",
        "\\piccropt15",
        "\\piccropr0",
        "\\piccropb0",
      ])
    )
  })

  it("scales a cropped picture to its display size, keeping the aspect ratio of the cropped picture like docx", () => {
    const pict = onlyGroup(rtfOf(section((s) => s.body.withPicture(PNG_PICTURE, { displayWidth: pt(20), cropLeft: 5 }))), "pict")

    // half of the picture is cropped: 75 x 150 twips are visible, displayed 400 twips wide and so 800 twips high
    expect(controlWords(pict)).toEqual(expect.arrayContaining(["\\picscalex533", "\\picscaley533", "\\picwgoal150", "\\pichgoal150", "\\piccropl75"]))
  })

  it("writes both goal sides of a picture with one display side, keeping its aspect ratio like docx", () => {
    const pict = onlyGroup(rtfOf(section((s) => s.body.withPicture(PNG_PICTURE, { displayWidth: pt(20) }))), "pict")

    expect(controlWords(pict)).toEqual(expect.arrayContaining(["\\picwgoal400", "\\pichgoal400"]))
  })

  it("writes the line spacing rule of a paragraph style in the stylesheet like in paragraphs", () => {
    const rtf = rtfOf(
      doc((b) => {
        b.withStyle("tight", { type: "paragraph", paragraphFormatting: { lineSpacing: pt(10), lineSpacingRule: "exact" } })
        b.withSection((s) => s.body.withParagraph((p) => p.style("tight").withText("x")))
      })
    )

    expect(controlWords(onlyGroup(rtf, "stylesheet"))).toEqual(expect.arrayContaining(["\\sl-200", "\\slmult0"]))
    expect(bodyWords(rtf)).toEqual(expect.arrayContaining(["\\sl-200", "\\slmult0"]))
  })
})
