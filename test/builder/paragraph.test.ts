import { describe, expect, it } from "vitest"

import { mm, pt, RichTextDocumentBuilder, RTFElement } from "../../lib"
import { ParagraphBuilder } from "../../lib/builder/paragraph"
import { PNG_PICTURE, section } from "../helpers/fixtures"
import { asParagraph, body, buildModel, chunkText, noteParagraph, paragraphText } from "./model"

/** Build a single paragraph configured by `f` (via withParagraph) */
function paragraph(f: (p: ParagraphBuilder) => void) {
  return asParagraph(body(section((s) => s.body.withParagraph(f)))[0])
}

describe("ParagraphBuilder", () => {
  describe("withText", () => {
    it("appends consecutive strings to the same chunk", () => {
      const p = paragraph((p) => p.withText("Hello", " ", "world"))

      expect(p.content).toHaveLength(1)
      expect(p.content[0].content).toEqual([
        { type: "text", text: "Hello" },
        { type: "text", text: " " },
        { type: "text", text: "world" },
      ])
    })

    it("starts a new chunk for each formatting object", () => {
      const p = paragraph((p) => p.withText("plain ", { bold: true }, "bold", { italic: true }, "italic", {}, " reset"))

      expect(p.content.map((c) => [c.formatting, chunkText(c)])).toEqual([
        [{}, "plain "],
        [{ bold: true }, "bold"],
        [{ italic: true }, "italic"],
        [{}, " reset"],
      ])
    })

    it("adds special content in place", () => {
      const p = paragraph((p) => p.withText("a", { special: "tab" }, "b", { special: "lineBreak" }, { special: "pageNumber" }))

      expect(p.content[0].content.map((item) => item.type)).toEqual(["text", "tab", "text", "lineBreak", "pageNumber"])
    })

    it("ignores empty strings", () => {
      const p = paragraph((p) => p.withText("", "x", ""))

      expect(p.content[0].content).toEqual([{ type: "text", text: "x" }])
    })

    it("current behavior: text added later keeps the formatting of the last chunk", () => {
      const p = asParagraph(body(section((s) => s.body.withText({ bold: true }, "A").withText("B")))[0])

      expect(p.content).toHaveLength(1)
      expect(p.content[0].formatting).toEqual({ bold: true })
      expect(chunkText(p.content[0])).toBe("AB")
    })

    it("text after a link starts a new unformatted chunk", () => {
      const p = paragraph((p) => p.withExternalLink("https://example.com", "link", { bold: true }).withText(" after", { special: "tab" }))

      expect(p.content).toHaveLength(2)
      expect(p.content[0].link).toEqual({ type: "external", url: "https://example.com" })
      expect(chunkText(p.content[0])).toBe("link")
      expect(p.content[1].link).toBeUndefined()
      expect(p.content[1].formatting).toEqual({})
      expect(p.content[1].content).toEqual([{ type: "text", text: " after" }, { type: "tab" }])
    })

    it("a special after a link starts a new chunk", () => {
      const p = paragraph((p) => p.withBookmarkLink("anchor", "link").withText({ special: "lineBreak" }))

      expect(p.content.map((c) => [c.link?.type, c.content.map((x) => x.type)])).toEqual([
        ["bookmark", ["text"]],
        [undefined, ["lineBreak"]],
      ])
    })

    it("text after a commented chunk starts a new unformatted chunk", () => {
      const p = paragraph((p) =>
        p
          .withChunk((c) => {
            c.italic().text("commented")
            c.comment.withText("note")
          })
          .withText(".")
      )

      expect(p.content).toHaveLength(2)
      expect(p.content[0].comment).toBeDefined()
      expect(chunkText(p.content[0])).toBe("commented")
      expect(p.content[1].comment).toBeUndefined()
      expect(p.content[1].formatting).toEqual({})
      expect(chunkText(p.content[1])).toBe(".")
    })
  })

  describe("lazy paragraphs", () => {
    it("keeps adding to the current paragraph until it is closed", () => {
      const content = body(section((s) => s.body.withText("one").withText(" more").closeParagraph().withText("two")))

      expect(content.map((e) => paragraphText(asParagraph(e)))).toEqual(["one more", "two"])
    })

    it("drops a lazy paragraph that stays empty", () => {
      expect(body(section((s) => s.body.closeParagraph().withText("").closeParagraph()))).toEqual([])
    })

    it("keeps an explicit empty paragraph", () => {
      const content = body(section((s) => s.body.newParagraph()))

      expect(content).toEqual([{ type: "paragraph", formatting: {}, content: [] }])
    })

    it("makes the new paragraph the target of further text", () => {
      const content = body(
        section((s) => {
          s.body.newParagraph().center()
          s.body.withText("centered")
        })
      )

      expect(content).toHaveLength(1)
      expect(asParagraph(content[0]).formatting.align).toBe("center")
      expect(paragraphText(asParagraph(content[0]))).toBe("centered")
    })

    it("closes the paragraph after withParagraph", () => {
      const content = body(section((s) => s.body.withParagraph((p) => p.withText("inside")).withText("outside")))

      expect(content.map((e) => paragraphText(asParagraph(e)))).toEqual(["inside", "outside"])
    })

    it("exposes the last chunk, creating one when needed", () => {
      const p = paragraph((p) => {
        expect(p.empty).toBe(true)
        p.lastChunk.text("x")
        expect(p.empty).toBe(false)
        expect(p.lastChunk).toBe(p.lastChunk)
      })

      expect(paragraphText(p)).toBe("x")
    })
  })

  describe("formatting", () => {
    it.each(["left", "center", "right", "justify", "distribute"] as const)("aligns with %s()", (align) => {
      expect(paragraph((p) => p[align]()).formatting.align).toBe(align)
    })

    it("sets spacing and indentation", () => {
      const formatting = paragraph((p) =>
        p.lineSpacing(pt(14)).lineSpacingRule("exact").firstLineIndent(mm(5)).leftIndent(mm(10)).rightIndent(mm(15)).spaceBefore(pt(6)).spaceAfter(pt(12))
      ).formatting

      expect(formatting).toEqual({
        lineSpacing: pt(14),
        lineSpacingRule: "exact",
        firstLineIndent: mm(5),
        leftIndent: mm(10),
        rightIndent: mm(15),
        spaceBefore: pt(6),
        spaceAfter: pt(12),
      })
    })

    it("sets indents together, leaving unspecified ones untouched", () => {
      expect(paragraph((p) => p.indent(mm(1), mm(2), mm(3))).formatting).toEqual({ firstLineIndent: mm(1), leftIndent: mm(2), rightIndent: mm(3) })
      expect(paragraph((p) => p.indent(mm(1))).formatting).toEqual({ firstLineIndent: mm(1) })
    })

    it("sets the same spacing before and after", () => {
      expect(paragraph((p) => p.spacing(pt(4))).formatting).toEqual({ spaceBefore: pt(4), spaceAfter: pt(4) })
    })

    it("sets style, background color and flags (appending, duplicates kept)", () => {
      const formatting = paragraph((p) => p.style("default").backgroundColor("auto").flags("keepNext").flags("keepLines", "keepNext")).formatting

      expect(formatting).toEqual({ styleAlias: "default", backgroundColorAlias: "auto", flags: ["keepNext", "keepLines", "keepNext"] })
    })

    it("merges arbitrary formatting with with()", () => {
      expect(paragraph((p) => p.center().with({ align: "right", spaceAfter: pt(2) })).formatting).toEqual({ align: "right", spaceAfter: pt(2) })
    })

    it("sets a single border side with a 1pt default", () => {
      expect(paragraph((p) => p.border("top")).formatting.borders).toEqual({ top: { width: pt(1) } })
      expect(paragraph((p) => p.border("left", { style: "double" })).formatting.borders).toEqual({ left: { style: "double" } })
    })

    it("sets all four border sides", () => {
      const border = { width: pt(2) }

      expect(paragraph((p) => p.border("all", border)).formatting.borders).toEqual({ top: border, right: border, bottom: border, left: border })
    })

    it("'vertical' sets the left/right borders and 'horizontal' the top/bottom ones (like table borders)", () => {
      expect(paragraph((p) => p.border("vertical")).formatting.borders).toEqual({ left: { width: pt(1) }, right: { width: pt(1) } })
      expect(paragraph((p) => p.border("horizontal")).formatting.borders).toEqual({ top: { width: pt(1) }, bottom: { width: pt(1) } })
    })
  })

  describe("inline elements", () => {
    it("adds a picture in its own chunk", () => {
      const p = paragraph((p) => p.withText("before").withPicture(PNG_PICTURE, { displayWidth: pt(20) }))

      expect(p.content).toHaveLength(2)
      expect(p.content[1].content).toEqual([{ type: "picture", picture: PNG_PICTURE, formatting: { displayWidth: pt(20) } }])
    })

    it("adds a footnote after its anchor text", () => {
      const p = paragraph((p) => p.withFootnote("anchor", "note ", { italic: true }, "text"))
      const [text, footnote] = p.content[0].content

      expect(text).toEqual({ type: "text", text: "anchor" })
      expect(footnote).toMatchObject({ type: "footnote", endnote: false, customMark: undefined })
      if (footnote.type !== "footnote") throw new Error("expected footnote")
      expect(paragraphText(noteParagraph(footnote))).toBe("note text")
      expect(noteParagraph(footnote).formatting.footnoteMark).toBe(true)
    })

    it("adds an endnote after its anchor text", () => {
      const p = paragraph((p) => p.withEndnote("anchor", "end"))

      expect(p.content[0].content[1]).toMatchObject({ type: "footnote", endnote: true })
    })

    it("adds bookmark and external links with formatting", () => {
      const p = paragraph((p) => p.withBookmarkLink("intro", "see intro", { italic: true }).withExternalLink("https://example.com", "site"))

      expect(p.content.map((c) => [c.link, c.formatting, chunkText(c)])).toEqual([
        [{ type: "bookmark", bookmarkAlias: "intro" }, { italic: true }, "see intro"],
        [{ type: "external", url: "https://example.com" }, {}, "site"],
      ])
    })
  })

  describe("headings", () => {
    it.each([
      [1, 20, 10, 24],
      [2, 15, 8, 20],
      [3, 10, 6, 18],
      [4, 10, 6, 16],
      [9, 10, 6, 12],
    ] as const)("builds a level %i heading with the built-in heading style", (level, before, after, size) => {
      const model = buildModel(section((s) => s.body.withHeading("Heading", level)))
      const p = asParagraph(model.sections[0].content[0] as never)
      const style = model.styleRegistry.get(`heading ${level}`).item

      expect(p.formatting).toEqual({ styleAlias: `heading ${level}` })
      expect(p.content[0].formatting).toEqual({})
      expect(chunkText(p.content[0])).toBe("Heading")
      expect(style).toMatchObject({
        type: "paragraph",
        name: `heading ${level}`,
        paragraphFormatting: { spaceBefore: pt(before), spaceAfter: pt(after), outlineLevel: level - 1, flags: ["keepNext"] },
        characterFormatting: { bold: true, fontSize: pt(size) },
      })
    })

    it("builds a centered title with the built-in Title style, without an outline level", () => {
      const model = buildModel(section((s) => s.body.withTitle("Title")))
      const p = asParagraph(model.sections[0].content[0] as never)
      const style = model.styleRegistry.get("Title").item

      expect(p.formatting).toEqual({ styleAlias: "Title" })
      expect(style.paragraphFormatting).toEqual({ spaceBefore: pt(15), spaceAfter: pt(30), align: "center", flags: ["keepNext"] })
      expect(style.characterFormatting).toEqual({ bold: true, fontSize: pt(26) })
    })

    it("keeps a heading style defined by the user", () => {
      const builder = section((s) => s.body.withHeading("Heading", 1))
      const model = buildModel(
        new RichTextDocumentBuilder()
          .withStyle("heading 1", { type: "paragraph", paragraphFormatting: { outlineLevel: 0 }, characterFormatting: { italic: true } })
          .withSection((s) => s.body.withHeading("Heading", 1))
      )

      expect(buildModel(builder).styleRegistry.get("heading 1").item.characterFormatting).toEqual({ bold: true, fontSize: pt(24) })
      expect(model.styleRegistry.get("heading 1").item).toEqual({
        type: "paragraph",
        paragraphFormatting: { outlineLevel: 0 },
        characterFormatting: { italic: true },
      })
    })

    it("keeps tab stops ordered by position", () => {
      const p = paragraph((p) => p.tabStop(pt(200), { align: "right", leader: "dot" }).tabStop(pt(100), { align: "center" }))

      expect(p.formatting.tabs).toEqual([
        { position: pt(100), align: "center" },
        { position: pt(200), align: "right", leader: "dot" },
      ])
    })

    it("adds a table of contents with its title and the built-in toc styles of its levels", () => {
      const model = buildModel(section((s) => s.body.withTableOfContents({ title: "Contents", levels: [2, 3], updateOnOpen: false })))
      const [title, toc] = model.sections[0].content as RTFElement[]

      expect(asParagraph(title).formatting.styleAlias).toBe("TOC Heading")
      expect(toc).toEqual({ type: "tableOfContents", levels: [2, 3], hyperlinks: true, updateOnOpen: false })
      expect(model.styleRegistry.has("toc 1")).toBe(false)
      expect(model.styleRegistry.get("toc 3").item.paragraphFormatting).toEqual({
        leftIndent: pt(22),
        spaceAfter: pt(5),
        tabs: [{ position: 9638, align: "right", leader: "dot" }],
      })
    })

    it("adds fields with withText", () => {
      const p = paragraph((p) =>
        p.withText(
          { special: "seq", name: "Figure", format: "upperRoman" },
          { special: "ref", bookmark: "a" },
          { special: "pageRef", bookmark: "a", result: "3" },
          { special: "docVariable", name: "v" },
          { special: "docProperty", name: "Title" },
          { special: "sectionPages" },
          { field: "AUTHOR", result: "me" }
        )
      )

      expect(p.content[0].content).toEqual([
        { type: "field", field: { kind: "sequence", name: "Figure", format: "upperRoman" } },
        { type: "field", field: { kind: "ref", bookmarkAlias: "a" } },
        { type: "field", field: { kind: "pageRef", bookmarkAlias: "a" }, result: "3" },
        { type: "field", field: { kind: "docVariable", name: "v" } },
        { type: "field", field: { kind: "docProperty", name: "Title" } },
        { type: "sectionPages" },
        { type: "field", field: { kind: "custom", instruction: "AUTHOR" }, result: "me" },
      ])
    })

    it("sets an outline level on any paragraph", () => {
      expect(paragraph((p) => p.outlineLevel(3)).formatting.outlineLevel).toBe(3)
    })

    it("registers a bookmark on the heading text", () => {
      const builder = section((s) => s.body.withHeading("Intro", 1, "intro"))
      const model = buildModel(builder)
      const p = asParagraph(model.sections[0].content[0] as never)

      expect(p.content[0].bookmarkAlias).toBe("intro")
      expect(model.bookmarkRegistry.get("intro").item).toBe("intro")
    })

    it("lets the callback customize the heading and closes it", () => {
      const content = body(section((s) => s.body.withHeading("Heading", 2, undefined, (p) => p.right().withText(" suffix")).withText("body")))

      expect(asParagraph(content[0]).formatting.align).toBe("right")
      expect(paragraphText(asParagraph(content[0]))).toBe("Heading suffix")
      expect(paragraphText(asParagraph(content[1]))).toBe("body")
    })
  })
})
