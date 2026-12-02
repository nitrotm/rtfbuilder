import { describe, expect, it } from "vitest"

import { inch, pt } from "../../lib"
import { TableBuilder } from "../../lib/builder/table"
import { FIXED_DATE, JPEG_PICTURE, PNG_PICTURE, doc, section, useFixedTime } from "../helpers/fixtures"
import { Docx, attr, childNames, children, el, els, packageProblems, paragraphText, renderDocx } from "../helpers/ooxml"
import { findGroups, renderRtf } from "../helpers/rtf"
import { literalText } from "../rtf/utils"

/** Content width of the default A4 page with 20mm margins, in twips */
const CONTENT_WIDTH = 11906 - 2 * 1134

/** Text of each cell of each row of the first table */
function cellTexts(docx: Docx): string[][] {
  const table = el(docx.xml("word/document.xml"), "w:tbl")

  return children(table, "w:tr").map((tr) => children(tr, "w:tc").map((tc) => paragraphText(tc)))
}

/** Cells of the first row of the first table */
function firstRowCells(docx: Docx): Element[] {
  return children(children(el(docx.xml("word/document.xml"), "w:tbl"), "w:tr")[0], "w:tc")
}

/** The paragraph containing the footnote/endnote with the given id in footnotes.xml/endnotes.xml */
function note(docx: Docx, kind: "footnote" | "endnote", id: string): Element {
  const found = els(docx.xml(`word/${kind}s.xml`), `w:${kind}`).find((n) => attr(n, "w:id") === id)

  if (found === undefined) {
    throw new Error(`No ${kind} with id ${id}`)
  }
  return found
}

