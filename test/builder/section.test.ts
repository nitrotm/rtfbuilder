import { describe, expect, it } from "vitest"

import { inch, mm, pt, RichTextDocumentBuilder } from "../../lib"
import { doc, section } from "../helpers/fixtures"
import { asParagraph, buildModel, paragraphText } from "./model"

function firstSection(builder: RichTextDocumentBuilder) {
  return buildModel(builder).sections[0]
}

describe("SectionBuilder", () => {
  describe("formatting", () => {
    it("starts with empty formatting", () => {
      expect(firstSection(section(() => {})).formatting).toEqual({})
    })

    it("sets page size, orientation, margins and gutter", () => {
      const formatting = firstSection(
        section((s) =>
          s
            .pageWidth(mm(100))
            .pageHeight(mm(200))
            .landscape()
            .margin({ top: mm(10) })
            .margin({ left: mm(15) })
            .gutter(mm(5))
        )
      ).formatting

      expect(formatting).toEqual({
        pageWidth: mm(100),
        pageHeight: mm(200),
        landscape: true,
        margin: { top: mm(10), left: mm(15) },
        gutter: mm(5),
      })
    })

    it.each([
      ["top", "top"],
      ["middle", "center"],
      ["bottom", "bottom"],
      ["justified", "justified"],
    ] as const)("sets the vertical alignment with %s()", (method, valign) => {
      expect(firstSection(section((s) => s[method]())).formatting.valign).toBe(valign)
    })

    it("sets style, title page, header/footer distances and columns", () => {
      const formatting = firstSection(
        section((s) => s.style("default").titlePage().headerDistance(pt(20)).footerDistance(pt(30)).columns(2).columnSpacing(inch(0.25)))
      ).formatting

      expect(formatting).toEqual({
        styleAlias: "default",
        titlePage: true,
        headerDistance: pt(20),
        footerDistance: pt(30),
        columnCount: 2,
        columnSpacing: inch(0.25),
      })
    })

    it("merges arbitrary formatting with with()", () => {
      const formatting = firstSection(section((s) => s.columns(3).with({ sectionBreak: "oddPage", pageNumberStart: 5 }))).formatting

      expect(formatting).toEqual({ columnCount: 3, sectionBreak: "oddPage", pageNumberStart: 5 })
    })

    it("sets columns of different widths, line numbering and page borders", () => {
      const border = { width: pt(1) }
      const formatting = firstSection(
        section((s) =>
          s
            .columns([pt(100), pt(200), pt(300)], pt(10))
            .lineBetweenColumns()
            .lineNumbering({ countBy: 2 })
            .pageBorder("all", border)
            .pageBorder("top", { width: pt(3) }, "text")
        )
      ).formatting

      expect(formatting).toEqual({
        columnCount: 3,
        columnWidths: [{ width: pt(100), spacing: pt(10) }, { width: pt(200), spacing: pt(10) }, { width: pt(300) }],
        lineBetweenColumns: true,
        lineNumbering: { countBy: 2 },
        pageBorders: { top: { width: pt(3) }, right: border, bottom: border, left: border },
        pageBorderOffsetFrom: "text",
      })
    })
  })

  describe("content areas", () => {
    it("builds the body content", () => {
      const model = firstSection(section((s) => s.body.withText("hello")))

      expect(model.content).toHaveLength(1)
      expect(paragraphText(asParagraph(model.content[0] as never))).toBe("hello")
    })

    it("leaves empty headers and footers undefined", () => {
      const model = firstSection(section((s) => s.body.withText("x")))

      expect(model.header).toBeUndefined()
      expect(model.footer).toBeUndefined()
      expect(model.evenHeader).toBeUndefined()
      expect(model.evenFooter).toBeUndefined()
      expect(model.firstHeader).toBeUndefined()
      expect(model.firstFooter).toBeUndefined()
    })

    it("builds default headers and footers", () => {
      const model = firstSection(
        section((s) => {
          s.header.withText("head")
          s.footer.withText("foot")
        })
      )

      expect(paragraphText(asParagraph(model.header?.[0]))).toBe("head")
      expect(paragraphText(asParagraph(model.footer?.[0]))).toBe("foot")
    })

    it("drops even headers and footers unless facing pages are enabled", () => {
      const model = firstSection(
        section((s) => {
          s.evenHeader.withText("even head")
          s.evenFooter.withText("even foot")
        })
      )

      expect(model.evenHeader).toBeUndefined()
      expect(model.evenFooter).toBeUndefined()
    })

    it("builds even headers and footers with facing pages", () => {
      const model = firstSection(
        doc((b) =>
          b.pageSetup({ facingPages: true }).withSection((s) => {
            s.evenHeader.withText("even head")
            s.evenFooter.withText("even foot")
          })
        )
      )

      expect(paragraphText(asParagraph(model.evenHeader?.[0]))).toBe("even head")
      expect(paragraphText(asParagraph(model.evenFooter?.[0]))).toBe("even foot")
    })

    it("builds first-page headers and footers with a title page", () => {
      const model = firstSection(
        section((s) => {
          s.titlePage()
          s.firstHeader.withText("first head")
          s.firstFooter.withText("first foot")
        })
      )

      expect(paragraphText(asParagraph(model.firstHeader?.[0]))).toBe("first head")
      expect(paragraphText(asParagraph(model.firstFooter?.[0]))).toBe("first foot")
    })

    it("inserts column breaks between body elements", () => {
      const model = firstSection(section((s) => s.body.withText("left").columnBreak().withText("right")))

      expect(model.content.map((e) => e.type)).toEqual(["paragraph", "columnBreak", "paragraph"])
    })

    it("exposes the content builders' parents", () => {
      const builder = doc()
      const s = builder.newSection()

      expect(s.body.section).toBe(s)
      expect(s.header.document).toBe(builder)
    })
  })

  describe("computed geometry", () => {
    it("inherits margins from the document and lets the section override them", () => {
      const builder = doc()
      const s = builder.newSection().margin({ left: mm(10) })

      expect(s.computedMarginLeft).toBe(567)
      expect(s.computedMarginRight).toBe(1134)
      expect(s.computedMarginTop).toBe(1134)
      expect(s.computedMarginBottom).toBe(1134)
    })

    it("uses an explicit section page width", () => {
      const s = doc().newSection().pageWidth(mm(100))

      expect(s.computedPageWidth).toBe(5669)
      expect(s.computedContentWidth).toBe(5669 - 2 * 1134)
    })
  })

  describe("regressions", () => {
    it("empty is false for a section with content", () => {
      const s = doc().newSection()

      s.body.withText("content")
      expect(s.empty).toBe(false)
    })

    it("first-page header and footer are not emitted without titlePage()", () => {
      const model = firstSection(
        section((s) => {
          s.firstHeader.withText("first head")
          s.firstFooter.withText("first foot")
        })
      )

      expect(model.firstHeader).toBeUndefined()
      expect(model.firstFooter).toBeUndefined()
    })

    it("computedPageWidth keeps the paper width for a section without orientation", () => {
      expect(doc().newSection().computedPageWidth).toBe(11906)
      expect(doc().newSection().landscape().computedPageWidth).toBe(16838)
      expect(
        doc((b) => b.pageSetup({ landscape: true }))
          .newSection()
          .landscape().computedPageWidth
      ).toBe(11906)
    })

    it("computedPageHeight uses the section page height", () => {
      const s = doc().newSection().pageWidth(mm(100)).pageHeight(mm(200))

      expect(s.computedPageHeight).toBe(11339)
    })
  })
})
