import { describe, expect, it } from "vitest"

import { RichTextDocumentBuilder, inch, pt } from "../../lib"
import { JPEG_PICTURE, PNG_PICTURE, doc, section, useFixedTime } from "../helpers/fixtures"
import { attr, el, packageProblems, renderDocx } from "../helpers/ooxml"
import { hasXmllint, xsdProblems } from "../helpers/xsd"

const SIZE = { displayWidth: inch(1), displayHeight: inch(1) }

/** A document exercising most features in two sections */
function richDocument(): RichTextDocumentBuilder {
  return doc((b) => {
    b.info({ title: "Rich" })
    b.pageSetup({ facingPages: true, footnoteNumbering: "lowerRoman" })
    b.withColor("blue", { red: 0, green: 0, blue: 255 })
    b.withFont("sans", { name: "Arial", family: "swiss", pitch: "variable" })
    b.withStyle("quote", {
      type: "paragraph",
      name: "Quote",
      baseStyleAlias: "default",
      paragraphFormatting: { leftIndent: inch(1), align: "justify", spaceAfter: pt(6) },
      characterFormatting: { italic: true, fontAlias: "sans", colorAlias: "blue", fontSize: pt(11) },
    })
    b.withStyle("strong", { type: "character", name: "Strong", characterFormatting: { bold: true } })
    b.withSection((s) => {
      s.titlePage()
      s.header.withText("Header ", { special: "pageNumber" }, " / ", { special: "totalPages" }).withPicture(PNG_PICTURE, SIZE).closeParagraph()
      s.firstHeader.withText("First header").closeParagraph()
      s.evenHeader.withText("Even header").closeParagraph()
      s.footer.withText("Footer").withPicture(JPEG_PICTURE, SIZE).closeParagraph()
      s.firstFooter.withText("First footer").closeParagraph()
      s.evenFooter.withText("Even footer").closeParagraph()
      s.body.withTitle("Title", "top")
      s.body.withHeading("Heading", 1, "h1")
      s.body
        .withText(
          "plain ",
          { bold: true },
          "bold ",
          { italic: true, underline: "double" },
          "italic ",
          { strikethrough: true, colorAlias: "blue" },
          "strike ",
          { flags: ["superscript"] },
          "sup",
          {},
          " ",
          { styleAlias: "strong" },
          "styled",
          {},
          " tab",
          { special: "tab" },
          "x",
          { special: "lineBreak" },
          "nbsp",
          { special: "nonBreakingSpace" },
          "-",
          { special: "nonBreakingHyphen" },
          "soft",
          { special: "optionalHyphen" },
          "end ",
          { special: "date" }
        )
        .closeParagraph()
      s.body.withParagraph((p) =>
        p
          .style("quote")
          .center()
          .spaceBefore(pt(6))
          .lineSpacing(pt(14))
          .indent(inch(0.25), inch(0.5), inch(0.5))
          .border("all")
          .backgroundColor("blue")
          .flags("keepNext", "contextualSpacing")
          .withText("quote")
      )
      s.body.withText("note").withFootnote("1", "footnote text").withText(" and").withEndnote("i", "endnote text").closeParagraph()
      s.body.withParagraph((p) =>
        p.withChunk((c) => {
          c.text("commented words here")
          c.comment.author("Ann").withText("comment ").withPicture(PNG_PICTURE, SIZE)
        })
      )
      s.body.withParagraph((p) =>
        p.withChunk((c) => {
          c.text("first word")
          c.comment.highlight("firstWord").withText("second comment")
        })
      )
      s.body.withBookmarkLink("h1", "link to heading").withText(" ").withExternalLink("https://example.com", "web").closeParagraph()
      s.body.withPicture(PNG_PICTURE, SIZE).withPicture(JPEG_PICTURE, SIZE).closeParagraph()
      s.body.withList((l) => {
        l.withItem((i) => {
          i.withText("one")
          i.withItem((j) => j.withText("nested"))
        })
        l.withItem((i) => i.withText("two"))
      })
      s.body.withList((l) => l.simple("decimal").withItem((i) => i.withText("numbered")))
      s.body.withTable((t) => {
        t.center()
          .cellPadding({ left: pt(4), right: pt(4) })
          .border("all")
          .cellSpacing(pt(1))
        t.column(0, inch(1))
        t.column(1)
        t.column(2, undefined, 2)
        t.withHeaderRow((r) => {
          r.newCell().withText("A")
          r.newCell().withText("B")
          r.newCell().withText("C")
        })
        t.withRow((r) => {
          r.height(pt(20)).backgroundColor("blue")
          r.newCell().hspan("first").vspan("first").withText("merged")
          r.newCell().hspan("next")
          r.newCell()
            .border("all")
            .padding({ top: pt(2) })
            .bottom()
            .withText("c")
        })
        t.withRow((r) => {
          r.newCell().vspan("next")
          r.newCell().withText("b")
          r.newCell().withList((l) => l.withItem((i) => i.withText("in cell")))
        })
      })
    })
    b.withSection((s) => {
      s.with({ sectionBreak: "oddPage", lineBetweenColumns: true, pageNumberFormat: "upperRoman", pageNumberRestart: true, pageNumberStart: 2 })
      s.landscape()
      s.header.withText("Section 2 header").closeParagraph()
      s.body.withText("one column").closeParagraph()
    })
    b.withSection((s) => {
      s.with({ sectionBreak: "none" }).columns(2).columnSpacing(inch(0.5))
      s.body.withText("column one").closeParagraph()
      s.body.columnBreak()
      s.body.withText("column two").closeParagraph()
    })
  })
}

