import { describe, expect, it } from "vitest"

import { pt } from "../../lib"
import { CharacterBuilder } from "../../lib/builder/character"
import { RTFFootnoteElement } from "../../lib/types"
import { FIXED_DATE, PNG_PICTURE, section } from "../helpers/fixtures"
import { asParagraph, buildModel, chunkText, paragraphText } from "./model"

/** Build the first chunk of a paragraph made of one chunk configured by `f` */
function chunk(f: (c: CharacterBuilder) => void) {
  const model = buildModel(section((s) => s.body.withParagraph((p) => p.withChunk(f))))

  return { model, chunk: asParagraph(model.sections[0].content[0] as never).content[0] }
}

function footnoteOf(f: (c: CharacterBuilder) => void): RTFFootnoteElement {
  const item = chunk(f).chunk.content.find((x) => x.type === "footnote")

  if (item?.type !== "footnote") {
    throw new Error("No footnote built")
  }
  return item
}

describe("FootnoteBuilder", () => {
  it("builds a footnote paragraph from text, chunks and pictures", () => {
    const footnote = footnoteOf((c) =>
      c.text("anchor").withFootnote((f) =>
        f
          .withText("see ")
          .withChunk((ch) => ch.italic().text("source"))
          .withPicture(PNG_PICTURE, { displayWidth: pt(5) })
      )
    )

    expect(footnote.endnote).toBe(false)
    expect(footnote.content.formatting).toEqual({ footnoteMark: true })
    expect(footnote.content.content.map(chunkText)).toEqual(["see ", "source", ""])
    expect(footnote.content.content[1].formatting).toEqual({ italic: true })
    expect(footnote.content.content[2].content[0]).toMatchObject({ type: "picture", picture: PNG_PICTURE })
  })

  it("builds endnotes", () => {
    expect(footnoteOf((c) => c.text("anchor").withEndnote((f) => f.withText("end"))).endnote).toBe(true)
  })

  it("uses a custom mark for both the reference and the note paragraph", () => {
    const footnote = footnoteOf((c) => c.text("anchor").withFootnote((f) => f.customMark("†").withText("dagger")))

    expect(footnote.customMark).toBe("†")
    expect(footnote.content.formatting.footnoteMark).toBe("†")
  })

  it("exposes its paragraph and emptiness", () => {
    chunk((c) =>
      c.text("anchor").withFootnote((f) => {
        expect(f.empty).toBe(true)
        f.withText("x")
        expect(f.empty).toBe(false)
        expect(paragraphText(f.paragraph.build()!)).toBe("x")
      })
    )
  })

  it("is created by the section content helpers after the anchor text", () => {
    const model = buildModel(section((s) => s.body.withText("Claim").withFootnote("[1]", "Reference")))
    const chunks = asParagraph(model.sections[0].content[0] as never).content

    expect(chunks.map(chunkText)).toEqual(["Claim", "[1]"])
    expect(chunks[1].content[1]).toMatchObject({ type: "footnote", endnote: false })
  })
})

describe("CommentBuilder", () => {
  it("builds a comment with author, timestamp and highlight mode", () => {
    const { chunk: built } = chunk((c) => {
      c.text("commented")
      c.comment.author("Ann").timestamp(FIXED_DATE).highlight("firstWord").withText("Remark")
    })

    expect(built.comment).toMatchObject({ alias: "cm1", author: "Ann", timestamp: FIXED_DATE, highlight: "firstWord" })
  })

  it("holds several paragraphs, links, footnotes and pictures", () => {
    const { chunk: built } = chunk((c) => {
      c.text("commented")
      c.comment
        .withText("first")
        .closeParagraph()
        .withText("second ")
        .withExternalLink("https://example.com", "site")
        .withBookmarkLink("anchor", " anchor")
        .closeParagraph()
        .withFootnote("noted", "footnote")
        .withEndnote(" end", "endnote")
        .withPicture(PNG_PICTURE)
    })
    const content = built.comment!.content

    expect(content.map(paragraphText)).toEqual(["first", "second site anchor", "noted end"])
    expect(content[2].content.flatMap((ch) => ch.content.map((x) => x.type))).toEqual(["text", "footnote", "text", "footnote", "picture"])
  })

  it("adds explicit paragraphs with newParagraph()", () => {
    const { chunk: built } = chunk((c) => {
      c.text("commented")
      c.comment.newParagraph().center().withText("centered")
    })

    expect(built.comment!.content[0].formatting.align).toBe("center")
  })

  it("is undefined when it has no content", () => {
    expect(
      chunk((c) => {
        c.text("x")
        c.comment.author("Ann").withText("")
      }).chunk.comment
    ).toBeUndefined()
  })

  it("exposes its paragraphs and emptiness", () => {
    chunk((c) => {
      c.text("x")
      expect(c.comment.empty).toBe(true)
      c.comment.withText("note")
      expect(c.comment.empty).toBe(false)
      expect(c.comment.children).toHaveLength(1)
    })
  })
})

describe("known bugs", () => {
  it.fails("bug: an empty footnote is still emitted", () => {
    const { chunk: built } = chunk((c) => c.text("anchor").withFootnote(() => {}))

    expect(built.content.map((x) => x.type)).toEqual(["text"])
  })

  it.fails("bug: customMark('') produces an empty custom mark that the validator rejects", () => {
    const footnote = footnoteOf((c) => c.text("anchor").withFootnote((f) => f.customMark("").withText("note")))

    expect(footnote.customMark).toBeUndefined()
  })

  it.fails("bug: CommentBuilder has no withChunk (demo/examples/comment.ts calls it)", () => {
    const { chunk: built } = chunk((c) => {
      c.text("commented")

      const comment = c.comment as unknown as { withChunk?: (f: (ch: CharacterBuilder) => void) => unknown }

      expect(typeof comment.withChunk).toBe("function")
      comment.withChunk!((ch) => ch.bold().text("bold note"))
    })

    expect(built.comment!.content[0].content[0].formatting).toEqual({ bold: true })
  })
})
