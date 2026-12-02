import { describe, expect, it } from "vitest"

import { RTFCharacterFormatting, RTFSectionFormatting, inch, mm, pt } from "../../lib"
import { RTFSpecialContent } from "../../lib/builder/base"
import { doc, section, useFixedTime } from "../helpers/fixtures"
import { Docx, attr, childNames, children, el, els, packageProblems, paragraphText, renderDocx } from "../helpers/ooxml"

/** The run whose text is exactly `text` */
function run(docx: Docx, text: string, part = "word/document.xml"): Element {
  const found = els(docx.xml(part), "w:r").find((r) => paragraphText(r) === text)

  if (found === undefined) {
    throw new Error(`No run with text ${JSON.stringify(text)}`)
  }
  return found
}

/** The paragraph whose text is exactly `text` */
function paragraph(docx: Docx, text: string, part = "word/document.xml"): Element {
  const found = els(docx.xml(part), "w:p").find((p) => paragraphText(p) === text)

  if (found === undefined) {
    throw new Error(`No paragraph with text ${JSON.stringify(text)}`)
  }
  return found
}

/** Run properties every run inherits from the default paragraph style (font and size) */
const INHERITED = ["rFonts", "sz", "szCs"]

/** Child element names of the run properties of the run with text `text`, without the inherited defaults */
function runProperties(docx: Docx, text: string): string[] {
  const rPr = children(run(docx, text), "w:rPr")[0]

  return rPr ? childNames(rPr).filter((name) => !INHERITED.includes(name)) : []
}

/** Run properties element of the run with text `text` */
function rPr(docx: Docx, text: string): Element {
  return children(run(docx, text), "w:rPr")[0]
}

/** Paragraph properties element of the paragraph with text `text` */
function pPr(docx: Docx, text: string): Element {
  return children(paragraph(docx, text), "w:pPr")[0]
}

/** Single-paragraph document from `withText` items */
function textDoc(...items: (string | RTFSpecialContent | Partial<RTFCharacterFormatting>)[]): Docx {
  return renderDocx(
    doc((b) => {
      b.withColor("red", { red: 255, green: 0, blue: 0 })
      b.withColor("yellow", { red: 255, green: 255, blue: 0 })
      b.withFont("mono", { name: "Courier New", family: "modern", pitch: "fixed" })
      b.withSection((s) => s.body.withText(...items).closeParagraph())
    })
  )
}

/** Complex fields of a part, in document order: instruction text, cached result and the runs of each field */
function complexFields(docx: Docx, part = "word/document.xml"): { instruction: string; result: string; runs: Element[] }[] {
  const fields: { instruction: string; result: string; runs: Element[] }[] = []
  let current: { instruction: string; result: string; runs: Element[] } | undefined
  let inResult = false

  for (const r of els(docx.xml(part), "w:r")) {
    const fldChar = children(r, "w:fldChar")[0]
    const type = fldChar ? attr(fldChar, "w:fldCharType") : null

    if (type === "begin") {
      current = { instruction: "", result: "", runs: [] }
      inResult = false
    }
    if (current === undefined) {
      continue
    }
    current.runs.push(r)
    if (type === "separate") {
      inResult = true
    } else if (type === "end") {
      fields.push(current)
      current = undefined
    } else if (inResult) {
      current.result += paragraphText(r)
    } else {
      current.instruction += children(r, "w:instrText")
        .map((instrText) => instrText.textContent)
        .join("")
    }
  }
  return fields
}

/** Main document `w:sectPr` of the last section */
function lastSectPr(docx: Docx): Element {
  return children(el(docx.xml("word/document.xml"), "w:body"), "w:sectPr")[0]
}

