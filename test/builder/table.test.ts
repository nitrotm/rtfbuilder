import { describe, expect, it } from "vitest"

import { mm, pt } from "../../lib"
import { TableBuilder } from "../../lib/builder/table"
import { section } from "../helpers/fixtures"
import { asParagraph, asTable, body, paragraphText } from "./model"

/** Build a single table configured by `f` */
function table(f: (t: TableBuilder) => void) {
  return asTable(body(section((s) => s.body.withTable(f)))[0])
}

const BORDER = { width: pt(2), style: "double" } as const

describe("TableBuilder", () => {
  describe("table", () => {
    it("builds an empty table with nesting level 0", () => {
      expect(table(() => {})).toEqual({ type: "table", formatting: { nestedLevel: 0 }, columns: [], rows: [] })
    })

    it("defines columns with width and weight (possibly sparse)", () => {
      const t = table((t) => t.column(0, mm(30)).column(2, undefined, 2).column(0, undefined, 1))

      expect(t.columns[0]).toEqual({ width: mm(30), weight: 1 })
      expect(t.columns[1]).toBeUndefined()
      expect(t.columns[2]).toEqual({ weight: 2 })
    })

    it.each(["left", "center", "right"] as const)("aligns with %s()", (align) => {
      expect(table((t) => t[align]()).formatting.align).toBe(align)
    })

    it("sets dimensions, spacing, padding and background", () => {
      const t = table((t) =>
        t
          .width(mm(150))
          .leftIndent(mm(5))
          .rightIndent(mm(6))
          .cellSpacing(pt(2))
          .cellPadding({ top: pt(1) })
          .cellPadding({ left: pt(3) })
          .backgroundColor("shadingbg")
          .with({ align: "center" })
      )

      expect(t.formatting).toEqual({
        nestedLevel: 0,
        width: mm(150),
        leftIndent: mm(5),
        rightIndent: mm(6),
        cellSpacing: pt(2),
        cellPadding: { top: pt(1), left: pt(3) },
        backgroundColorAlias: "shadingbg",
        align: "center",
      })
    })

    it("sets borders: one side with a 1pt default, or all six with 'all'", () => {
      expect(table((t) => t.border("horizontal")).formatting.borders).toEqual({ horizontal: { width: pt(1) } })
      expect(table((t) => t.border("all", BORDER)).formatting.borders).toEqual({
        top: BORDER,
        right: BORDER,
        bottom: BORDER,
        left: BORDER,
        horizontal: BORDER,
        vertical: BORDER,
      })
    })

    it("exposes its rows and emptiness", () => {
      table((t) => {
        expect(t.empty).toBe(true)
        t.newRow().newCell().withText("x")
        expect(t.rows).toHaveLength(1)
        expect(t.empty).toBe(false)
      })
    })
  })

  describe("rows", () => {
    it("builds plain and header rows", () => {
      const t = table((t) => {
        t.withHeaderRow((r) => r.newCell().withText("H"))
        t.withRow((r) => r.newCell().withText("B"))
      })

      expect(t.rows.map((r) => r.formatting.flags)).toEqual([["repeatHeader"], []])
    })

    it("registers a column for each cell index", () => {
      const t = table((t) =>
        t.withRow((r) => {
          r.newCell()
          r.newCell()
          r.newCell()
        })
      )

      expect(t.columns).toEqual([{}, {}, {}])
    })

    it("sets height, background, flags (appending) and formatting", () => {
      const t = table((t) =>
        t.withRow((r) =>
          r
            .height(pt(20))
            .backgroundColor("auto")
            .flags("keepTogether")
            .flags("lastRow")
            .with({ height: pt(25) })
        )
      )

      expect(t.rows[0].formatting).toEqual({ height: pt(25), backgroundColorAlias: "auto", flags: ["keepTogether", "lastRow"] })
    })

    it("sets borders: one side, or top/right/bottom/left/vertical with 'all'", () => {
      expect(table((t) => t.withRow((r) => r.border("vertical"))).rows[0].formatting.borders).toEqual({ vertical: { width: pt(1) } })
      expect(table((t) => t.withRow((r) => r.border("all", BORDER))).rows[0].formatting.borders).toEqual({
        top: BORDER,
        right: BORDER,
        bottom: BORDER,
        left: BORDER,
        vertical: BORDER,
      })
    })
  })

  describe("cells", () => {
    it("holds paragraphs built with the paragraph helpers", () => {
      const t = table((t) =>
        t.withRow((r) =>
          r.withCell((c) =>
            c
              .withText("one")
              .closeParagraph()
              .withParagraph((p) => p.right().withText("two"))
              .withExternalLink("https://example.com", "link")
          )
        )
      )
      const content = t.rows[0].cells[0].content

      expect(content.map((e) => paragraphText(asParagraph(e)))).toEqual(["one", "two", "link"])
      expect(asParagraph(content[1]).formatting.align).toBe("right")
    })

    it("can hold a list", () => {
      const t = table((t) => t.withRow((r) => r.withCell((c) => c.withList((l) => l.withItem((i) => i.withText("item"))))))

      expect(t.rows[0].cells[0].content[0].type).toBe("container")
    })

    it("builds empty cells with no content", () => {
      expect(table((t) => t.withRow((r) => r.newCell())).rows[0].cells).toEqual([{ formatting: {}, content: [] }])
    })

    it.each([
      ["top", "top"],
      ["middle", "center"],
      ["bottom", "bottom"],
    ] as const)("aligns vertically with %s()", (method, valign) => {
      expect(table((t) => t.withRow((r) => r.withCell((c) => c[method]()))).rows[0].cells[0].formatting.valign).toBe(valign)
    })

    it("sets spans (defaulting to 'none'), padding, background and formatting", () => {
      const t = table((t) =>
        t.withRow((r) => {
          r.withCell((c) =>
            c
              .hspan("first")
              .vspan("next")
              .padding({ top: pt(1) })
              .padding({ bottom: pt(2) })
              .backgroundColor("auto")
          )
          r.withCell((c) => c.hspan().vspan().with({ valign: "bottom" }))
        })
      )

      expect(t.rows[0].cells.map((c) => c.formatting)).toEqual([
        { hspan: "first", vspan: "next", padding: { top: pt(1), bottom: pt(2) }, backgroundColorAlias: "auto" },
        { hspan: "none", vspan: "none", valign: "bottom" },
      ])
    })

    it("sets borders: one side, or the four sides with 'all'", () => {
      const cells = table((t) =>
        t.withRow((r) => {
          r.withCell((c) => c.border("left"))
          r.withCell((c) => c.border("all", BORDER))
        })
      ).rows[0].cells

      expect(cells[0].formatting.borders).toEqual({ left: { width: pt(1) } })
      expect(cells[1].formatting.borders).toEqual({ top: BORDER, right: BORDER, bottom: BORDER, left: BORDER })
    })

    it("exposes its row, table and index", () => {
      table((t) =>
        t.withRow((r) => {
          r.newCell()

          const c = r.newCell()

          expect(c.row).toBe(r)
          expect(c.table).toBe(t)
          expect(c.index).toBe(1)
          expect(r.cells).toHaveLength(2)
        })
      )
    })
  })

  describe("layout", () => {
    it("sets the table layout, and the width and text direction of cells", () => {
      const t = table((t) => t.layout("auto").withRow((r) => r.newCell().width(pt(50)).textDirection("tbrl")))

      expect(t.formatting.layout).toBe("auto")
      expect(t.rows[0].cells[0].formatting).toEqual({ width: pt(50), textDirection: "tbrl" })
    })
  })

  describe("nested tables", () => {
    it("nests a table in a cell, one nesting level deeper", () => {
      const t = table((t) =>
        t.withRow((r) =>
          r
            .newCell()
            .withText("a")
            .withTable((n) => n.withRow((nr) => nr.newCell().withText("n")))
        )
      )
      const content = t.rows[0].cells[0].content

      expect(content.map((e) => e.type)).toEqual(["paragraph", "table"])
      expect(asTable(content[1]).formatting.nestedLevel).toBe(1)
    })
  })

  describe("captions", () => {
    it("sets the caption and description of a table for accessibility", () => {
      expect(table((t) => t.caption("Sales").description("By month")).formatting).toEqual({ nestedLevel: 0, caption: "Sales", description: "By month" })
    })

    it("builds a table with its caption paragraph above or below it", () => {
      const [above, below] = body(
        section((s) =>
          s.body
            .withTable((t) => t.withCaptionParagraph("Sales", { bookmark: "sales" }).withRow((r) => r.newCell().withText("a")))
            .withTable((t) => t.withCaptionParagraph("Costs", { position: "below", numbered: false }).withRow((r) => r.newCell().withText("b")))
        )
      )

      expect(above.type === "container" && above.content.map((e) => e.type)).toEqual(["paragraph", "table"])
      expect(below.type === "container" && below.content.map((e) => e.type)).toEqual(["table", "paragraph"])

      const caption = asParagraph(above.type === "container" ? above.content[0] : undefined)

      expect(caption.formatting.styleAlias).toBe("caption")
      expect(caption.content.map((chunk) => [chunk.bookmarkAlias, chunk.content])).toEqual([
        [
          "sales",
          [
            { type: "text", text: "Table " },
            { type: "field", field: { kind: "sequence", name: "Table" } },
          ],
        ],
        [undefined, [{ type: "text", text: ": Sales" }]],
      ])
      expect(paragraphText(asParagraph(below.type === "container" ? below.content[1] : undefined))).toBe("Costs")
    })

    it("names the sequence of a caption after its label", () => {
      const [caption] = body(section((s) => s.body.withCaption("Fig. 1", "")))

      expect(asParagraph(caption).content[0].content).toEqual([
        { type: "text", text: "Fig. 1 " },
        { type: "field", field: { kind: "sequence", name: "Fig__1" } },
      ])
    })
  })

  describe("withSimpleTable", () => {
    it("builds a header row and body rows of text cells", () => {
      const t = asTable(
        body(
          section((s) =>
            s.body.withSimpleTable(
              ["A", "B"],
              [
                ["1", "2"],
                ["3", "4"],
              ]
            )
          )
        )[0]
      )

      expect(t.rows.map((r) => r.formatting.flags)).toEqual([["repeatHeader"], [], []])
      expect(t.rows.map((r) => r.cells.map((c) => paragraphText(asParagraph(c.content[0]))))).toEqual([
        ["A", "B"],
        ["1", "2"],
        ["3", "4"],
      ])
    })

    it("omits the header row when there are no headers", () => {
      const t = asTable(body(section((s) => s.body.withSimpleTable([], [["x"]])))[0])

      expect(t.rows).toHaveLength(1)
      expect(t.rows[0].formatting.flags).toEqual([])
    })
  })

  describe("regressions", () => {
    it("withSimpleTable headers are bold", () => {
      const t = asTable(body(section((s) => s.body.withSimpleTable(["A"], [["1"]])))[0])
      const header = asParagraph(t.rows[0].cells[0].content[0])

      expect(header.content[0].formatting.bold).toBe(true)
    })
  })
})
