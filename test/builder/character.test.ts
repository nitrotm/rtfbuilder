import { describe, expect, it } from "vitest"

import { pt } from "../../lib"
import { CharacterBuilder } from "../../lib/builder/character"
import { FIXED_DATE, JPEG_PICTURE, section } from "../helpers/fixtures"
import { asParagraph, buildModel, noteParagraph, paragraphText } from "./model"

/** Build the chunks of a single paragraph made of the chunks configured by `f` */
function chunks(...fs: ((c: CharacterBuilder) => void)[]) {
  const builder = section((s) => s.body.withParagraph((p) => fs.forEach((f) => p.withChunk(f))))
  const model = buildModel(builder)

  return { model, chunks: asParagraph(model.sections[0].content[0] as never).content }
}

/** Build a single chunk configured by `f` */
function chunk(f: (c: CharacterBuilder) => void) {
  return chunks(f).chunks[0]
}

describe("CharacterBuilder", () => {
  describe("formatting", () => {
    it("sets fonts, sizes and spacing", () => {
      const c = chunk((c) =>
        c.text("x").style("default").language(1036).font("default").fontSize(pt(14)).kerning(pt(8)).characterSpacing(pt(1)).horizontalScaling(1.5)
      )

      expect(c.formatting).toEqual({
        styleAlias: "default",
        language: 1036,
        fontAlias: "default",
        fontSize: pt(14),
        kerning: pt(8),
        characterSpacing: pt(1),
        horizontalScaling: 1.5,
      })
    })

    it("sets emphasis with defaults for underline and strikethrough", () => {
      expect(chunk((c) => c.text("x").bold().italic().underline().strikethrough()).formatting).toEqual({
        bold: true,
        italic: true,
        underline: true,
        strikethrough: true,
      })
      expect(chunk((c) => c.text("x").underline("wave").strikethrough("double")).formatting).toEqual({ underline: "wave", strikethrough: "double" })
    })

    it("sets colors and flags (appending)", () => {
      expect(chunk((c) => c.text("x").color("auto").highlightColor("shadingbg").flags("superscript").flags("smallCaps")).formatting).toEqual({
        colorAlias: "auto",
        highlightColorAlias: "shadingbg",
        flags: ["superscript", "smallCaps"],
      })
    })

    it("merges arbitrary formatting with with()", () => {
      expect(chunk((c) => c.text("x").bold().with({ bold: false, italic: true })).formatting).toEqual({ bold: false, italic: true })
    })
  })

  describe("content", () => {
    it("adds text, ignoring empty strings", () => {
      expect(chunk((c) => c.text("a").text("").text("b")).content).toEqual([
        { type: "text", text: "a" },
        { type: "text", text: "b" },
      ])
    })

    it.each(["pageBreak", "lineBreak", "tab", "nonBreakingSpace", "nonBreakingHyphen", "optionalHyphen", "pageNumber", "totalPages", "date", "time"] as const)(
      "adds the %s special",
      (special) => {
        expect(chunk((c) => c.special(special)).content).toEqual([{ type: special }])
      }
    )

    it("adds a picture with formatting", () => {
      expect(chunk((c) => c.picture(JPEG_PICTURE, { displayHeight: pt(10), cropTop: 1 })).content).toEqual([
        { type: "picture", picture: JPEG_PICTURE, formatting: { displayHeight: pt(10), cropTop: 1 } },
      ])
    })

    it("is dropped when it has no content", () => {
      const { chunks: built } = chunks(
        (c) => c.bold(),
        (c) => c.text("kept")
      )

      expect(built).toHaveLength(1)
      expect(built[0].content).toEqual([{ type: "text", text: "kept" }])
    })

    it("exposes its paragraph and emptiness", () => {
      chunk((c) => {
        expect(c.empty).toBe(true)
        c.text("x")
        expect(c.empty).toBe(false)
        expect(c.paragraph.lastChunk).toBe(c)
      })
    })
  })

  describe("footnotes", () => {
    it("adds a footnote whose paragraph carries the footnote mark", () => {
      const c = chunk((c) => c.text("anchor").withFootnote((f) => f.withText("note")))
      const footnote = c.content[1]

      if (footnote.type !== "footnote") throw new Error("expected footnote")
      expect(footnote.endnote).toBe(false)
      expect(footnote.customMark).toBeUndefined()
      expect(noteParagraph(footnote).formatting).toEqual({ footnoteMark: true })
      expect(paragraphText(noteParagraph(footnote))).toBe("note")
    })

    it("adds an endnote with a custom mark", () => {
      const c = chunk((c) => c.text("anchor").withEndnote((f) => f.customMark("*").withText("end")))

      expect(c.content[1]).toMatchObject({ type: "footnote", endnote: true, customMark: "*", content: [{ formatting: { footnoteMark: "*" } }] })
    })
  })

  describe("bookmarks and links", () => {
    it("registers a bookmark on the document and references it", () => {
      const { model, chunks: built } = chunks((c) => c.text("target").bookmark("anchor", "Anchor name"))

      expect(built[0].bookmarkAlias).toBe("anchor")
      expect(model.bookmarkRegistry.get("anchor").item).toBe("Anchor name")
    })

    it("current behavior: registers the bookmark even when the chunk is dropped for being empty", () => {
      const { model, chunks: built } = chunks((c) => c.bookmark("orphan"))

      expect(built).toEqual([])
      expect(model.bookmarkRegistry.has("orphan")).toBe(true)
    })

    it("links to a bookmark or an external URL", () => {
      expect(chunk((c) => c.text("x").bookmarkLink("anchor")).link).toEqual({ type: "bookmark", bookmarkAlias: "anchor" })
      expect(chunk((c) => c.text("x").externalLink("https://example.com")).link).toEqual({ type: "external", url: "https://example.com" })
    })

    it.each([
      [[], "mailto:a@b.c"],
      [["Hi there"], "mailto:a@b.c?subject=Hi%20there"],
      [[undefined, "Line & more"], "mailto:a@b.c?body=Line%20%26%20more"],
      [["S", "B"], "mailto:a@b.c?subject=S&body=B"],
    ] as [(string | undefined)[], string][])("builds an email link %#", (args, url) => {
      expect(chunk((c) => c.text("mail").emailLink("a@b.c", ...args)).link).toEqual({ type: "external", url })
    })
  })

  describe("comments", () => {
    it("attaches a comment and registers it on the document", () => {
      const { model, chunks: built } = chunks((c) => {
        c.text("commented")
        c.comment.author("Ann").timestamp(FIXED_DATE).highlight("firstWord").withText("Remark")
      })
      const comment = built[0].comment!

      expect(comment).toMatchObject({ alias: "cm1", author: "Ann", timestamp: FIXED_DATE, highlight: "firstWord" })
      expect(comment.content.map(paragraphText)).toEqual(["Remark"])
      expect(model.commentRegistry.get("cm1").item).toEqual(comment)
    })

    it("highlights the whole chunk by default", () => {
      expect(chunk((c) => c.text("x").comment.withText("note")).comment?.highlight).toBe("all")
    })

    it("has no comment when the comment is empty", () => {
      const { model, chunks: built } = chunks((c) => {
        c.text("x")
        c.comment.author("Ann")
      })

      expect(built[0].comment).toBeUndefined()
      expect(model.commentRegistry.size).toBe(0)
    })
  })
})