describe("ooxml document.xml", () => {
  useFixedTime()

  describe("runs", () => {
    it("writes plain text in w:t elements", () => {
      const docx = renderDocx(section((s) => s.body.withText("Hello world").closeParagraph()))

      expect(docx.paragraphs()).toEqual(["Hello world"])
      expect(runProperties(docx, "Hello world")).toEqual([])
      expect(packageProblems(docx)).toEqual([])
    })

    it("writes text effects, the position, the highlight and the shading in Word's order", () => {
      const docx = renderDocx(
        doc((b) => {
          b.withColor("grey", { red: 200, green: 200, blue: 200 })
          b.withSection((s) =>
            s.body.withText(
              {
                flags: ["outline", "shadow", "emboss"],
                strikethrough: true,
                kerning: pt(8),
                position: pt(-3),
                highlight: "darkCyan",
                underline: true,
                highlightColorAlias: "grey",
              },
              "effects",
              { flags: ["imprint"], position: pt(2) },
              "imprint"
            )
          )
        })
      )

      expect(runProperties(docx, "effects")).toEqual(["strike", "outline", "shadow", "emboss", "kern", "position", "highlight", "u", "shd"])
      expect(attr(el(rPr(docx, "effects"), "w:position"), "w:val")).toBe("-6")
      expect(attr(el(rPr(docx, "effects"), "w:highlight"), "w:val")).toBe("darkCyan")
      expect(attr(el(rPr(docx, "effects"), "w:shd"), "w:fill")).toBe("c8c8c8")
      expect(runProperties(docx, "imprint")).toEqual(["imprint", "position"])
    })

    it("escapes XML special characters in text", () => {
      const docx = renderDocx(section((s) => s.body.withText(`a < b & c > "d" 'e'`).closeParagraph()))

      expect(docx.paragraphs()).toEqual([`a < b & c > "d" 'e'`])
    })

    it("keeps non-ASCII text as is", () => {
      const docx = renderDocx(section((s) => s.body.withText("héllo – ünïcödé 日本 😀").closeParagraph()))

      expect(docx.paragraphs()).toEqual(["héllo – ünïcödé 日本 😀"])
    })

    it("preserves leading and trailing spaces", () => {
      const docx = renderDocx(section((s) => s.body.withText(" padded ", { bold: true }, "bold").closeParagraph()))
      const t = el(run(docx, " padded "), "w:t")

      expect(t.getAttribute("xml:space")).toBe("preserve")
      expect(el(run(docx, "bold"), "w:t").hasAttribute("xml:space")).toBe(false)
    })

    it("maps character formatting to run properties", () => {
      const docx = textDoc(
        { bold: true },
        "bold",
        { italic: true },
        "italic",
        { underline: true },
        "underline",
        { underline: "double" },
        "double underline",
        { strikethrough: true },
        "strike",
        { strikethrough: "double" },
        "double strike",
        { colorAlias: "red" },
        "red",
        { highlightColorAlias: "yellow" },
        "highlight",
        { fontSize: pt(14) },
        "size",
        { fontAlias: "mono" },
        "mono",
        { characterSpacing: pt(1) },
        "spacing",
        { kerning: pt(8) },
        "kerning",
        { horizontalScaling: 1.5 },
        "scaling"
      )

      expect(runProperties(docx, "bold")).toEqual(["b"])
      expect(runProperties(docx, "italic")).toEqual(["i"])
      expect(attr(el(rPr(docx, "underline"), "w:u"), "w:val")).toBe("single")
      expect(attr(el(rPr(docx, "double underline"), "w:u"), "w:val")).toBe("double")
      expect(runProperties(docx, "strike")).toEqual(["strike"])
      expect(runProperties(docx, "double strike")).toEqual(["dstrike"])
      expect(attr(el(rPr(docx, "red"), "w:color"), "w:val")).toBe("ff0000")
      expect(attr(el(rPr(docx, "highlight"), "w:shd"), "w:fill")).toBe("ffff00")
      expect(attr(el(rPr(docx, "size"), "w:sz"), "w:val")).toBe("28")
      expect(attr(el(rPr(docx, "size"), "w:szCs"), "w:val")).toBe("28")
      expect(attr(el(rPr(docx, "mono"), "w:rFonts"), "w:ascii")).toBe("Courier New")
      expect(attr(el(rPr(docx, "mono"), "w:rFonts"), "w:hAnsi")).toBe("Courier New")
      expect(attr(el(rPr(docx, "spacing"), "w:spacing"), "w:val")).toBe("20")
      expect(attr(el(rPr(docx, "kerning"), "w:kern"), "w:val")).toBe("16")
      expect(attr(el(rPr(docx, "scaling"), "w:w"), "w:val")).toBe("150%")
    })

    it("maps character flags to run properties", () => {
      const docx = textDoc(
        { flags: ["allCaps"] },
        "caps",
        { flags: ["smallCaps"] },
        "small caps",
        { flags: ["hidden"] },
        "hidden",
        { flags: ["noProof"] },
        "no proof",
        { flags: ["superscript"] },
        "super",
        { flags: ["subscript"] },
        "sub"
      )

      expect(runProperties(docx, "caps")).toEqual(["caps"])
      expect(runProperties(docx, "small caps")).toEqual(["smallCaps"])
      expect(runProperties(docx, "hidden")).toEqual(["vanish"])
      expect(runProperties(docx, "no proof")).toEqual(["noProof"])
      expect(attr(el(rPr(docx, "super"), "w:vertAlign"), "w:val")).toBe("superscript")
      expect(attr(el(rPr(docx, "sub"), "w:vertAlign"), "w:val")).toBe("subscript")
    })

    it("references character styles with w:rStyle", () => {
      const docx = renderDocx(
        doc((b) => {
          b.withStyle("emphasis", { type: "character", name: "Emphasis", characterFormatting: { italic: true } })
          b.withSection((s) => s.body.withText({ styleAlias: "emphasis" }, "styled").closeParagraph())
        })
      )

      expect(attr(el(rPr(docx, "styled"), "w:rStyle"), "w:val")).toBe("emphasis")
      expect(runProperties(docx, "styled")).toContain("i")
    })

    it("writes special content", () => {
      const docx = renderDocx(
        section((s) =>
          s.body
            .withText(
              "a",
              { special: "tab" },
              "b",
              { special: "nonBreakingSpace" },
              "c",
              { special: "nonBreakingHyphen" },
              "d",
              { special: "optionalHyphen" },
              "e",
              { special: "lineBreak" },
              "f",
              { special: "pageBreak" },
              "g"
            )
            .closeParagraph()
        )
      )
      const document = docx.xml("word/document.xml")

      expect(els(document, "w:tab")).toHaveLength(1)
      expect(els(document, "w:noBreakHyphen")).toHaveLength(1)
      expect(els(document, "w:softHyphen")).toHaveLength(1)
      expect(els(document, "w:br").map((br) => attr(br, "w:type"))).toEqual([null, "page"])
      expect(docx.paragraphs()).toEqual(["ab cdefg"])
    })

    it("writes page number, total pages and date fields", () => {
      const docx = renderDocx(
        section((s) =>
          s.body
            .withText({ special: "pageNumber" }, " / ", { special: "totalPages" }, " ", { special: "date" })
            .closeParagraph()
            .withParagraph((p) => p.withChunk((c) => c.special("date")))
        )
      )
      const fields = complexFields(docx)

      expect(fields.map((f) => f.instruction.trim())).toEqual(["PAGE", "NUMPAGES", 'DATE \\@ "dd.MM.yyyy"', 'DATE \\@ "dd.MM.yyyy"'])
      expect(fields.map((f) => f.result)).toEqual(["1", "1", "15.01.2024", "15.01.2024"])
      expect(els(docx.xml("word/document.xml"), "w:fldSimple")).toHaveLength(0)
    })
  })

  describe("paragraphs", () => {
    it("references the default paragraph style", () => {
      const docx = renderDocx(section((s) => s.body.withText("text").closeParagraph()))

      expect(attr(el(pPr(docx, "text"), "w:pStyle"), "w:val")).toBe("default")
    })

    it("references custom paragraph styles", () => {
      const docx = renderDocx(
        doc((b) => {
          b.withStyle("quote", { type: "paragraph", name: "Quote", paragraphFormatting: { leftIndent: inch(1) } })
          b.withSection((s) => s.body.withParagraph((p) => p.style("quote").withText("quoted")))
        })
      )

      expect(attr(el(pPr(docx, "quoted"), "w:pStyle"), "w:val")).toBe("quote")
      expect(attr(el(pPr(docx, "quoted"), "w:ind"), "w:start")).toBe("1440")
    })

    it("maps alignment", () => {
      const docx = renderDocx(
        section((s) => {
          s.body.withParagraph((p) => p.left().withText("left"))
          s.body.withParagraph((p) => p.center().withText("center"))
          s.body.withParagraph((p) => p.right().withText("right"))
          s.body.withParagraph((p) => p.justify().withText("justify"))
          s.body.withParagraph((p) => p.distribute().withText("distribute"))
        })
      )
      const jc = (text: string) => attr(el(pPr(docx, text), "w:jc"), "w:val")

      expect(jc("left")).toBe("start")
      expect(jc("center")).toBe("center")
      expect(jc("right")).toBe("end")
      expect(jc("justify")).toBe("both")
      expect(jc("distribute")).toBe("distribute")
    })

    it("maps spacing and indentation", () => {
      const docx = renderDocx(
        section((s) => {
          s.body.withParagraph((p) => p.spaceBefore(pt(6)).spaceAfter(pt(12)).lineSpacing(pt(18)).withText("spacing"))
          s.body.withParagraph((p) => p.lineSpacingMultiple(1.5).withText("auto"))
          s.body.withParagraph((p) => p.leftIndent(inch(1)).firstLineIndent(inch(0.5)).rightIndent(inch(0.25)).withText("indent"))
          s.body.withParagraph((p) => p.leftIndent(inch(1)).firstLineIndent(inch(-0.5)).withText("hanging"))
        })
      )
      const spacing = el(pPr(docx, "spacing"), "w:spacing")
      const indent = el(pPr(docx, "indent"), "w:ind")
      const hanging = el(pPr(docx, "hanging"), "w:ind")

      expect([attr(spacing, "w:before"), attr(spacing, "w:after"), attr(spacing, "w:line"), attr(spacing, "w:lineRule")]).toEqual([
        "120",
        "240",
        "360",
        "atLeast",
      ])
      expect(attr(el(pPr(docx, "auto"), "w:spacing"), "w:lineRule")).toBe("auto")
      expect([attr(indent, "w:start"), attr(indent, "w:firstLine"), attr(indent, "w:end"), attr(indent, "w:hanging")]).toEqual(["1440", "720", "360", null])
      expect([attr(hanging, "w:start"), attr(hanging, "w:hanging"), attr(hanging, "w:firstLine")]).toEqual(["1440", "720", null])
    })

    it("maps borders and background", () => {
      const docx = renderDocx(
        doc((b) => {
          b.withColor("blue", { red: 0, green: 0, blue: 255 })
          b.withSection((s) =>
            s.body.withParagraph((p) =>
              p
                .border("top", { width: pt(1), style: "double", colorAlias: "blue", spacing: pt(4) })
                .border("bottom")
                .backgroundColor("blue")
                .withText("boxed")
            )
          )
        })
      )
      const properties = pPr(docx, "boxed")
      const top = el(properties, "w:top")

      expect(childNames(el(properties, "w:pBdr"))).toEqual(["top", "bottom"])
      expect([attr(top, "w:val"), attr(top, "w:sz"), attr(top, "w:space"), attr(top, "w:color")]).toEqual(["double", "8", "4", "0000ff"])
      expect(attr(el(properties, "w:bottom"), "w:val")).toBe("single")
      expect(attr(el(properties, "w:shd"), "w:fill")).toBe("0000ff")
    })

    it("maps paragraph flags", () => {
      const docx = renderDocx(
        section((s) => {
          s.body.withParagraph((p) => p.flags("keepNext").withText("keep next"))
          s.body.withParagraph((p) => p.flags("keepLines").withText("keep lines"))
          s.body.withParagraph((p) => p.flags("pageBreakBefore").withText("break"))
          s.body.withParagraph((p) => p.flags("noWidowControl").withText("widow"))
          s.body.withParagraph((p) => p.flags("contextualSpacing").withText("contextual"))
          s.body.withParagraph((p) => p.flags("suppressHyphenation").withText("hyphen"))
          s.body.withParagraph((p) => p.flags("suppressLineNumbers").withText("numbers"))
        })
      )
      const names = (text: string) => childNames(pPr(docx, text)).filter((name) => name !== "pStyle")

      expect(names("keep next")).toEqual(["keepNext"])
      expect(names("keep lines")).toEqual(["keepLines"])
      expect(names("break")).toEqual(["pageBreakBefore"])
      expect(names("widow")).toEqual(["widowControl"])
      expect(attr(el(pPr(docx, "widow"), "w:widowControl"), "w:val")).toBe("false")
      expect(names("contextual")).toEqual(["contextualSpacing"])
      expect(names("hyphen")).toEqual(["suppressAutoHyphens"])
      expect(names("numbers")).toEqual(["suppressLineNumbers"])
    })

    it("writes list items with numbering properties", () => {
      const docx = renderDocx(
        section((s) =>
          s.body.withList((l) => {
            l.withItem((i) => {
              i.withText("first")
              i.withItem((j) => j.withText("nested"))
            })
            l.withItem((i) => i.withText("second"))
          })
        )
      )
      const numPr = (text: string) => el(pPr(docx, text), "w:numPr")

      expect(attr(el(numPr("first"), "w:ilvl"), "w:val")).toBe("0")
      expect(attr(el(numPr("nested"), "w:ilvl"), "w:val")).toBe("1")
      expect(attr(el(numPr("second"), "w:numId"), "w:val")).toBe(attr(el(numPr("first"), "w:numId"), "w:val"))
    })

    it("writes column breaks", () => {
      const docx = renderDocx(
        section((s) => {
          s.columns(2)
          s.body.withText("left").closeParagraph()
          s.body.columnBreak()
          s.body.withText("right").closeParagraph()
        })
      )

      expect(els(docx.xml("word/document.xml"), "w:br").map((br) => attr(br, "w:type"))).toEqual(["column"])
    })

    it("writes headings with their formatting", () => {
      const docx = renderDocx(section((s) => s.body.withHeading("Chapter", 1)))

      expect(runProperties(docx, "Chapter")).toEqual(["b"])
      expect(attr(el(rPr(docx, "Chapter"), "w:sz"), "w:val")).toBe("48")
    })
  })

  describe("sections", () => {
    it("writes page borders and line numbering after the margins, and columns of different widths", () => {
      const sectPr = lastSectPr(
        renderDocx(
          section((s) =>
            s
              .columns([pt(100), pt(200)], pt(10))
              .lineBetweenColumns()
              .lineNumbering({ countBy: 5, start: 3, distance: pt(12), restart: "section" })
              .pageBorder("top", { style: "single", width: pt(1), spacing: pt(4) })
              .pageBorder("bottom", { style: "dotted" }, "text")
              .with({ pageNumberFormat: "lowerRoman" })
              .body.withText("x")
              .closeParagraph()
          )
        )
      )
      const borders = el(sectPr, "w:pgBorders")
      const lnNumType = el(sectPr, "w:lnNumType")
      const cols = el(sectPr, "w:cols")

      expect(childNames(sectPr).slice(childNames(sectPr).indexOf("pgMar"))).toEqual(["pgMar", "pgBorders", "lnNumType", "pgNumType", "cols"])
      expect(attr(borders, "w:offsetFrom")).toBe("text")
      expect(childNames(borders)).toEqual(["top", "bottom"])
      expect(["w:val", "w:sz", "w:space"].map((name) => attr(el(borders, "w:top"), name))).toEqual(["single", "8", "4"])
      expect(["w:countBy", "w:start", "w:distance", "w:restart"].map((name) => attr(lnNumType, name))).toEqual(["5", "2", "240", "newSection"])
      expect(["w:num", "w:equalWidth", "w:sep"].map((name) => attr(cols, name))).toEqual(["2", "false", "true"])
      expect(children(cols, "w:col").map((col) => [attr(col, "w:w"), attr(col, "w:space")])).toEqual([
        ["2000", "200"],
        ["4000", null],
      ])
    })

    it("writes the page size and margins of the page setup", () => {
      const sectPr = lastSectPr(renderDocx(section((s) => s.body.withText("x").closeParagraph())))
      const pgSz = el(sectPr, "w:pgSz")
      const pgMar = el(sectPr, "w:pgMar")

      expect([attr(pgSz, "w:w"), attr(pgSz, "w:h"), attr(pgSz, "w:orient")]).toEqual(["11906", "16838", "portrait"])
      expect(["w:top", "w:right", "w:bottom", "w:left", "w:gutter", "w:header", "w:footer"].map((name) => attr(pgMar, name))).toEqual([
        "1134",
        "1134",
        "1134",
        "1134",
        "0",
        "708",
        "708",
      ])
    })

    it("writes section formatting", () => {
      const sectPr = lastSectPr(
        renderDocx(
          section((s) => {
            s.landscape()
              .margin({ top: inch(1) })
              .gutter(mm(5))
              .headerDistance(inch(0.25))
              .footerDistance(inch(0.3))
              .columns(3)
              .columnSpacing(inch(0.5))
            s.body.withText("x").closeParagraph()
          })
        )
      )
      const pgSz = el(sectPr, "w:pgSz")
      const pgMar = el(sectPr, "w:pgMar")
      const cols = el(sectPr, "w:cols")

      expect([attr(pgSz, "w:w"), attr(pgSz, "w:h"), attr(pgSz, "w:orient")]).toEqual(["16838", "11906", "landscape"])
      expect([attr(pgMar, "w:top"), attr(pgMar, "w:left"), attr(pgMar, "w:gutter"), attr(pgMar, "w:header"), attr(pgMar, "w:footer")]).toEqual([
        "1440",
        "1134",
        "283",
        "360",
        "432",
      ])
      expect([attr(cols, "w:num"), attr(cols, "w:space")]).toEqual(["3", "720"])
    })

    it("swaps the paper size only for sections whose orientation differs from the document", () => {
      const docx = renderDocx(
        doc((b) => {
          b.pageSetup({ landscape: true, paperWidth: mm(297), paperHeight: mm(210) })
          b.withSection((s) => s.body.withText("inherits").closeParagraph())
          b.withSection((s) => s.landscape().body.withText("landscape").closeParagraph())
          b.withSection((s) => s.with({ landscape: false }).body.withText("portrait").closeParagraph())
        })
      )
      const pgSz = els(docx.xml("word/document.xml"), "w:pgSz").map((e) => [attr(e, "w:w"), attr(e, "w:h"), attr(e, "w:orient")])

      expect(pgSz).toEqual([
        ["16838", "11906", "landscape"],
        ["16838", "11906", "landscape"],
        ["11906", "16838", "portrait"],
      ])
    })

    it("marks title pages", () => {
      const sectPr = lastSectPr(
        renderDocx(
          section((s) => {
            s.titlePage()
            s.body.withText("x").closeParagraph()
          })
        )
      )

      expect(childNames(sectPr)).toContain("titlePg")
    })

    it("writes page numbering", () => {
      const sectPr = lastSectPr(
        renderDocx(
          section((s) => {
            s.with({ pageNumberFormat: "lowerRoman", pageNumberRestart: true, pageNumberStart: 3 })
            s.body.withText("x").closeParagraph()
          })
        )
      )
      const pgNumType = el(sectPr, "w:pgNumType")

      expect([attr(pgNumType, "w:fmt"), attr(pgNumType, "w:start")]).toEqual(["lowerRoman", "3"])
    })

    it("writes a page numbering restart without a page number format", () => {
      const restartAt = (formatting: Partial<RTFSectionFormatting>) =>
        els(
          lastSectPr(
            renderDocx(
              section((s) => {
                s.with(formatting)
                s.body.withText("x").closeParagraph()
              })
            )
          ),
          "w:pgNumType"
        ).map((pgNumType) => [attr(pgNumType, "w:fmt"), attr(pgNumType, "w:start")])

      expect(restartAt({ pageNumberRestart: true, pageNumberStart: 5 })).toEqual([[null, "5"]])
      expect(restartAt({ pageNumberRestart: true })).toEqual([[null, "1"]])
      expect(restartAt({ pageNumberStart: 5 })).toEqual([])
    })

    it("ends every section but the last with a paragraph holding its properties", () => {
      const docx = renderDocx(
        doc((b) => {
          b.withSection((s) => s.body.withText("one").closeParagraph())
          b.withSection((s) => {
            s.with({ sectionBreak: "oddPage" })
            s.body.withText("two").closeParagraph()
          })
        })
      )
      const body = el(docx.xml("word/document.xml"), "w:body")
      const sectPrs = els(body, "w:sectPr")

      expect(sectPrs).toHaveLength(2)
      expect((sectPrs[0].parentNode as Element).localName).toBe("pPr")
      expect((sectPrs[1].parentNode as Element).localName).toBe("body")
      expect(attr(el(sectPrs[1], "w:type"), "w:val")).toBe("oddPage")
      expect(docx.paragraphs().filter((text) => text.length > 0)).toEqual(["one", "two"])
    })

    it("maps section break types", () => {
      const types = (["column", "nextPage", "evenPage", "oddPage", "none"] as const).map((sectionBreak) => {
        const sectPr = lastSectPr(renderDocx(section((s) => s.with({ sectionBreak }).body.withText("x").closeParagraph())))

        return attr(el(sectPr, "w:type"), "w:val")
      })

      expect(types).toEqual(["nextColumn", "nextPage", "evenPage", "oddPage", "continuous"])
    })
  })

  describe("styles.xml", () => {
    it("writes the document defaults with the default font", () => {
      const styles = renderDocx(doc()).xml("word/styles.xml")
      const defaults = el(styles, "w:docDefaults")

      expect(attr(el(defaults, "w:rFonts"), "w:ascii")).toBe("Times New Roman")
      expect(attr(el(defaults, "w:sz"), "w:val")).toBe("24")
    })

    it("writes the default paragraph style", () => {
      const styles = renderDocx(doc()).xml("word/styles.xml")
      const style = els(styles, "w:style").find((s) => attr(s, "w:styleId") === "default")!

      expect(attr(style, "w:type")).toBe("paragraph")
      expect(attr(el(style, "w:name"), "w:val")).toBe("RTF")
      expect(children(style, "w:basedOn")).toHaveLength(0)
    })

    it("writes custom styles with their formatting", () => {
      const styles = renderDocx(
        doc((b) => {
          b.withColor("red", { red: 255, green: 0, blue: 0 })
          b.withFont("sans", { name: "Arial", family: "swiss" })
          b.withStyle("base", { type: "paragraph", name: "Base", paragraphFormatting: { spaceAfter: pt(6), align: "center" } })
          b.withStyle("derived", {
            type: "paragraph",
            name: "Derived",
            baseStyleAlias: "base",
            nextStyleAlias: "default",
            characterFormatting: { bold: true, italic: true, fontSize: pt(16), colorAlias: "red", fontAlias: "sans", underline: true },
          })
        })
      ).xml("word/styles.xml")
      const byId = (id: string) => els(styles, "w:style").find((s) => attr(s, "w:styleId") === id)!
      const base = byId("base")
      const derived = byId("derived")

      expect(attr(el(base, "w:name"), "w:val")).toBe("Base")
      expect(attr(el(base, "w:spacing"), "w:after")).toBe("120")
      expect(attr(el(base, "w:jc"), "w:val")).toBe("center")
      expect(attr(el(derived, "w:basedOn"), "w:val")).toBe("base")
      expect(attr(el(derived, "w:next"), "w:val")).toBe("default")
      expect(childNames(el(derived, "w:rPr"))).toEqual(["rFonts", "b", "i", "color", "sz", "szCs", "u"])
      expect(attr(el(derived, "w:color"), "w:val")).toBe("ff0000")
      expect(attr(el(derived, "w:rFonts"), "w:ascii")).toBe("Arial")
    })
  })

  describe("languages and right-to-left text", () => {
    it("writes the default languages in the document defaults, the core properties and the theme font languages", () => {
      const docx = renderDocx(doc((b) => b.language("fr-CH", { eastAsia: "ja-JP", complex: "ar-SA" })))
      const lang = el(el(docx.xml("word/styles.xml"), "w:docDefaults"), "w:lang")
      const theme = el(docx.xml("word/settings.xml"), "w:themeFontLang")

      expect(["w:val", "w:eastAsia", "w:bidi"].map((name) => attr(lang, name))).toEqual(["fr-CH", "ja-JP", "ar-SA"])
      expect(["w:val", "w:eastAsia", "w:bidi"].map((name) => attr(theme, name))).toEqual(["fr-CH", "ja-JP", "ar-SA"])
      expect(el(docx.xml("docProps/core.xml"), "dc:language").textContent).toBe("fr-CH")
    })

    it("writes right-to-left paragraphs and runs, and the fonts and languages of each script", () => {
      const docx = renderDocx(
        doc((b) => {
          b.withFont("arabic", { name: "Arial", family: "swiss" })
          b.withFont("jp", { name: "MS Mincho", family: "roman" })
          b.withSection((s) => {
            s.body.withParagraph((p) =>
              p
                .rtl()
                .flags("suppressHyphenation")
                .spaceAfter(pt(3))
                .withText({ rtl: true, complexFontAlias: "arabic", complexLanguage: 1025, bold: true, italic: true }, "rtl")
            )
            s.body.withText({ eastAsianFontAlias: "jp", eastAsianLanguage: "ja-JP", language: 1031 }, "ea")
          })
        })
      )
      const pPr = el(paragraph(docx, "rtl"), "w:pPr")
      const rtl = rPr(docx, "rtl")
      const ea = rPr(docx, "ea")

      expect(childNames(pPr)).toEqual(["pStyle", "suppressAutoHyphens", "bidi", "spacing"])
      expect(childNames(rtl).filter((name) => name !== "sz" && name !== "szCs")).toEqual(["rFonts", "b", "bCs", "i", "iCs", "rtl", "lang"])
      expect(attr(el(rtl, "w:rFonts"), "w:cs")).toBe("Arial")
      expect(attr(el(rtl, "w:lang"), "w:bidi")).toBe("ar-SA")
      expect(["w:eastAsia", "w:val"].map((name) => attr(el(ea, name === "w:val" ? "w:lang" : "w:rFonts"), name))).toEqual(["MS Mincho", "de-DE"])
      expect(attr(el(ea, "w:lang"), "w:eastAsia")).toBe("ja-JP")
    })
  })

  describe("fields and tables of contents", () => {
    it("writes general fields as complex fields with the instruction and cached result of the rtf fields", () => {
      const docx = renderDocx(
        doc((b) => {
          b.withVariable("client", "ACME")
          b.withSection((s) => {
            s.body.withHeading("Intro", 1, "intro")
            s.body.withText(
              { bold: true },
              { special: "seq", name: "Figure" },
              { special: "seq", name: "Figure", format: "upperLetter" },
              { special: "ref", bookmark: "intro" },
              { special: "pageRef", bookmark: "intro" },
              { special: "docVariable", name: "client" },
              { special: "sectionPages" },
              { field: "AUTHOR", result: "me" },
              { special: "ref", bookmark: "nope", result: "dangling" }
            )
          })
        })
      )
      const fields = complexFields(docx)

      expect(fields.map((field) => [field.instruction, field.result])).toEqual([
        [" SEQ Figure \\* ARABIC ", "1"],
        [" SEQ Figure \\* ALPHABETIC ", "B"],
        [" REF intro \\h ", "Intro"],
        [" PAGEREF intro \\h ", "?"],
        [" DOCVARIABLE client ", "ACME"],
        [" SECTIONPAGES ", "1"],
        [" AUTHOR ", "me"],
      ])
      expect(fields.every((field) => field.runs.every((r) => children(el(r, "w:rPr"), "w:b").length === 1))).toBe(true)
      expect(paragraphText(els(docx.xml("word/document.xml"), "w:p")[1]).endsWith("medangling")).toBe(true)
    })

    it("shows custom properties, then the document info, in DOCPROPERTY fields", () => {
      const docx = renderDocx(
        doc((b) => {
          b.info({ title: "Report", author: "Me" })
          b.withProperty("Title", "Custom title")
            .withProperty("Due", new Date(Date.UTC(2024, 0, 15)))
            .withProperty("Count", 3)
          b.withSection((s) =>
            s.body.withText(
              { special: "docProperty", name: "title" },
              { special: "docProperty", name: "Author" },
              { special: "docProperty", name: "Due" },
              { special: "docProperty", name: "Count" },
              { special: "docProperty", name: "Missing" }
            )
          )
        })
      )

      expect(complexFields(docx).map((field) => field.result)).toEqual(["Custom title", "Me", "2024-01-15", "3", ""])
    })

    it("writes a table of contents field over its entries, linked to bookmarks around the headings", () => {
      const docx = renderDocx(
        section((s) => {
          s.body.withTableOfContents({ title: "Contents" })
          s.body.withHeading("One", 1, "one")
          s.body.withHeading("Two", 2)
          s.body.withHeading("Deep", 4)
        })
      )
      const body = el(docx.xml("word/document.xml"), "w:body")
      const paragraphs = children(body, "w:p")
      const entries = paragraphs.slice(1, 3)
      const fields = complexFields(docx)
      const bookmarks = els(body, "w:bookmarkStart").map((b) => [attr(b, "w:id"), attr(b, "w:name")])

      expect(attr(el(paragraphs[0], "w:pStyle"), "w:val")).toBe("TOC Heading")
      expect(entries.map((p) => attr(el(p, "w:pStyle"), "w:val"))).toEqual(["toc 1", "toc 2"])
      expect(entries.map((p) => attr(el(p, "w:hyperlink"), "w:anchor"))).toEqual(["_Toc1", "_Toc2"])
      expect(fields[0].instruction).toBe(' TOC \\o "1-3" \\h \\z \\u ')
      expect(paragraphText(fields[0].runs[0].parentNode as Element)).toBe("One")
      expect(paragraphText(fields[0].runs[fields[0].runs.length - 1].parentNode as Element)).toBe("Two")
      expect(childNames(entries[0]).slice(1, 4)).toEqual(["r", "r", "r"])
      expect(bookmarks).toEqual([
        ["2", "_Toc1"],
        ["0", "one"],
        ["3", "_Toc2"],
      ])
      expect(attr(el(docx.xml("word/settings.xml"), "w:updateFields"), "w:val")).toBe("true")
      expect(packageProblems(docx)).toEqual([])
    })

    it("writes the placeholder of a table of contents without headings in a single paragraph", () => {
      const docx = renderDocx(section((s) => s.body.withTableOfContents({ updateOnOpen: false })))
      const fields = complexFields(docx)

      expect(fields.map((field) => field.result)).toEqual(["Update this field to build the table of contents."])
      expect(new Set(fields[0].runs.map((r) => r.parentNode)).size).toBe(1)
      expect(els(docx.xml("word/settings.xml"), "w:updateFields")).toHaveLength(0)
    })
  })

  describe("frames", () => {
    it("writes the frame of a paragraph after its page break flag", () => {
      const docx = renderDocx(
        section((s) =>
          s.body.withParagraph((p) =>
            p
              .flags("pageBreakBefore", "noWidowControl")
              .frame({
                width: pt(100),
                height: pt(50),
                heightRule: "exact",
                x: "right",
                y: pt(-20),
                horizontalAnchor: "margin",
                wrap: "around",
                distance: { horizontal: pt(5) },
              })
              .withText("x")
          )
        )
      )
      const pPr = el(paragraph(docx, "x"), "w:pPr")
      const framePr = el(pPr, "w:framePr")

      expect(childNames(pPr).slice(1, 4)).toEqual(["pageBreakBefore", "framePr", "widowControl"])
      expect(
        ["w:w", "w:h", "w:hRule", "w:hSpace", "w:vSpace", "w:wrap", "w:hAnchor", "w:vAnchor", "w:x", "w:xAlign", "w:y", "w:yAlign"].map((name) =>
          attr(framePr, name)
        )
      ).toEqual(["2000", "1000", "exact", "100", null, "around", "margin", "text", null, "right", "-400", null])
    })
  })

  describe("tab stops", () => {
    it("writes custom tab stops after the shading, with logical alignments and leaders", () => {
      const docx = renderDocx(
        doc((b) => {
          b.withColor("grey", { red: 200, green: 200, blue: 200 })
          b.withSection((s) =>
            s.body.withParagraph((p) =>
              p
                .backgroundColor("grey")
                .flags("suppressHyphenation")
                .tabStop(pt(30), { align: "right", leader: "dot" })
                .tabStop(pt(10))
                .tabStop(pt(20), { align: "center", leader: "none" })
                .tabStop(pt(40), { align: "decimal", leader: "middleDot" })
                .withText("x")
            )
          )
        })
      )
      const pPr = el(paragraph(docx, "x"), "w:pPr")
      const tabs = els(el(pPr, "w:tabs"), "w:tab").map((tab) => [attr(tab, "w:val"), attr(tab, "w:leader"), attr(tab, "w:pos")])

      expect(childNames(pPr).slice(1, 4)).toEqual(["shd", "tabs", "suppressAutoHyphens"])
      expect(tabs).toEqual([
        ["start", null, "200"],
        ["center", null, "400"],
        ["end", "dot", "600"],
        ["decimal", "middleDot", "800"],
      ])
    })
  })

  describe("headings", () => {
    it("writes the outline level of a paragraph after its alignment", () => {
      const docx = renderDocx(section((s) => s.body.withParagraph((p) => p.center().outlineLevel(3).withText("x"))))
      const pPr = el(paragraph(docx, "x"), "w:pPr")

      expect(attr(el(pPr, "w:outlineLvl"), "w:val")).toBe("3")
      expect(childNames(pPr).slice(-2)).toEqual(["jc", "outlineLvl"])
    })

    it("writes headings with the built-in heading style, whose definition has the outline level", () => {
      const docx = renderDocx(section((s) => s.body.withHeading("Intro", 2).withTitle("Doc")))
      const styles = docx.xml("word/styles.xml")
      const byId = (id: string) => els(styles, "w:style").find((s) => attr(s, "w:styleId") === id)!

      expect(attr(el(paragraph(docx, "Intro"), "w:pStyle"), "w:val")).toBe("heading 2")
      expect(attr(el(byId("heading 2"), "w:name"), "w:val")).toBe("heading 2")
      expect(attr(el(byId("heading 2"), "w:basedOn"), "w:val")).toBe("default")
      expect(attr(el(byId("heading 2"), "w:outlineLvl"), "w:val")).toBe("1")
      expect(children(el(byId("heading 2"), "w:pPr"), "w:keepNext")).toHaveLength(1)
      expect(attr(el(byId("heading 2"), "w:sz"), "w:val")).toBe("40")
      expect(attr(el(paragraph(docx, "Doc"), "w:pStyle"), "w:val")).toBe("Title")
      expect(els(byId("Title"), "w:outlineLvl")).toHaveLength(0)
      expect(packageProblems(docx)).toEqual([])
    })
  })

  describe("fontTable.xml", () => {
    it("lists the registered fonts", () => {
      const fonts = renderDocx(
        doc((b) => {
          b.withFont("mono", { name: "Courier New", family: "modern", pitch: "fixed", falt: "Courier" })
        })
      ).xml("word/fontTable.xml")
      const entries = els(fonts, "w:font")
      const mono = entries.find((f) => attr(f, "w:name") === "Courier New")!

      expect(entries.map((f) => attr(f, "w:name"))).toEqual(["Times New Roman", "Courier New"])
      expect(attr(el(mono, "w:family"), "w:val")).toBe("modern")
      expect(attr(el(mono, "w:pitch"), "w:val")).toBe("fixed")
      expect(attr(el(mono, "w:altName"), "w:val")).toBe("Courier")
    })
  })

  describe("settings.xml", () => {
    it("writes the document variables after the compatibility settings", () => {
      const settings = renderDocx(doc((b) => b.withVariable("client", "A & B").withVariable("project", "X"))).xml("word/settings.xml")

      expect(childNames(settings.documentElement).slice(-3)).toEqual(["compat", "docVars", "themeFontLang"])
      expect(els(settings, "w:docVar").map((v) => [attr(v, "w:name"), attr(v, "w:val")])).toEqual([
        ["client", "A & B"],
        ["project", "X"],
      ])
      expect(els(renderDocx(doc()).xml("word/settings.xml"), "w:docVars")).toHaveLength(0)
    })

    it("writes default settings", () => {
      const settings = renderDocx(doc()).xml("word/settings.xml")

      expect(attr(el(settings, "w:view"), "w:val")).toBe("print")
      expect(attr(el(settings, "w:zoom"), "w:percent")).toBe("100%")
      expect(attr(el(settings, "w:defaultTabStop"), "w:val")).toBe("720")
      expect(els(settings, "w:evenAndOddHeaders")).toHaveLength(0)
      expect(els(settings, "w:autoHyphenation")).toHaveLength(0)
      expect(attr(el(el(settings, "w:footnotePr"), "w:numFmt"), "w:val")).toBe("decimal")
    })

    it("writes view, typography and page setup options", () => {
      const settings = renderDocx(
        doc((b) =>
          b
            .viewSettings({ viewKind: "outline", viewScale: 150, viewZoomKind: "bestFit" })
            .typography({ tabWidth: inch(1), autoHyphenation: true, consecutiveHyphens: 2, hyphenationHotZone: pt(18), hyphenateCaps: false })
            .pageSetup({ facingPages: true, marginMirror: true, footnoteNumbering: "lowerRoman", endnoteNumbering: "upperRoman", footnoteStartNumber: 3 })
        )
      ).xml("word/settings.xml")

      expect(attr(el(settings, "w:view"), "w:val")).toBe("outline")
      expect([attr(el(settings, "w:zoom"), "w:val"), attr(el(settings, "w:zoom"), "w:percent")]).toEqual(["bestFit", "150%"])
      expect(attr(el(settings, "w:defaultTabStop"), "w:val")).toBe("1440")
      expect(els(settings, "w:autoHyphenation")).toHaveLength(1)
      expect(attr(el(settings, "w:consecutiveHyphenLimit"), "w:val")).toBe("2")
      expect(attr(el(settings, "w:hyphenationZone"), "w:val")).toBe("360")
      expect(els(settings, "w:doNotHyphenateCaps")).toHaveLength(1)
      expect(els(settings, "w:evenAndOddHeaders")).toHaveLength(1)
      expect(els(settings, "w:mirrorMargins")).toHaveLength(1)
      expect(attr(el(el(settings, "w:footnotePr"), "w:numFmt"), "w:val")).toBe("lowerRoman")
      expect(attr(el(el(settings, "w:footnotePr"), "w:numStart"), "w:val")).toBe("3")
      expect(attr(el(el(settings, "w:endnotePr"), "w:numFmt"), "w:val")).toBe("upperRoman")
    })
  })

  describe("regressions", () => {
    it("does not reference the paragraph style from the runs of a styled paragraph", () => {
      const docx = renderDocx(
        doc((b) => {
          b.withStyle("quote", { type: "paragraph", name: "Quote", paragraphFormatting: { leftIndent: inch(1) } })
          b.withSection((s) => s.body.withParagraph((p) => p.style("quote").withText("quoted")))
        })
      )

      expect(runProperties(docx, "quoted")).not.toContain("rStyle")
    })

    it("references the registered style id when a paragraph uses a style identical to another one", () => {
      const docx = renderDocx(
        doc((b) => {
          b.withStyle("first", { type: "paragraph", name: "Same", paragraphFormatting: { spaceAfter: pt(6) } })
          b.withStyle("second", { type: "paragraph", name: "Same", paragraphFormatting: { spaceAfter: pt(6) } })
          b.withSection((s) => s.body.withParagraph((p) => p.style("second").withText("text")))
        })
      )
      const ids = els(docx.xml("word/styles.xml"), "w:style").map((s) => attr(s, "w:styleId"))

      expect(ids).toContain(attr(el(pPr(docx, "text"), "w:pStyle"), "w:val"))
    })

    it("does not base character styles on the default paragraph style", () => {
      const styles = renderDocx(doc((b) => b.withStyle("emphasis", { type: "character", name: "Emphasis", characterFormatting: { italic: true } }))).xml(
        "word/styles.xml"
      )
      const emphasis = els(styles, "w:style").find((s) => attr(s, "w:styleId") === "emphasis")!

      expect(children(emphasis, "w:basedOn")).toHaveLength(0)
    })

    it("writes the section properties of the page setup for a document without sections", () => {
      const docx = renderDocx(doc())

      expect(els(docx.xml("word/document.xml"), "w:sectPr")).toHaveLength(1)
    })

    it("writes footnotePr in the section of a single-section document with footnotes", () => {
      const docx = renderDocx(section((s) => s.body.withText("text").withFootnote("1", "note").closeParagraph()))

      expect(childNames(lastSectPr(docx))).toContain("footnotePr")
    })

    it("does not force a page break before a section with a continuous section break", () => {
      const docx = renderDocx(
        doc((b) => {
          b.withSection((s) => s.body.withText("one").closeParagraph())
          b.withSection((s) => {
            s.with({ sectionBreak: "none" })
            s.body.withText("two").closeParagraph()
          })
        })
      )

      expect(els(docx.xml("word/document.xml"), "w:pageBreakBefore")).toHaveLength(0)
    })

    it("rounds horizontal scaling to an integer percentage", () => {
      const docx = renderDocx(section((s) => s.body.withText({ horizontalScaling: 1.005 }, "scaled").closeParagraph()))

      expect(attr(el(rPr(docx, "scaled"), "w:w"), "w:val")).toMatch(/^\d+%$/)
    })

    it("renders the time as the cached result of time fields", () => {
      const docx = renderDocx(section((s) => s.body.withText({ special: "time" }).closeParagraph()))
      const [field] = complexFields(docx)

      expect(field.instruction.trim()).toBe('TIME \\@ "HH:mm:ss"')
      expect(field.result).toBe("10:30:00")
    })

    it("writes field runs with the run properties of their chunk, so the field result keeps its formatting", () => {
      const docx = renderDocx(section((s) => s.body.withText({ bold: true, fontSize: pt(9) }, "Page ", { special: "pageNumber" }).closeParagraph()))
      const [field] = complexFields(docx)

      expect(field.runs).toHaveLength(5)
      for (const r of field.runs) {
        const properties = childNames(children(r, "w:rPr")[0])

        expect(properties).toEqual(expect.arrayContaining(["b", "sz"]))
      }
      expect(attr(el(field.runs[3], "w:sz"), "w:val")).toBe("18")
    })

    it("writes date fields with a custom date-time picture and the matching cached result", () => {
      const docx = renderDocx(
        section((s) => s.body.withText({ special: "date", format: "yyyy-MM-dd" }, " ", { special: "time", format: "h:mm AM/PM" }).closeParagraph())
      )
      const fields = complexFields(docx)

      expect(fields.map((f) => [f.instruction.trim(), f.result])).toEqual([
        ['DATE \\@ "yyyy-MM-dd"', "2024-01-15"],
        ['TIME \\@ "h:mm AM/PM"', "10:30 AM"],
      ])
    })

    it("keeps a zero section gutter instead of the page setup gutter", () => {
      const docx = renderDocx(
        doc((b) => {
          b.pageSetup({ gutter: mm(10) })
          b.withSection((s) => {
            s.gutter(0)
            s.body.withText("x").closeParagraph()
          })
        })
      )

      expect(attr(el(lastSectPr(docx), "w:pgMar"), "w:gutter")).toBe("0")
    })

    it("writes line spacing rules with the same meaning as rtf: at least (default), exact, multiple of single (auto)", () => {
      const docx = renderDocx(
        section((s) => {
          s.body.withParagraph((p) => p.lineSpacing(pt(14)).withText("default"))
          s.body.withParagraph((p) => p.lineSpacing(pt(14)).lineSpacingRule("atLeast").withText("atLeast"))
          s.body.withParagraph((p) => p.lineSpacing(pt(14)).lineSpacingRule("exact").withText("exact"))
          s.body.withParagraph((p) => p.lineSpacingMultiple(2).withText("double"))
        })
      )
      const spacing = (text: string) => {
        const element = el(pPr(docx, text), "w:spacing")

        return [attr(element, "w:line"), attr(element, "w:lineRule")]
      }

      expect(spacing("default")).toEqual(["280", "atLeast"])
      expect(spacing("atLeast")).toEqual(["280", "atLeast"])
      expect(spacing("exact")).toEqual(["280", "exact"])
      expect(spacing("double")).toEqual(["480", "auto"])
    })

    it("writes the line spacing rule of a paragraph style in styles.xml like in paragraphs", () => {
      const docx = renderDocx(
        doc((b) => {
          b.withStyle("loose", { type: "paragraph", paragraphFormatting: { lineSpacing: pt(18) } })
          b.withSection((s) => s.body.withParagraph((p) => p.style("loose").withText("x")))
        })
      )
      const style = els(docx.xml("word/styles.xml"), "w:style").find((s) => attr(s, "w:styleId") === "loose")!
      const spacing = el(style, "w:spacing")

      expect([attr(spacing, "w:line"), attr(spacing, "w:lineRule")]).toEqual(["360", "atLeast"])
    })

    it("asks for the spacing between paragraphs to be added (not collapsed), so that LibreOffice spaces paragraphs like Word and rtf", () => {
      const compat = el(renderDocx(doc()).xml("word/settings.xml"), "w:compat")

      expect(childNames(compat)).toEqual(["doNotUseHTMLParagraphAutoSpacing", "compatSetting"])
    })

    it("writes every paragraph and character property of styles into styles.xml", () => {
      const docx = renderDocx(
        doc((b) => {
          b.withColor("red", { red: 255, green: 0, blue: 0 })
          b.withColor("yellow", { red: 255, green: 255, blue: 0 })
          b.withStyle("boxed", {
            type: "paragraph",
            paragraphFormatting: {
              flags: ["keepNext", "contextualSpacing"],
              borders: { top: { width: pt(1) }, bottom: { width: pt(1) } },
              backgroundColorAlias: "yellow",
              spaceBefore: pt(6),
              lineSpacing: pt(14),
              lineSpacingRule: "exact",
              leftIndent: pt(10),
              firstLineIndent: pt(-5),
              rightIndent: pt(4),
              align: "center",
            },
            characterFormatting: { bold: true, colorAlias: "red", language: 1031 },
          })
          b.withStyle("fancy", {
            type: "character",
            characterFormatting: {
              italic: true,
              strikethrough: true,
              flags: ["smallCaps", "superscript"],
              highlightColorAlias: "yellow",
              characterSpacing: pt(1),
              underline: "double",
              language: 1036,
            },
          })
          b.withSection((s) => s.body.withParagraph((p) => p.style("boxed").withChunk((c) => c.style("fancy").text("x"))))
        })
      )
      const style = (id: string) => els(docx.xml("word/styles.xml"), "w:style").find((s) => attr(s, "w:styleId") === id)!

      expect(childNames(el(style("boxed"), "w:pPr"))).toEqual(["keepNext", "pBdr", "shd", "spacing", "ind", "contextualSpacing", "jc"])
      expect(childNames(el(style("boxed"), "w:rPr"))).toEqual(["b", "color", "lang"])
      expect([attr(el(style("boxed"), "w:ind"), "w:start"), attr(el(style("boxed"), "w:ind"), "w:hanging")]).toEqual(["200", "100"])
      expect(attr(el(style("boxed"), "w:spacing"), "w:lineRule")).toBe("exact")
      expect(children(style("fancy"), "w:pPr")).toHaveLength(0)
      expect(childNames(el(style("fancy"), "w:rPr"))).toEqual(["i", "smallCaps", "strike", "spacing", "u", "shd", "vertAlign", "lang"])
    })

    it("applies section styles and their base styles to the section properties, like rtf", () => {
      const docx = renderDocx(
        doc((b) => {
          b.withStyle("wide", { type: "section", sectionFormatting: { landscape: true, columnCount: 2 } })
          b.withStyle("wideMargins", { type: "section", baseStyleAlias: "wide", sectionFormatting: { margin: { left: mm(30) } } })
          b.withSection((s) => s.style("wideMargins").body.withText("x").closeParagraph())
        })
      )
      const sectPr = lastSectPr(docx)
      const pgSz = el(sectPr, "w:pgSz")

      expect(attr(pgSz, "w:orient")).toBe("landscape")
      expect(Number(attr(pgSz, "w:w"))).toBeGreaterThan(Number(attr(pgSz, "w:h")))
      expect(attr(el(sectPr, "w:pgMar"), "w:left")).toBe("1701")
      expect(attr(el(sectPr, "w:cols"), "w:num")).toBe("2")
    })

    it("writes the character language as w:lang (language tag, or hexadecimal LCID when unknown)", () => {
      const docx = textDoc({ language: 1036 }, "french", { language: 2055 }, "swiss", { language: 0x0481 }, "maori")

      expect(attr(el(rPr(docx, "french"), "w:lang"), "w:val")).toBe("fr-FR")
      expect(attr(el(rPr(docx, "swiss"), "w:lang"), "w:val")).toBe("de-CH")
      expect(attr(el(rPr(docx, "maori"), "w:lang"), "w:val")).toBe("0481")
    })

    it("writes the keepTogether row flag as w:cantSplit", () => {
      const docx = renderDocx(section((s) => s.body.withTable((t) => t.withRow((r) => r.flags("keepTogether").newCell().withText("x")))))

      expect(els(el(docx.xml("word/document.xml"), "w:trPr"), "w:cantSplit")).toHaveLength(1)
    })

    it("mirrors margins when a section mirrors them (mirror margins are document-wide in docx)", () => {
      const settings = renderDocx(section((s) => s.with({ marginMirror: true }).body.withText("x").closeParagraph())).xml("word/settings.xml")

      expect(els(settings, "w:mirrorMargins")).toHaveLength(1)
    })

    it("writes suppressEndnotes as w:noEndnote, unless endnotesHere is set too", () => {
      const sectPr = (formatting: Partial<RTFSectionFormatting>) =>
        lastSectPr(renderDocx(section((s) => s.with(formatting).body.withText("x").closeParagraph())))

      expect(childNames(sectPr({ suppressEndnotes: true }))).toContain("noEndnote")
      expect(childNames(sectPr({ suppressEndnotes: true, endnotesHere: true }))).not.toContain("noEndnote")
      expect(childNames(sectPr({}))).not.toContain("noEndnote")
    })

    it("writes the default column spacing of 720 twips, like rtf", () => {
      const docx = renderDocx(section((s) => s.columns(2).body.withText("x").closeParagraph()))

      expect(attr(el(lastSectPr(docx), "w:cols"), "w:space")).toBe("720")
    })

    it("writes a column break at the start of the next paragraph instead of in a paragraph of its own", () => {
      const docx = renderDocx(
        section((s) => {
          s.columns(2)
          s.body.withText("left").closeParagraph()
          s.body.columnBreak()
          s.body.withText("right").closeParagraph()
        })
      )
      const paragraphs = els(docx.xml("word/document.xml"), "w:p")
      const right = paragraph(docx, "right")

      expect(paragraphs.map((p) => paragraphText(p))).toEqual(["left", "right"])
      expect(childNames(right)).toEqual(["pPr", "r", "r"])
      expect(attr(el(children(right, "w:r")[0], "w:br"), "w:type")).toBe("column")
    })

    it("writes a column break followed by a table or by nothing at the end of the previous paragraph", () => {
      const docx = renderDocx(
        section((s) => {
          s.columns(2)
          s.body.withText("before table").closeParagraph()
          s.body.columnBreak()
          s.body.withTable((t) => t.withRow((r) => r.newCell().withText("cell")))
          s.body.withText("last").closeParagraph()
          s.body.columnBreak()
        })
      )
      const breaks = (text: string) =>
        children(paragraph(docx, text), "w:r").map((r) => (children(r, "w:br")[0] ? attr(children(r, "w:br")[0], "w:type") : "text"))

      expect(breaks("before table")).toEqual(["text", "column"])
      expect(breaks("last")).toEqual(["text", "column"])
      expect(els(docx.xml("word/document.xml"), "w:p").map((p) => paragraphText(p))).toEqual(["before table", "cell", "last"])
    })

    it("writes a column break between two tables in a paragraph of its own", () => {
      const docx = renderDocx(
        section((s) => {
          s.columns(2)
          s.body.withTable((t) => t.withRow((r) => r.newCell().withText("one")))
          s.body.columnBreak()
          s.body.withTable((t) => t.withRow((r) => r.newCell().withText("two")))
        })
      )
      const body = el(docx.xml("word/document.xml"), "w:body")

      expect(childNames(body)).toEqual(["tbl", "p", "tbl", "sectPr"])
      expect(els(docx.xml("word/document.xml"), "w:br").map((br) => attr(br, "w:type"))).toEqual(["column"])
    })

    it("restarts the numbering of a list in each section when restartEachSection is set", () => {
      let restarting = ""
      let continuing = ""
      const docx = renderDocx(
        doc((b) => {
          b.withSection((s) => {
            s.body.withList((l) => {
              restarting = l.listAlias
              l.restartEachSection().level(0, { format: "decimal", startAt: 3 })
              l.withItem((i) => i.withText("restart one"))
            })
            s.body.withList((l) => {
              continuing = l.listAlias
              l.level(0, { format: "decimal" })
              l.withItem((i) => i.withText("continue one"))
            })
          })
          b.withSection((s) => {
            s.body.withParagraph((p) => p.with({ listAlias: restarting, listItem: true, listLevel: 0 }).withText("restart two"))
            s.body.withParagraph((p) => p.with({ listAlias: continuing, listItem: true, listLevel: 0 }).withText("continue two"))
          })
        })
      )
      const numId = (text: string) => attr(el(el(pPr(docx, text), "w:numPr"), "w:numId"), "w:val")
      const nums = els(docx.xml("word/numbering.xml"), "w:num")
      const restartNum = nums.find((num) => attr(num, "w:numId") === numId("restart two"))!

      expect(numId("continue two")).toBe(numId("continue one"))
      expect(numId("restart two")).not.toBe(numId("restart one"))
      expect(attr(el(restartNum, "w:abstractNumId"), "w:val")).toBe(numId("restart one"))
      expect(attr(el(restartNum, "w:lvlOverride"), "w:ilvl")).toBe("0")
      expect(attr(el(restartNum, "w:startOverride"), "w:val")).toBe("3")
    })
  })
})