describe("ooxml elements", () => {
  useFixedTime()

  describe("tables", () => {
    it("writes rows and cells with an even column grid", () => {
      const docx = renderDocx(
        section((s) =>
          s.body.withTable((t) => {
            t.withRow((r) => {
              r.newCell().withText("a1")
              r.newCell().withText("b1")
            })
            t.withRow((r) => {
              r.newCell().withText("a2")
              r.newCell().withText("b2")
            })
          })
        )
      )
      const table = el(docx.xml("word/document.xml"), "w:tbl")

      expect(cellTexts(docx)).toEqual([
        ["a1", "b1"],
        ["a2", "b2"],
      ])
      expect(els(table, "w:gridCol").map((col) => attr(col, "w:w"))).toEqual([`${CONTENT_WIDTH / 2}`, `${CONTENT_WIDTH / 2}`])
      expect(attr(el(table, "w:tblW"), "w:w")).toBe(`${CONTENT_WIDTH}`)
      expect(attr(el(table, "w:tblLayout"), "w:type")).toBe("fixed")
      expect(packageProblems(docx)).toEqual([])
    })

    it("distributes the remaining width between flexible columns by weight", () => {
      const docx = renderDocx(
        section((s) =>
          s.body.withTable((t) => {
            t.column(0, inch(1))
            t.column(1, undefined, 1)
            t.column(2, undefined, 3)
            t.withRow((r) => {
              r.newCell().withText("fixed")
              r.newCell().withText("one")
              r.newCell().withText("three")
            })
          })
        )
      )
      const remaining = CONTENT_WIDTH - 1440

      expect(els(docx.xml("word/document.xml"), "w:gridCol").map((col) => Number(attr(col, "w:w")))).toEqual([
        1440,
        Math.floor(remaining / 4),
        Math.floor((remaining * 3) / 4),
      ])
    })

    it("uses an explicit table width", () => {
      const docx = renderDocx(
        section((s) =>
          s.body.withTable((t) => {
            t.width(inch(4))
            t.withRow((r) => {
              r.newCell().withText("a")
              r.newCell().withText("b")
            })
          })
        )
      )
      const table = el(docx.xml("word/document.xml"), "w:tbl")

      expect(attr(el(table, "w:tblW"), "w:w")).toBe("5760")
      expect(els(table, "w:gridCol").map((col) => attr(col, "w:w"))).toEqual(["2880", "2880"])
    })

    it("writes table properties", () => {
      const docx = renderDocx(
        doc((b) => {
          b.withColor("blue", { red: 0, green: 0, blue: 255 })
          b.withSection((s) =>
            s.body.withTable((t) => {
              t.center()
                .cellSpacing(pt(2))
                .leftIndent(pt(10))
                .cellPadding({ top: pt(1), left: pt(2), bottom: pt(3), right: pt(4) })
                .border("all", { width: pt(1), colorAlias: "blue" })
              t.withRow((r) => r.newCell().withText("x"))
            })
          )
        })
      )
      const tblPr = el(docx.xml("word/document.xml"), "w:tblPr")
      const margins = el(tblPr, "w:tblCellMar")

      expect(attr(el(tblPr, "w:jc"), "w:val")).toBe("center")
      expect(attr(el(tblPr, "w:tblCellSpacing"), "w:w")).toBe("40")
      expect(attr(el(tblPr, "w:tblInd"), "w:w")).toBe("240")
      expect(childNames(el(tblPr, "w:tblBorders"))).toEqual(["top", "start", "bottom", "end", "insideH", "insideV"])
      expect(attr(el(el(tblPr, "w:tblBorders"), "w:top"), "w:color")).toBe("0000ff")
      expect(childNames(margins).map((name) => attr(el(margins, `w:${name}`), "w:w"))).toEqual(["20", "40", "60", "80"])
    })

    it("writes row properties", () => {
      const docx = renderDocx(
        section((s) =>
          s.body.withTable((t) => {
            t.withHeaderRow((r) => r.newCell().withText("header"))
            t.withRow((r) => r.height(pt(20)).newCell().withText("at least"))
            t.withRow((r) => r.height(pt(-20)).newCell().withText("exact"))
          })
        )
      )
      const rows = children(el(docx.xml("word/document.xml"), "w:tbl"), "w:tr")
      const height = (row: Element) => el(row, "w:trHeight")

      expect(childNames(el(rows[0], "w:trPr"))).toEqual(["tblHeader"])
      expect([attr(height(rows[1]), "w:val"), attr(height(rows[1]), "w:hRule")]).toEqual(["400", "atLeast"])
      expect([attr(height(rows[2]), "w:val"), attr(height(rows[2]), "w:hRule")]).toEqual(["400", "exact"])
    })

    it("merges cells horizontally with gridSpan", () => {
      const docx = renderDocx(
        section((s) =>
          s.body.withTable((t) => {
            t.withRow((r) => {
              r.newCell().hspan("first").withText("merged")
              r.newCell().hspan("next")
              r.newCell().withText("single")
            })
            t.withRow((r) => {
              r.newCell().withText("a")
              r.newCell().withText("b")
              r.newCell().withText("c")
            })
          })
        )
      )
      const cells = firstRowCells(docx)

      expect(cellTexts(docx)).toEqual([
        ["merged", "single"],
        ["a", "b", "c"],
      ])
      expect(attr(el(cells[0], "w:gridSpan"), "w:val")).toBe("2")
      expect(els(cells[1], "w:gridSpan")).toHaveLength(0)
    })

    it("merges cells vertically with vMerge", () => {
      const docx = renderDocx(
        section((s) =>
          s.body.withTable((t) => {
            t.withRow((r) => {
              r.newCell().vspan("first").withText("merged")
              r.newCell().withText("b1")
            })
            t.withRow((r) => {
              r.newCell().vspan("next")
              r.newCell().withText("b2")
            })
          })
        )
      )
      const rows = children(el(docx.xml("word/document.xml"), "w:tbl"), "w:tr")

      expect(attr(el(children(rows[0], "w:tc")[0], "w:vMerge"), "w:val")).toBe("restart")
      expect(attr(el(children(rows[1], "w:tc")[0], "w:vMerge"), "w:val")).toBe("continue")
      expect(els(children(rows[0], "w:tc")[1], "w:vMerge")).toHaveLength(0)
    })

    it("writes cell properties", () => {
      const docx = renderDocx(
        doc((b) => {
          b.withColor("blue", { red: 0, green: 0, blue: 255 })
          b.withColor("green", { red: 0, green: 255, blue: 0 })
          b.withSection((s) =>
            s.body.withTable((t) => {
              t.withRow((r) => {
                r.backgroundColor("green")
                r.newCell()
                  .border("all")
                  .backgroundColor("blue")
                  .padding({ top: pt(1), left: pt(2) })
                  .middle()
                  .withText("styled")
                r.newCell().withText("row background")
              })
            })
          )
        })
      )
      const [styled, plain] = firstRowCells(docx)
      const tcPr = el(styled, "w:tcPr")

      expect(childNames(tcPr)).toEqual(["tcW", "tcBorders", "shd", "tcMar", "vAlign"])
      expect(childNames(el(tcPr, "w:tcBorders"))).toEqual(["top", "start", "bottom", "end"])
      expect(attr(el(tcPr, "w:shd"), "w:fill")).toBe("0000ff")
      expect(childNames(el(tcPr, "w:tcMar"))).toEqual(["top", "start"])
      expect(attr(el(tcPr, "w:vAlign"), "w:val")).toBe("center")
      expect(attr(el(plain, "w:shd"), "w:fill")).toBe("00ff00")
    })

    it("applies table borders to the outer cells", () => {
      const docx = renderDocx(
        section((s) =>
          s.body.withTable((t) => {
            t.border("top").border("bottom")
            t.withRow((r) => {
              r.newCell().withText("a1")
              r.newCell().withText("b1")
            })
            t.withRow((r) => {
              r.newCell().withText("a2")
              r.newCell().withText("b2")
            })
          })
        )
      )
      const rows = children(el(docx.xml("word/document.xml"), "w:tbl"), "w:tr")
      const borders = (row: number, cell: number) => {
        const tcBorders = els(children(rows[row], "w:tc")[cell], "w:tcBorders")[0]

        return tcBorders ? childNames(tcBorders) : []
      }

      expect([borders(0, 0), borders(0, 1)]).toEqual([["top"], ["top"]])
      expect([borders(1, 0), borders(1, 1)]).toEqual([["bottom"], ["bottom"]])
    })

    it("pads short rows with empty cells", () => {
      const docx = renderDocx(
        section((s) =>
          s.body.withTable((t) => {
            t.withRow((r) => {
              r.newCell().withText("a")
              r.newCell().withText("b")
            })
            t.withRow((r) => r.newCell().withText("only"))
          })
        )
      )

      expect(cellTexts(docx)).toEqual([
        ["a", "b"],
        ["only", ""],
      ])
      for (const tc of els(docx.xml("word/document.xml"), "w:tc")) {
        expect(children(tc, "w:p").length, "every cell needs a paragraph").toBeGreaterThan(0)
      }
    })

    it("writes lists inside cells", () => {
      const docx = renderDocx(
        section((s) => s.body.withTable((t) => t.withRow((r) => r.withCell((c) => c.withList((l) => l.withItem((i) => i.withText("in cell")))))))
      )
      const p = els(el(docx.xml("word/document.xml"), "w:tc"), "w:p")[0]

      expect(paragraphText(p)).toBe("in cell")
      expect(els(p, "w:numPr")).toHaveLength(1)
    })
  })

  describe("nested tables", () => {
    it("writes a nested table in its cell, as wide as the cell without its padding, followed by a paragraph", () => {
      const docx = renderDocx(
        section((s) =>
          s.body.withTable((t) => {
            t.cellPadding({ left: pt(5), right: pt(5) })
            t.withRow((r) => {
              r.newCell().withText("a")
              r.newCell().withTable((n) => n.withRow((nr) => nr.newCell().withText("n1")))
            })
          })
        )
      )
      const outer = el(docx.xml("word/document.xml"), "w:tbl")
      const cell = els(outer, "w:tc")[1]
      const inner = el(cell, "w:tbl")

      expect(childNames(cell)).toEqual(["tcPr", "tbl", "p"])
      expect(attr(el(inner, "w:tblW"), "w:w")).toBe("4619")
      expect(attr(el(inner, "w:gridCol"), "w:w")).toBe("4619")
      expect(packageProblems(docx)).toEqual([])
    })
  })

  describe("table layout", () => {
    it("writes the width of each cell from the columns it covers, or its own width, and its text direction", () => {
      const docx = renderDocx(
        section((s) =>
          s.body.withTable((t) =>
            t
              .column(0, pt(100))
              .column(1, pt(100))
              .column(2, pt(100))
              .withRow((r) => {
                r.newCell().width(pt(60)).textDirection("btlr").withText("a")
                r.newCell().hspan("first").textDirection("tbrl").valign("center").withText("b")
                r.newCell().hspan("next")
              })
          )
        )
      )
      const table = el(docx.xml("word/document.xml"), "w:tbl")
      const cells = els(table, "w:tc")

      expect(attr(el(table, "w:tblLayout"), "w:type")).toBe("fixed")
      expect(cells.map((tc) => [attr(el(tc, "w:tcW"), "w:type"), attr(el(tc, "w:tcW"), "w:w")])).toEqual([
        ["dxa", "1200"],
        ["dxa", "4000"],
      ])
      expect(cells.map((tc) => attr(el(tc, "w:textDirection"), "w:val"))).toEqual(["btLr", "tbRl"])
      expect(childNames(el(cells[1], "w:tcPr"))).toEqual(["tcW", "gridSpan", "textDirection", "vAlign"])
    })

    it("writes the auto layout with an automatic table width, unless the table has a width", () => {
      const tblPr = (f: (t: TableBuilder) => void) =>
        el(renderDocx(section((s) => s.body.withTable((t) => f(t.withRow((r) => r.newCell().withText("a")))))).xml("word/document.xml"), "w:tblPr")
      const auto = tblPr((t) => t.layout("auto"))
      const sized = tblPr((t) => t.layout("auto").width(pt(200)))

      expect(attr(el(auto, "w:tblLayout"), "w:type")).toBe("autofit")
      expect([attr(el(auto, "w:tblW"), "w:type"), attr(el(auto, "w:tblW"), "w:w")]).toEqual(["auto", "0"])
      expect([attr(el(sized, "w:tblW"), "w:type"), attr(el(sized, "w:tblW"), "w:w")]).toEqual(["dxa", "4000"])
    })
  })

  describe("captions", () => {
    it("writes the caption and description of a table after its cell margins", () => {
      const docx = renderDocx(
        section((s) =>
          s.body.withTable((t) =>
            t
              .caption("Sales")
              .description("By month")
              .withRow((r) => r.newCell().withText("x"))
          )
        )
      )
      const tblPr = el(docx.xml("word/document.xml"), "w:tblPr")

      expect(childNames(tblPr).slice(-3)).toEqual(["tblCellMar", "tblCaption", "tblDescription"])
      expect([attr(el(tblPr, "w:tblCaption"), "w:val"), attr(el(tblPr, "w:tblDescription"), "w:val")]).toEqual(["Sales", "By month"])
    })

    it("writes caption paragraphs above or below their table in the caption style", () => {
      const docx = renderDocx(
        section((s) => {
          s.body.withTable((t) => t.withCaptionParagraph("Sales").withRow((r) => r.newCell().withText("a")))
          s.body.withTable((t) =>
            t.withCaptionParagraph("Costs", { position: "below", label: "Tab.", numbered: false }).withRow((r) => r.newCell().withText("b"))
          )
        })
      )
      const body = el(docx.xml("word/document.xml"), "w:body")

      expect(childNames(body).slice(0, 4)).toEqual(["p", "tbl", "tbl", "p"])
      expect(children(body, "w:p").map((p) => [attr(el(p, "w:pStyle"), "w:val"), paragraphText(p)])).toEqual([
        ["caption", "Table 1: Sales"],
        ["caption", "Costs"],
      ])
    })
  })

  describe("pictures", () => {
    it("writes an inline drawing sized in EMU", () => {
      const docx = renderDocx(section((s) => s.body.withPicture(PNG_PICTURE, { displayWidth: inch(1), displayHeight: pt(36) }).closeParagraph()))
      const document = docx.xml("word/document.xml")
      const extent = el(document, "wp:extent")
      const ext = el(document, "a:ext")

      expect(els(el(document, "w:r"), "w:drawing")).toHaveLength(1)
      expect([extent.getAttribute("cx"), extent.getAttribute("cy")]).toEqual(["914400", "457200"])
      expect([ext.getAttribute("cx"), ext.getAttribute("cy")]).toEqual(["914400", "457200"])
    })

    it("writes the alternative text and title of a picture", () => {
      const docx = renderDocx(
        section((s) => s.body.withPicture(PNG_PICTURE, { altText: "A <red> square", title: "Logo" }).withPicture(JPEG_PICTURE).closeParagraph())
      )
      const document = docx.xml("word/document.xml")
      const props = [...els(document, "wp:docPr"), ...els(document, "pic:cNvPr")].map((e) => [e.getAttribute("descr"), e.getAttribute("title")])

      expect(props).toEqual([
        ["A <red> square", "Logo"],
        ["", ""],
        ["A <red> square", "Logo"],
        ["", ""],
      ])
    })

    it("embeds an svg picture with its fallback, and other formats with their extension and content type", () => {
      const svg = { format: "svg" as const, data: new Uint8Array([60, 115, 118, 103]), width: 10, height: 10, fallback: PNG_PICTURE }
      const emf = { format: "emf" as const, data: new Uint8Array([1]), width: 10, height: 10 }
      const gif = { format: "gif" as const, data: new Uint8Array([71, 73, 70]), width: 10, height: 10, fallback: PNG_PICTURE }
      const docx = renderDocx(section((s) => s.body.withPicture(svg).withPicture(emf).withPicture(gif).closeParagraph()))
      const rels = docx.relationships("word/document.xml")
      const blips = els(docx.xml("word/document.xml"), "a:blip")
      const svgBlip = el(blips[0], "a:ext").firstChild as Element
      const types = Object.fromEntries(
        els(docx.xml("[Content_Types].xml"), "ct:Default").map((e) => [e.getAttribute("Extension"), e.getAttribute("ContentType")])
      )

      expect(docx.files[`word/${rels.get(attr(blips[0], "r:embed")!)!.target}`]).toEqual(PNG_PICTURE.data)
      expect(el(blips[0], "a:ext").getAttribute("uri")).toBe("{96DAC541-7B7A-43D3-8B79-37D633B846F1}")
      expect(svgBlip.localName).toBe("svgBlip")
      expect(docx.files[`word/${rels.get(svgBlip.getAttribute("r:embed")!)!.target}`]).toEqual(svg.data)
      expect(blips.slice(1).map((blip) => rels.get(attr(blip, "r:embed")!)!.target)).toEqual(["media/image2.emf", "media/image3.gif"])
      expect(types).toMatchObject({ svg: "image/svg+xml", emf: "image/x-emf", gif: "image/gif" })
      expect(types.wmf).toBeUndefined()
      expect(packageProblems(docx)).toEqual([])
    })

    it("writes floating pictures as anchored drawings with their position and wrapping", () => {
      const docx = renderDocx(
        section((s) =>
          s.body
            .withPicture(PNG_PICTURE, { displayWidth: pt(50), altText: "logo", float: { align: "right", distance: { left: pt(6) } } })
            .withPicture(PNG_PICTURE, { float: { x: pt(10), y: pt(-5), horizontalRelativeTo: "page", verticalRelativeTo: "margin", wrap: "behind" } })
            .withPicture(PNG_PICTURE, { float: { wrap: "topAndBottom" } })
            .closeParagraph()
        )
      )
      const anchors = els(docx.xml("word/document.xml"), "wp:anchor")
      const position = (anchor: Element, name: string) => {
        const node = el(anchor, name)

        return [node.getAttribute("relativeFrom"), (node.firstChild as Element).localName, node.textContent]
      }

      expect(els(docx.xml("word/document.xml"), "wp:inline")).toHaveLength(0)
      expect(childNames(anchors[0])).toEqual([
        "simplePos",
        "positionH",
        "positionV",
        "extent",
        "effectExtent",
        "wrapSquare",
        "docPr",
        "cNvGraphicFramePr",
        "graphic",
      ])
      expect(["distL", "distT", "behindDoc", "layoutInCell"].map((name) => anchors[0].getAttribute(name))).toEqual(["76200", "0", "false", "true"])
      expect(position(anchors[0], "wp:positionH")).toEqual(["column", "align", "right"])
      expect(position(anchors[1], "wp:positionH")).toEqual(["page", "posOffset", "127000"])
      expect(position(anchors[1], "wp:positionV")).toEqual(["margin", "posOffset", "-63500"])
      expect([anchors[1].getAttribute("behindDoc"), childNames(anchors[1])[5], childNames(anchors[2])[5]]).toEqual(["true", "wrapNone", "wrapTopAndBottom"])
      expect(el(anchors[0], "wp:docPr").getAttribute("descr")).toBe("logo")
    })

    it("embeds the picture through an image relationship", () => {
      const docx = renderDocx(section((s) => s.body.withPicture(JPEG_PICTURE, { displayWidth: inch(1), displayHeight: inch(1) }).closeParagraph()))
      const blip = el(docx.xml("word/document.xml"), "a:blip")
      const rel = docx.relationships("word/document.xml").get(attr(blip, "r:embed")!)

      expect(rel?.type).toBe("http://schemas.openxmlformats.org/officeDocument/2006/relationships/image")
      expect(docx.files[`word/${rel!.target}`]).toEqual(JPEG_PICTURE.data)
    })

    it("writes no crop by default", () => {
      const docx = renderDocx(section((s) => s.body.withPicture(PNG_PICTURE, { displayWidth: inch(1), displayHeight: inch(1) }).closeParagraph()))
      const srcRect = el(docx.xml("word/document.xml"), "a:srcRect")

      expect(["l", "r", "t", "b"].map((side) => srcRect.getAttribute(side))).toEqual(["0", "0", "0", "0"])
    })
  })

  describe("footnotes and endnotes", () => {
    it("writes notes of several paragraphs, with the note mark in the first one", () => {
      const docx = renderDocx(
        section((s) =>
          s.body.withParagraph((p) =>
            p.withChunk((c) =>
              c
                .text("a")
                .withFootnote((f) => f.withText("one").withParagraph((np) => np.withText("two")))
                .withEndnote((f) => f.withText("end one").withParagraph((np) => np.withText("end two")))
            )
          )
        )
      )
      const footnote = note(docx, "footnote", "2")
      const endnote = note(docx, "endnote", "2")

      expect(children(footnote, "w:p").map(paragraphText)).toEqual(["one", "two"])
      expect(children(footnote, "w:p").map((p) => els(p, "w:footnoteRef").length)).toEqual([1, 0])
      expect(children(endnote, "w:p").map(paragraphText)).toEqual(["end one", "end two"])
      expect(children(endnote, "w:p").map((p) => els(p, "w:endnoteRef").length)).toEqual([1, 0])
      expect(packageProblems(docx)).toEqual([])
    })

    it("writes separators and numbers footnotes from 2", () => {
      const docx = renderDocx(
        section((s) => s.body.withText("a").withFootnote("1", "first note").withText(" b").withFootnote("2", "second note").closeParagraph())
      )
      const references = els(docx.xml("word/document.xml"), "w:footnoteReference")
      const notes = els(docx.xml("word/footnotes.xml"), "w:footnote")

      expect(references.map((ref) => attr(ref, "w:id"))).toEqual(["2", "3"])
      expect(notes.map((n) => [attr(n, "w:id"), attr(n, "w:type")])).toEqual([
        ["0", "separator"],
        ["1", "continuationSeparator"],
        ["2", null],
        ["3", null],
      ])
      expect(paragraphText(note(docx, "footnote", "2"))).toBe("first note")
      expect(paragraphText(note(docx, "footnote", "3"))).toBe("second note")
    })

    it("writes the reference mark as superscript and the note mark in the note", () => {
      const docx = renderDocx(section((s) => s.body.withText("a").withFootnote("1", "note").closeParagraph()))
      const reference = el(docx.xml("word/document.xml"), "w:footnoteReference")
      const runProperties = el(reference.parentNode as Element, "w:rPr")
      const body = el(note(docx, "footnote", "2"), "w:p")

      expect(attr(el(runProperties, "w:vertAlign"), "w:val")).toBe("superscript")
      expect(attr(reference, "w:customMarkFollows")).toBe("false")
      expect(els(body, "w:footnoteRef")).toHaveLength(1)
      expect(els(body, "w:tab")).toHaveLength(1)
    })

    it("writes endnotes separately from footnotes", () => {
      const docx = renderDocx(section((s) => s.body.withText("a").withFootnote("1", "foot").withEndnote("i", "end").closeParagraph()))

      expect(els(docx.xml("word/document.xml"), "w:endnoteReference").map((ref) => attr(ref, "w:id"))).toEqual(["2"])
      expect(els(docx.xml("word/document.xml"), "w:footnoteReference").map((ref) => attr(ref, "w:id"))).toEqual(["2"])
      expect(paragraphText(note(docx, "endnote", "2"))).toBe("end")
      expect(paragraphText(note(docx, "footnote", "2"))).toBe("foot")
      expect(els(docx.xml("word/endnotes.xml"), "w:endnote").map((n) => attr(n, "w:type"))).toEqual(["separator", "continuationSeparator", null])
    })

    it("writes the endnote mark in the endnote", () => {
      const docx = renderDocx(section((s) => s.body.withText("a").withEndnote("i", "end").closeParagraph()))
      const body = el(note(docx, "endnote", "2"), "w:p")

      expect(els(body, "w:endnoteRef")).toHaveLength(1)
      expect(els(body, "w:footnoteRef")).toHaveLength(0)
    })

    it("writes custom marks after the reference", () => {
      const docx = renderDocx(
        section((s) =>
          s.body.withParagraph((p) =>
            p.withChunk((c) => {
              c.text("a")
              c.withFootnote((f) => f.customMark("*").withText("starred"))
            })
          )
        )
      )
      const reference = el(docx.xml("word/document.xml"), "w:footnoteReference")

      expect(attr(reference, "w:customMarkFollows")).toBe("true")
      expect(paragraphText(reference.parentNode as Element)).toBe("*")
    })
  })

  describe("comments", () => {
    it("writes the comment with its author, initials and date", () => {
      const date = new Date("2023-03-04T05:06:07Z")
      const docx = renderDocx(
        section((s) =>
          s.body.withParagraph((p) => {
            p.withText("before ")
            p.withChunk((c) => {
              c.text("commented")
              c.comment.author("Ann Lee").timestamp(date).withText("remark")
            })
          })
        )
      )
      const comment = el(docx.xml("word/comments.xml"), "w:comment")

      expect([attr(comment, "w:id"), attr(comment, "w:author"), attr(comment, "w:initials"), attr(comment, "w:date")]).toEqual([
        "1",
        "Ann Lee",
        "AL",
        date.toISOString(),
      ])
      expect(paragraphText(comment)).toBe("remark")
    })

    it("defaults the comment author and date to the document", () => {
      const docx = renderDocx(
        section((s) =>
          s.body.withParagraph((p) =>
            p.withChunk((c) => {
              c.text("commented")
              c.comment.withText("remark")
            })
          )
        )
      )
      const comment = el(docx.xml("word/comments.xml"), "w:comment")

      expect([attr(comment, "w:author"), attr(comment, "w:initials"), attr(comment, "w:date")]).toEqual(["Unknown", "U", FIXED_DATE.toISOString()])
    })

    it("marks the commented range in the document", () => {
      const docx = renderDocx(
        section((s) =>
          s.body.withParagraph((p) => {
            p.withText("before ")
            p.withChunk((c) => {
              c.text("commented text")
              c.comment.withText("remark")
            })
          })
        )
      )
      const p = el(docx.xml("word/document.xml"), "w:p")
      const names = childNames(p).filter((name) => name !== "pPr")

      expect(names).toEqual(["r", "commentRangeStart", "r", "commentRangeEnd", "r"])
      expect(paragraphText(children(p, "w:r")[1])).toBe("commented text")
      expect(attr(el(p, "w:commentReference"), "w:id")).toBe(attr(el(p, "w:commentRangeStart"), "w:id"))
      expect(attr(el(p, "w:commentRangeEnd"), "w:id")).toBe(attr(el(p, "w:commentRangeStart"), "w:id"))
    })

    it("highlights only the first word when requested", () => {
      const docx = renderDocx(
        section((s) =>
          s.body.withParagraph((p) =>
            p.withChunk((c) => {
              c.text("first rest of text")
              c.comment.highlight("firstWord").withText("remark")
            })
          )
        )
      )
      const p = el(docx.xml("word/document.xml"), "w:p")
      const nodes = Array.from(p.childNodes).filter((n): n is Element => n.nodeType === 1 && (n as Element).localName !== "pPr")
      const start = nodes.findIndex((n) => n.localName === "commentRangeStart")
      const end = nodes.findIndex((n) => n.localName === "commentRangeEnd")

      expect(nodes.slice(start + 1, end).map((n) => paragraphText(n))).toEqual(["first"])
      expect(paragraphText(p)).toBe("first rest of text")
    })

    it("numbers multiple comments", () => {
      const docx = renderDocx(
        section((s) =>
          s.body.withParagraph((p) => {
            p.withChunk((c) => {
              c.text("one")
              c.comment.withText("first")
            })
            p.withChunk((c) => {
              c.text("two")
              c.comment.withText("second")
            })
          })
        )
      )

      expect(els(docx.xml("word/comments.xml"), "w:comment").map((c) => [attr(c, "w:id"), paragraphText(c)])).toEqual([
        ["1", "first"],
        ["2", "second"],
      ])
      expect(els(docx.xml("word/document.xml"), "w:commentReference").map((ref) => attr(ref, "w:id"))).toEqual(["1", "2"])
    })
  })

  describe("links and bookmarks", () => {
    it("writes bookmarks and internal links", () => {
      const docx = renderDocx(
        section((s) => {
          s.body.withHeading("Target", 1, "target")
          s.body.withBookmarkLink("target", "go to target").closeParagraph()
        })
      )
      const document = docx.xml("word/document.xml")
      const start = el(document, "w:bookmarkStart")
      const hyperlink = el(document, "w:hyperlink")

      expect(attr(start, "w:name")).toBe("target")
      expect(attr(el(document, "w:bookmarkEnd"), "w:id")).toBe(attr(start, "w:id"))
      expect(paragraphText(start.parentNode as Element)).toBe("Target")
      expect(attr(hyperlink, "w:anchor")).toBe("target")
      expect(paragraphText(hyperlink)).toBe("go to target")
    })

    it("uses the bookmark name in anchors", () => {
      const docx = renderDocx(
        doc((b) => {
          b.withBookmark("alias", "Visible_Name")
          b.withSection((s) => {
            s.body.withParagraph((p) => p.withChunk((c) => c.text("target").bookmark("other")))
            s.body.withBookmarkLink("alias", "link").closeParagraph()
          })
        })
      )

      expect(attr(el(docx.xml("word/document.xml"), "w:hyperlink"), "w:anchor")).toBe("Visible_Name")
    })

    it("writes external and email links", () => {
      const docx = renderDocx(
        section((s) => {
          s.body.withExternalLink("https://example.com/path", "web").closeParagraph()
          s.body.withParagraph((p) => p.withChunk((c) => c.emailLink("a@b.c", "Hi there", "a&b").text("mail")))
        })
      )
      const rels = docx.relationships("word/document.xml")
      const targets = els(docx.xml("word/document.xml"), "w:hyperlink").map((h) => [paragraphText(h), rels.get(attr(h, "r:id")!)?.target])

      expect(targets).toEqual([
        ["web", "https://example.com/path"],
        ["mail", "mailto:a@b.c?subject=Hi%20there&body=a%26b"],
      ])
    })
  })

  describe("numbering.xml", () => {
    it("writes one abstract numbering and one instance per list", () => {
      const docx = renderDocx(
        section((s) => {
          s.body.withList((l) => l.withItem((i) => i.withText("bullet")))
          s.body.withList((l) => l.simple("decimal", 3).withItem((i) => i.withText("number")))
        })
      )
      const numbering = docx.xml("word/numbering.xml")
      const abstracts = els(numbering, "w:abstractNum")
      const nums = els(numbering, "w:num")
      const numIds = ["bullet", "number"].map((text) => {
        const p = els(docx.xml("word/document.xml"), "w:p").find((p) => paragraphText(p) === text)!

        return attr(el(p, "w:numId"), "w:val")
      })

      expect(abstracts.map((a) => children(a, "w:lvl").length)).toEqual([9, 3])
      expect(nums.map((n) => [attr(n, "w:numId"), attr(el(n, "w:abstractNumId"), "w:val")])).toEqual([
        ["1", "1"],
        ["2", "2"],
      ])
      expect(numIds).toEqual(["1", "2"])
    })

    it("writes number formats, level text templates and bullet fonts", () => {
      const docx = renderDocx(
        doc((b) => {
          b.withFont("symbol", { name: "Symbol", family: "tech" })
          b.withSection((s) =>
            s.body.withList((l) =>
              l
                .levels(
                  { format: "upperRoman" },
                  { format: "lowerLetter", text: "%1.%2)" },
                  { format: "bullet", bullet: { char: "\uf0b7", fontAlias: "symbol" } },
                  { format: "none" }
                )
                .withItem((i) => i.withText("x"))
            )
          )
        })
      )
      const lvls = children(els(docx.xml("word/numbering.xml"), "w:abstractNum")[0], "w:lvl")

      expect(lvls.map((lvl) => [attr(el(lvl, "w:numFmt"), "w:val"), children(lvl, "w:lvlText")[0] ? attr(el(lvl, "w:lvlText"), "w:val") : null])).toEqual([
        ["upperRoman", "%1."],
        ["lowerLetter", "%1.%2)"],
        ["bullet", "\uf0b7"],
        ["none", null],
      ])
      expect(childNames(lvls[2]).slice(-2)).toEqual(["pPr", "rPr"])
      expect(["w:ascii", "w:hAnsi", "w:cs", "w:hint"].map((name) => attr(el(lvls[2], "w:rFonts"), name))).toEqual(["Symbol", "Symbol", "Symbol", "default"])
      expect(children(lvls[0], "w:rPr")).toHaveLength(0)
    })

    it("indents list items by the first line indent of their level", () => {
      const docx = renderDocx(
        section((s) => s.body.withList((l) => l.levels({ format: "decimal", firstLineIndent: pt(-30) }).withItem((i) => i.withText("x"))))
      )
      const p = els(docx.xml("word/document.xml"), "w:p").find((p) => paragraphText(p) === "x")!

      expect(attr(el(p, "w:ind"), "w:hanging")).toBe("600")
    })

    it("writes the level formats and texts", () => {
      const docx = renderDocx(
        section((s) => {
          s.body.withList((l) => l.withItem((i) => i.withText("bullet")))
          s.body.withList((l) => l.simple("decimal", 2).withItem((i) => i.withText("number")))
        })
      )
      const [bullets, numbers] = els(docx.xml("word/numbering.xml"), "w:abstractNum")
      const levels = (abstract: Element) => children(abstract, "w:lvl").map((lvl) => [attr(el(lvl, "w:numFmt"), "w:val"), attr(el(lvl, "w:lvlText"), "w:val")])

      expect(levels(bullets).slice(0, 5)).toEqual([
        ["bullet", "•"],
        ["bullet", "◦"],
        ["bullet", "▪"],
        ["bullet", "▫"],
        ["bullet", "•"],
      ])
      expect(levels(numbers)).toEqual([
        ["decimal", "%1."],
        ["decimal", "%2."],
      ])
    })

    it("writes the start value and indentation of levels", () => {
      const docx = renderDocx(
        section((s) =>
          s.body.withList((l) =>
            l.levels({ format: "decimal", startAt: 5, leftIndent: inch(1), firstLineIndent: inch(-0.25) }).withItem((i) => i.withText("five"))
          )
        )
      )
      const lvl = el(docx.xml("word/numbering.xml"), "w:lvl")
      const ind = el(lvl, "w:ind")

      expect(attr(el(lvl, "w:start"), "w:val")).toBe("5")
      expect([attr(ind, "w:start"), attr(ind, "w:hanging")]).toEqual(["1440", "360"])
    })
  })

  describe("regressions", () => {
    it("writes bookmark names valid for Word, the same as in rtf", () => {
      const builder = section((s) => {
        s.body.withParagraph((p) => p.withChunk((c) => c.text("a").bookmark("a", "1 Über uns")))
        s.body.withParagraph((p) => p.withChunk((c) => c.text("b").bookmark("b", "Uber-uns")))
        s.body.withParagraph((p) => p.withChunk((c) => c.text("c").bookmark("c", "z".repeat(50))))
        s.body.withBookmarkLink("a", "to a").withBookmarkLink("b", "to b").withBookmarkLink("c", "to c")
      })
      const docx = renderDocx(builder)
      const rtf = renderRtf(builder)
      const names = els(docx.xml("word/document.xml"), "w:bookmarkStart").map((b) => attr(b, "w:name"))

      expect(names).toEqual(["bk_1_Uber_uns", "Uber_uns", "z".repeat(40)])
      expect(els(docx.xml("word/document.xml"), "w:hyperlink").map((h) => attr(h, "w:anchor"))).toEqual(names)
      expect(findGroups(rtf, "bkmkstart").map(literalText)).toEqual(names)
    })

    it("writes the sum of the column widths as the table width, so that it matches the grid", () => {
      const docx = renderDocx(
        section((s) =>
          s.body.withTable((t) => {
            t.column(0, inch(1)).column(1, inch(2))
            t.withRow((r) => {
              r.newCell().withText("a")
              r.newCell().withText("b")
            })
          })
        )
      )
      const table = el(docx.xml("word/document.xml"), "w:tbl")

      expect(els(table, "w:gridCol").map((col) => attr(col, "w:w"))).toEqual(["1440", "2880"])
      expect(attr(el(table, "w:tblW"), "w:w")).toBe("4320")
    })

    it("spans a table without a width from its left indent to its right indent, like rtf", () => {
      const docx = renderDocx(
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
      const table = el(docx.xml("word/document.xml"), "w:tbl")
      const width = CONTENT_WIDTH - 200 - 400

      expect(els(table, "w:gridCol").map((col) => Number(attr(col, "w:w")))).toEqual([width / 2, width / 2])
      expect(attr(el(table, "w:tblW"), "w:w")).toBe(`${width}`)
    })

    it("writes picture crop in thousandths of a percent of the picture size, like Word in transitional documents", () => {
      const docx = renderDocx(section((s) => s.body.withPicture(PNG_PICTURE, { displayWidth: inch(1), displayHeight: inch(1), cropLeft: 1 }).closeParagraph()))
      const srcRect = el(docx.xml("word/document.xml"), "a:srcRect")

      expect(srcRect.getAttribute("l")).toBe("10000")
    })

    it("displays a cropped picture without display size at its cropped size in pixels, like rtf", () => {
      const docx = renderDocx(section((s) => s.body.withPicture(PNG_PICTURE, { cropLeft: 2, cropTop: 1 }).closeParagraph()))
      const extent = el(docx.xml("word/document.xml"), "wp:extent")
      const srcRect = el(docx.xml("word/document.xml"), "a:srcRect")

      expect([extent.getAttribute("cx"), extent.getAttribute("cy")]).toEqual([String(8 * 9525), String(9 * 9525)])
      expect([srcRect.getAttribute("l"), srcRect.getAttribute("t")]).toEqual(["20000", "10000"])
    })

    it("keeps the aspect ratio of the cropped picture when only one display side is given", () => {
      const docx = renderDocx(section((s) => s.body.withPicture(PNG_PICTURE, { displayWidth: inch(1), cropLeft: 5 }).closeParagraph()))
      const extent = el(docx.xml("word/document.xml"), "wp:extent")

      expect([extent.getAttribute("cx"), extent.getAttribute("cy")]).toEqual(["914400", "1828800"])
    })

    it("gives each picture a unique drawing object id", () => {
      const docx = renderDocx(
        section((s) =>
          s.body
            .withPicture(PNG_PICTURE, { displayWidth: inch(1), displayHeight: inch(1) })
            .withPicture(JPEG_PICTURE, { displayWidth: inch(1), displayHeight: inch(1) })
            .closeParagraph()
        )
      )
      const ids = els(docx.xml("word/document.xml"), "wp:docPr").map((docPr) => docPr.getAttribute("id"))

      expect(new Set(ids).size).toBe(2)
    })

    it("sizes a picture without display size from its pixel size at 96 dpi", () => {
      const docx = renderDocx(section((s) => s.body.withPicture(PNG_PICTURE).closeParagraph()))
      const extent = el(docx.xml("word/document.xml"), "wp:extent")

      expect(Number(extent.getAttribute("cx"))).toBeGreaterThan(0)
      expect([extent.getAttribute("cx"), extent.getAttribute("cy")]).toEqual([`${PNG_PICTURE.width * 9525}`, `${PNG_PICTURE.height * 9525}`])
    })

    it("keeps the aspect ratio of a picture with only one display dimension", () => {
      const docx = renderDocx(section((s) => s.body.withPicture({ ...PNG_PICTURE, width: 20, height: 10 }, { displayWidth: inch(1) }).closeParagraph()))
      const extent = el(docx.xml("word/document.xml"), "wp:extent")

      expect([extent.getAttribute("cx"), extent.getAttribute("cy")]).toEqual(["914400", "457200"])
    })

    it("writes the footnote of a comment to footnotes.xml", () => {
      const docx = renderDocx(
        section((s) =>
          s.body.withParagraph((p) =>
            p.withChunk((c) => {
              c.text("commented")
              c.comment.withText("remark").withFootnote("1", "note in comment")
            })
          )
        )
      )
      const id = attr(el(docx.xml("word/comments.xml"), "w:footnoteReference"), "w:id")
      const notes = docx.has("word/footnotes.xml") ? els(docx.xml("word/footnotes.xml"), "w:footnote") : []

      expect(notes.map((n) => [attr(n, "w:id"), paragraphText(n)])).toContainEqual([id, "note in comment"])
    })

    it("writes the endnote of a comment to endnotes.xml", () => {
      const docx = renderDocx(
        section((s) =>
          s.body.withParagraph((p) =>
            p.withChunk((c) => {
              c.text("commented")
              c.comment.withText("remark").withEndnote("i", "endnote in comment")
            })
          )
        )
      )
      const id = attr(el(docx.xml("word/comments.xml"), "w:endnoteReference"), "w:id")!

      expect(paragraphText(note(docx, "endnote", id))).toBe("endnote in comment")
      expect(packageProblems(docx)).toEqual([])
    })

    it("writes the custom mark of a footnote in the footnote body", () => {
      const docx = renderDocx(
        section((s) =>
          s.body.withParagraph((p) =>
            p.withChunk((c) => {
              c.text("a")
              c.withFootnote((f) => f.customMark("*").withText("starred"))
            })
          )
        )
      )

      expect(paragraphText(el(note(docx, "footnote", "2"), "w:p"))).toBe("*starred")
    })

    it("merges cells horizontally in a row with fewer cells than columns", () => {
      const builder = section((s) =>
        s.body.withTable((t) => {
          t.column(0).column(1).column(2)
          t.withRow((r) => {
            r.newCell().hspan("first").withText("merged")
            r.newCell().hspan("next")
          })
        })
      )

      expect(() => renderDocx(builder)).not.toThrow()

      const span = (tc: Element) => els(tc, "w:gridSpan").map((g) => attr(g, "w:val"))[0] ?? null

      expect(firstRowCells(renderDocx(builder)).map((tc) => [paragraphText(tc), span(tc)])).toEqual([
        ["merged", "2"],
        ["", null],
      ])
    })

    it("keeps the spans of back-to-back horizontal merges", () => {
      const docx = renderDocx(
        section((s) =>
          s.body.withTable((t) => {
            t.withRow((r) => {
              r.newCell().hspan("first").withText("one")
              r.newCell().hspan("next")
              r.newCell().hspan("first").withText("two")
              r.newCell().hspan("next")
            })
          })
        )
      )

      const span = (tc: Element) => els(tc, "w:gridSpan").map((g) => attr(g, "w:val"))[0] ?? null

      expect(firstRowCells(docx).map((tc) => [paragraphText(tc), span(tc)])).toEqual([
        ["one", "2"],
        ["two", "2"],
      ])
    })

    it("applies the table background color to its cells", () => {
      const docx = renderDocx(
        doc((b) => {
          b.withColor("blue", { red: 0, green: 0, blue: 255 })
          b.withSection((s) =>
            s.body.withTable((t) => {
              t.backgroundColor("blue")
              t.withRow((r) => r.newCell().withText("x"))
            })
          )
        })
      )

      expect(els(el(docx.xml("word/document.xml"), "w:tbl"), "w:shd").map((shd) => attr(shd, "w:fill"))).toContain("0000ff")
    })

    it("puts the right table border on the last grid cell of rows with fewer cells than columns", () => {
      const docx = renderDocx(
        section((s) =>
          s.body.withTable((t) => {
            t.border("right")
            t.column(0).column(1).column(2)
            t.withRow((r) => {
              r.newCell().withText("a")
              r.newCell().withText("b")
            })
          })
        )
      )
      const hasEnd = firstRowCells(docx).map((tc) => els(tc, "w:tcBorders").some((b) => children(b, "w:end").length > 0))

      expect(hasEnd).toEqual([false, false, true])
    })

    it("restarts list levels after the configured 1-based level (0 never restarts)", () => {
      const docx = renderDocx(
        section((s) =>
          s.body.withList((l) =>
            l.levels({ format: "decimal" }, { format: "decimal", restartAfterLevel: 1 }, { format: "decimal", restartAfterLevel: 0 }).withItem((i) => {
              i.withText("one")
              i.withItem((j) => j.withText("one.one"))
            })
          )
        )
      )
      const restarts = children(el(docx.xml("word/numbering.xml"), "w:abstractNum"), "w:lvl").map((level) =>
        els(level, "w:lvlRestart").map((restart) => attr(restart, "w:val"))
      )

      expect(restarts).toEqual([[], ["1"], ["0"]])
    })
  })
})