describe.skipIf(!hasXmllint)("ooxml schema validation", () => {
  useFixedTime()

  it("validates a document exercising most features", () => {
    const docx = renderDocx(richDocument())

    expect(packageProblems(docx)).toEqual([])
    expect(xsdProblems(docx)).toEqual([])
  })

  it("validates an empty builder", () => {
    expect(xsdProblems(renderDocx(doc()))).toEqual([])
  })

  it("validates an empty section", () => {
    expect(xsdProblems(renderDocx(section(() => {})))).toEqual([])
  })

  it("validates every paragraph flag but keepLines", () => {
    const docx = renderDocx(
      section((s) =>
        s.body.withParagraph((p) =>
          p.flags("keepNext", "pageBreakBefore", "noWidowControl", "suppressLineNumbers", "suppressHyphenation", "contextualSpacing").withText("x")
        )
      )
    )

    expect(xsdProblems(docx)).toEqual([])
  })

  it("validates text effects, positions and highlights", () => {
    const docx = renderDocx(
      doc((b) => {
        b.withStyle("marked", { type: "character", characterFormatting: { highlight: "yellow", position: pt(2), flags: ["shadow"] } })
        b.withSection((s) => s.body.withText({ flags: ["outline", "emboss"], position: pt(-1), highlight: "lightGray" }, "a", { styleAlias: "marked" }, "b"))
      })
    )

    expect(xsdProblems(docx)).toEqual([])
  })

  it("validates positioned frames in paragraphs and styles", () => {
    const docx = renderDocx(
      doc((b) => {
        b.withStyle("sidebar", {
          type: "paragraph",
          paragraphFormatting: { frame: { width: pt(100), x: "right", horizontalAnchor: "margin", wrap: "around" } },
        })
        b.withSection((s) => {
          s.body.withParagraph((p) => p.style("sidebar").withText("a"))
          s.body.withParagraph((p) => p.frame({ height: pt(20), heightRule: "exact", x: pt(-5), y: "inline", wrap: "none", distance: pt(3) }).withText("b"))
          s.body.withParagraph((p) => p.frame({ y: "bottom", verticalAnchor: "page", x: "inside", horizontalAnchor: "page" }).withText("c"))
        })
      })
    )

    expect(xsdProblems(docx)).toEqual([])
  })

  it("validates custom tab stops in paragraphs and styles", () => {
    const docx = renderDocx(
      doc((b) => {
        b.withStyle("footer", { type: "paragraph", paragraphFormatting: { tabs: [{ position: pt(100), align: "center" }] } })
        b.withSection((s) => {
          s.footer.withParagraph((p) => p.style("footer").tabStop(pt(400), { align: "right", leader: "heavy" }).withText("a", { special: "tab" }, "b"))
          s.body.withParagraph((p) => p.tabStop(pt(50), { leader: "hyphen" }).tabStop(pt(80), { align: "decimal", leader: "underscore" }).withText("x"))
        })
      })
    )

    expect(xsdProblems(docx)).toEqual([])
  })

  it("validates notes of several paragraphs", () => {
    const docx = renderDocx(
      section((s) =>
        s.body.withParagraph((p) =>
          p.withChunk((c) =>
            c
              .text("a")
              .withFootnote((f) => f.withText("one").withParagraph((np) => np.withText("two")))
              .withEndnote((f) =>
                f
                  .customMark("*")
                  .withText("end")
                  .withParagraph((np) => np.withText("more"))
              )
          )
        )
      )
    )

    expect(xsdProblems(docx)).toEqual([])
  })

  it("validates languages and right-to-left text", () => {
    const docx = renderDocx(
      doc((b) => {
        b.language("fr-CH", { eastAsia: "ja-JP", complex: "ar-SA" })
        b.withFont("arabic", { name: "Arial", family: "swiss" })
        b.withSection((s) => {
          s.body.withParagraph((p) => p.rtl().right().withText({ rtl: true, complexFontAlias: "arabic", complexLanguage: "ar-SA", bold: true }, "rtl"))
          s.body.withText({ eastAsianFontAlias: "arabic", eastAsianLanguage: "zh-CN", language: "de" }, "x")
        })
      })
    )

    expect(xsdProblems(docx)).toEqual([])
  })

  it("validates nested tables", () => {
    const docx = renderDocx(
      section((s) =>
        s.body.withTable((t) =>
          t.withRow((r) => {
            r.newCell().withTable((n) => n.withRow((nr) => nr.newCell().withTable((d) => d.withRow((dr) => dr.newCell().withText("deep")))))
            r.newCell().withText("b")
          })
        )
      )
    )

    expect(xsdProblems(docx)).toEqual([])
  })

  it("validates table layouts, cell widths and text directions", () => {
    const docx = renderDocx(
      section((s) => {
        s.body.withTable((t) =>
          t.layout("auto").withRow((r) => {
            r.newCell().width(pt(50)).textDirection("btlr").withText("a")
            r.newCell().textDirection("tbrl").withText("b")
            r.newCell().textDirection("lrtb").withText("c")
          })
        )
        s.body.withTable((t) =>
          t
            .layout("auto")
            .width(pt(200))
            .withRow((r) => r.newCell().withText("d"))
        )
      })
    )

    expect(xsdProblems(docx)).toEqual([])
  })

  it("validates picture alternative texts, table captions and caption paragraphs", () => {
    const docx = renderDocx(
      section((s) => {
        s.body.withTable((t) =>
          t
            .caption("Sales")
            .description("Sales by month")
            .withCaptionParagraph("Sales")
            .withRow((r) => r.newCell().withCaption("Figure", "In a cell"))
        )
        s.body.withPicture(PNG_PICTURE, { ...SIZE, altText: "A square", title: "Logo" }).closeParagraph()
        s.body.withCaption("Figure", "Logo", { bookmark: "logo" })
      })
    )

    expect(xsdProblems(docx)).toEqual([])
  })

  it("validates custom properties and document variables", () => {
    const docx = renderDocx(
      doc((b) => {
        b.withVariable("client", "ACME & Co").withVariable("project", "X")
        b.withProperty("Text", "a")
          .withProperty("Integer", -3)
          .withProperty("Real", 1.5)
          .withProperty("Flag", true)
          .withProperty("Due", new Date(Date.UTC(2024, 0, 15)))
        b.withSection((s) => s.body.withText({ special: "docProperty", name: "Text" }, { special: "docVariable", name: "client" }))
      })
    )

    expect(docx.parts).toContain("docProps/custom.xml")
    expect(xsdProblems(docx)).toEqual([])
  })

  it("validates general fields and tables of contents", () => {
    const docx = renderDocx(
      doc((b) => {
        b.withVariable("v", "value")
        b.withSection((s) => {
          s.footer.withText({ special: "sectionPages" }, { special: "seq", name: "Footer" })
          s.body.withTableOfContents({ title: "Contents", levels: [1, 9] })
          s.body.withTableOfContents({ hyperlinks: false })
          s.body.withHeading("One", 1, "one")
          s.body.withText(
            { special: "ref", bookmark: "one" },
            { special: "pageRef", bookmark: "one" },
            { special: "docVariable", name: "v" },
            { field: "AUTHOR" }
          )
          s.body.withHeading("Nine", 9)
        })
      })
    )

    expect(xsdProblems(docx)).toEqual([])
  })

  it("validates headings of every level and outline levels", () => {
    const docx = renderDocx(
      section((s) => {
        for (const level of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9] as const) {
          s.body.withHeading(`Heading ${level}`, level)
        }
        s.body.withParagraph((p) => p.right().outlineLevel(8).withText("x"))
      })
    )

    expect(xsdProblems(docx)).toEqual([])
  })

  it("validates every character formatting", () => {
    const docx = renderDocx(
      doc((b) => {
        b.withColor("yellow", { red: 255, green: 255, blue: 0 })
        b.withSection((s) =>
          s.body
            .withText(
              {
                bold: true,
                italic: true,
                flags: ["allCaps", "smallCaps", "noProof", "hidden", "subscript"],
                strikethrough: "double",
                characterSpacing: pt(1),
                kerning: pt(8),
                fontSize: pt(10),
                underline: "wave",
                highlightColorAlias: "yellow",
                horizontalScaling: 1.5,
              },
              "x",
              { underline: "dotted" },
              "y",
              { underline: "dash" },
              "z"
            )
            .closeParagraph()
        )
      })
    )

    expect(xsdProblems(docx)).toEqual([])
  })

  it("validates every border style", () => {
    const docx = renderDocx(
      section((s) => {
        for (const style of ["single", "double", "dotted", "dashed", "triple", "wave", "none"] as const) {
          s.body.withParagraph((p) => p.border("all", { style, width: pt(1) }).withText(style))
        }
        s.body.withTable((t) => {
          t.border("all", { style: "double" })
          t.withRow((r) => r.newCell().border("all", { style: "dotted" }).withText("x"))
        })
      })
    )

    expect(xsdProblems(docx)).toEqual([])
  })

  it("validates view, typography and footnote settings", () => {
    const docx = renderDocx(
      doc((b) =>
        b
          .viewSettings({ viewKind: "masterDocument", viewZoomKind: "textWidth", viewScale: 120 })
          .typography({ autoHyphenation: true, consecutiveHyphens: 2, hyphenationHotZone: pt(18), hyphenateCaps: false })
          .pageSetup({ facingPages: true, marginMirror: true, footnotePosition: "document", footnoteRestart: "page", endnoteNumbering: "upperRoman" })
      )
    )

    expect(xsdProblems(docx)).toEqual([])
  })

  it("validates list level formats and custom footnote marks", () => {
    const docx = renderDocx(
      section((s) => {
        s.body.withList((l) => l.levels({ format: "none" }, { format: "decimal", justification: "center", startAt: 3 }).withItem((i) => i.withText("x")))
        s.body.withParagraph((p) =>
          p.withChunk((c) => {
            c.text("a")
            c.withFootnote((f) => f.customMark("*").withText("note"))
          })
        )
      })
    )

    expect(xsdProblems(docx)).toEqual([])
  })

  it("validates number formats, level text templates and bullet fonts", () => {
    const docx = renderDocx(
      doc((b) => {
        b.withFont("symbol", { name: "Symbol", family: "tech" })
        b.withSection((s) =>
          s.body.withList((l) =>
            l
              .levels(
                { format: "lowerRoman" },
                { format: "upperLetter", text: "%1.%2." },
                { format: "bullet", bullet: { char: "\uf0b7", fontAlias: "symbol" } },
                { format: "upperRoman" },
                { format: "lowerLetter" }
              )
              .withItem((i) => i.withText("x"))
          )
        )
      })
    )

    expect(xsdProblems(docx)).toEqual([])
  })

  it("validates svg, metafile and gif pictures", () => {
    const svg = { format: "svg" as const, data: new Uint8Array([60]), width: 10, height: 10, fallback: PNG_PICTURE }
    const docx = renderDocx(
      section((s) =>
        s.body
          .withPicture(svg, { ...SIZE, altText: "vector" })
          .withPicture({ format: "wmf", data: new Uint8Array([1]), width: 10, height: 10 })
          .withPicture({ ...svg, format: "gif" })
          .closeParagraph()
      )
    )

    expect(xsdProblems(docx)).toEqual([])
  })

  it("validates floating pictures", () => {
    const docx = renderDocx(
      section((s) => {
        s.header.withPicture(PNG_PICTURE, { ...SIZE, float: { align: "center", horizontalRelativeTo: "page", wrap: "none" } }).closeParagraph()
        s.body
          .withPicture(PNG_PICTURE, { ...SIZE, altText: "logo", float: { align: "right", distance: pt(6) } })
          .withPicture(PNG_PICTURE, { float: { x: pt(10), y: pt(-5), verticalRelativeTo: "page", wrap: "behind", distance: { top: pt(2) } } })
          .withPicture(PNG_PICTURE, { float: { wrap: "topAndBottom" } })
          .closeParagraph()
      })
    )

    expect(xsdProblems(docx)).toEqual([])
  })

  it("validates cropped pictures", () => {
    const docx = renderDocx(section((s) => s.body.withPicture(PNG_PICTURE, { ...SIZE, cropLeft: 2, cropRight: 1, cropTop: 3, cropBottom: 4 }).closeParagraph()))

    expect(xsdProblems(docx)).toEqual([])
  })

  describe("regressions", () => {
    it("writes keepNext before keepLines", () => {
      const docx = renderDocx(section((s) => s.body.withParagraph((p) => p.flags("keepNext", "keepLines").withText("x"))))

      expect(xsdProblems(docx)).toEqual([])
    })

    it("writes section vertical alignment as w:vAlign", () => {
      const docx = renderDocx(section((s) => s.middle().body.withText("x").closeParagraph()))

      expect(xsdProblems(docx)).toEqual([])
      expect(attr(el(docx.xml("word/document.xml"), "w:vAlign"), "w:val")).toBe("center")
    })

    it("writes page borders, line numbering and columns of different widths in schema order", () => {
      const docx = renderDocx(
        section((s) =>
          s
            .columns([pt(100), pt(200), pt(100)])
            .lineNumbering({ countBy: 1, start: 1, restart: "page" })
            .pageBorder("all", { style: "double", width: pt(1), spacing: pt(4) }, "text")
            .with({ pageNumberFormat: "decimal", valign: "center" })
            .body.withText("x")
            .closeParagraph()
        )
      )

      expect(xsdProblems(docx)).toEqual([])
    })

    it("writes page numbering before the columns of a section", () => {
      const docx = renderDocx(section((s) => s.columns(2).with({ pageNumberFormat: "decimal" }).body.withText("x").closeParagraph()))

      expect(xsdProblems(docx)).toEqual([])
    })

    it("writes chicago footnote numbering as the chicago format", () => {
      const docx = renderDocx(doc((b) => b.pageSetup({ footnoteNumbering: "chicago" })))

      expect(xsdProblems(docx)).toEqual([])
    })

    it("leaves section styles out of styles.xml (WordprocessingML has no section styles)", () => {
      const docx = renderDocx(doc((b) => b.withStyle("sec", { type: "section", name: "Section" })))

      expect(xsdProblems(docx)).toEqual([])
    })

    it("maps the decor, tech and nil font families to valid OOXML families", () => {
      const docx = renderDocx(
        doc((b) => {
          b.withFont("decor", { name: "Fancy", family: "decor" })
          b.withFont("tech", { name: "Symbols", family: "tech" })
          b.withFont("nil", { name: "Unknown", family: "nil" })
        })
      )

      expect(xsdProblems(docx)).toEqual([])
    })

    it("writes the font alternate name before the family", () => {
      const docx = renderDocx(doc((b) => b.withFont("sans", { name: "Arial", family: "swiss", falt: "Helvetica" })))

      expect(xsdProblems(docx)).toEqual([])
    })

    it("writes complete style definitions in schema order", () => {
      const docx = renderDocx(
        doc((b) => {
          b.withColor("tint", { red: 200, green: 220, blue: 255 })
          b.withStyle("full", {
            type: "paragraph",
            paragraphFormatting: {
              flags: ["keepNext", "keepLines", "pageBreakBefore", "noWidowControl", "suppressLineNumbers", "suppressHyphenation", "contextualSpacing"],
              borders: { top: { width: pt(1) }, left: { width: pt(1) }, bottom: { width: pt(1) }, right: { width: pt(1) } },
              backgroundColorAlias: "tint",
              spaceBefore: pt(6),
              spaceAfter: pt(6),
              lineSpacing: 360,
              lineSpacingRule: "auto",
              leftIndent: pt(10),
              firstLineIndent: pt(10),
              rightIndent: pt(10),
              align: "justify",
            },
            characterFormatting: {
              bold: true,
              italic: true,
              flags: ["allCaps", "hidden", "noProof", "subscript"],
              kerning: pt(8),
              horizontalScaling: 1.5,
              language: 1033,
            },
          })
          b.withStyle("strong", {
            type: "character",
            characterFormatting: { bold: true, highlightColorAlias: "tint", underline: "wave", strikethrough: "double" },
          })
          b.withSection((s) => s.body.withParagraph((p) => p.style("full").withChunk((c) => c.style("strong").text("x"))))
        })
      )

      expect(xsdProblems(docx)).toEqual([])
    })

    it("writes valid languages, unsplittable rows, suppressed endnotes, complex fields and restarted list numbering", () => {
      const docx = renderDocx(
        doc((b) => {
          let alias = ""

          b.withSection((s) => {
            s.middle().with({ suppressEndnotes: true }).body.withText({ language: 1036, bold: true }, "fr ", { special: "date", format: "d MMMM" })
            s.body.closeParagraph()
            s.body.withTable((t) => t.withRow((r) => r.flags("keepTogether").height(pt(20)).newCell().withText("row")))
            s.body.withList((l) => {
              alias = l.listAlias
              l.restartEachSection().withItem((i) => i.withText("one"))
            })
          })
          b.withSection((s) => s.titlePage().body.withParagraph((p) => p.with({ listAlias: alias, listItem: true, listLevel: 0 }).withText("two")))
        })
      )

      expect(xsdProblems(docx)).toEqual([])
    })
  })
})
