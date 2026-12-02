import { beforeEach, describe, expect, it, vi } from "vitest"

import { AbstractRichTextDocument, RichTextDocumentModel, RichTextDocumentOptions } from "../../lib/document"
import {
  createBuilderFromSimpleHtml,
  HTML_STYLE_CODE,
  HTML_STYLE_COMMENT,
  HTML_STYLE_H1,
  HTML_STYLE_HYPERLINK,
  HTML_STYLE_LIST,
  HTML_STYLE_NORMAL,
  HTML_STYLE_QUOTE,
  HTML_STYLE_TABLE,
  HTML_STYLE_TERM,
  HTML_STYLE_DEFINITION,
  HTML_FONT_MONOSPACE,
  HtmlConverterOptions,
} from "../../lib/html"
import { RTFCharacterElement, RTFElement, RTFParagraphElement, RTFTableElement } from "../../lib/types"
import { createPictureDataFromImage, pt } from "../../lib/utils"
import { RTF_DOCUMENT_VALIDATOR } from "../../lib/validation"
import { JPEG_PICTURE, PNG_PICTURE, section } from "../helpers/fixtures"
import { DOMS, HAPPY_DOM, HtmlDom, page, XMLDOM } from "../helpers/html"
import { packageProblems, renderDocx } from "../helpers/ooxml"
import { assertWellFormed, plainText, renderRtf } from "../helpers/rtf"

// Image encoding needs a real canvas: replace it, keep the rest of utils
vi.mock("../../lib/utils", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/utils")>()),
  createPictureDataFromImage: vi.fn(async () => PNG_PICTURE),
}))

/** Document whose render() exposes the model built from a builder */
class ModelDocument extends AbstractRichTextDocument<RichTextDocumentModel> {
  constructor(options: Partial<RichTextDocumentOptions> = {}) {
    super(options)
  }

  render(): RichTextDocumentModel {
    return this.model
  }
}

/** Convert a body fragment with the given DOM and return the validated model */
async function convert(dom: HtmlDom, body: string, options: Partial<HtmlConverterOptions> = {}): Promise<RichTextDocumentModel> {
  const builder = await createBuilderFromSimpleHtml(dom.parse(page(body)), options)

  return builder.buildInto(new ModelDocument({ validator: RTF_DOCUMENT_VALIDATOR })).render()
}

/** Paragraphs of the body in document order (lists and other containers are flattened, tables are skipped) */
function paragraphs(model: RichTextDocumentModel): RTFParagraphElement[] {
  const result: RTFParagraphElement[] = []

  function visit(elements: (RTFElement | { type: "columnBreak" })[]) {
    for (const element of elements) {
      if (element.type === "paragraph") {
        result.push(element)
      } else if (element.type === "container") {
        visit(element.content)
      }
    }
  }
  for (const section of model.sections) {
    visit(section.content)
  }
  return result
}

function tables(model: RichTextDocumentModel): RTFTableElement[] {
  return model.sections.flatMap((section) => section.content.filter((element): element is RTFTableElement => element.type === "table"))
}

/** Text of a chunk: line breaks as "\n", non-breaking spaces as U+00A0, pictures as "[picture]" */
function chunkText(chunk: RTFCharacterElement): string {
  return chunk.content
    .map((item) => {
      switch (item.type) {
        case "text":
          return item.text
        case "lineBreak":
          return "\n"
        case "nonBreakingSpace":
          return "\u00a0"
        case "picture":
          return "[picture]"
        case "footnote":
          return ""
        default:
          return `[${item.type}]`
      }
    })
    .join("")
}

function text(paragraph: RTFParagraphElement): string {
  return paragraph.content.map(chunkText).join("")
}

/** Chunks with visible content (ignores empty chunks) */
function chunks(paragraph: RTFParagraphElement): RTFCharacterElement[] {
  return paragraph.content.filter((chunk) => chunk.content.length > 0)
}

beforeEach(() => {
  vi.mocked(createPictureDataFromImage).mockClear()
})

describe.each(DOMS)("createBuilderFromSimpleHtml ($name)", (dom) => {
  it("registers the html styles and colors", async () => {
    const model = await convert(dom, "")

    for (let level = 1; level <= 6; level++) {
      expect(model.styleRegistry.get(`heading ${level}`).item).toMatchObject({
        type: "paragraph",
        paragraphFormatting: { outlineLevel: level - 1, flags: ["keepNext"] },
        characterFormatting: { bold: true },
      })
    }
    for (const alias of [HTML_STYLE_NORMAL, HTML_STYLE_CODE, HTML_STYLE_QUOTE, HTML_STYLE_LIST, HTML_STYLE_TABLE, HTML_STYLE_COMMENT]) {
      expect(model.styleRegistry.get(alias).item.type).toBe("paragraph")
    }
    expect(model.styleRegistry.get(HTML_STYLE_HYPERLINK).item).toMatchObject({
      type: "character",
      characterFormatting: { colorAlias: "hyperlink", underline: true },
    })
    expect(model.colorRegistry.get("hyperlink").item).toEqual({ red: 0, green: 0, blue: 255 })
    expect(model.colorRegistry.has("hr")).toBe(true)
  })

  it("produces a single empty section for an empty body", async () => {
    const model = await convert(dom, "")

    expect(model.sections).toHaveLength(1)
    expect(model.sections[0].content).toEqual([])
  })

  it("maps headings h1-h6 to heading styles", async () => {
    const model = await convert(dom, "<h1>One</h1><h2>Two</h2><h3>Three</h3><h4>Four</h4><h5>Five</h5><h6>Six</h6>")

    expect(paragraphs(model).map((p) => [p.formatting.styleAlias, text(p)])).toEqual([
      [HTML_STYLE_H1, "One"],
      ["heading 2", "Two"],
      ["heading 3", "Three"],
      ["heading 4", "Four"],
      ["heading 5", "Five"],
      ["heading 6", "Six"],
    ])
  })

  it("maps p, pre and blockquote to paragraph styles", async () => {
    const model = await convert(dom, "<p>para</p><pre>code</pre><blockquote>quote</blockquote>")

    expect(paragraphs(model).map((p) => [p.formatting.styleAlias, text(p)])).toEqual([
      [HTML_STYLE_NORMAL, "para"],
      [HTML_STYLE_CODE, "code"],
      [HTML_STYLE_QUOTE, "quote"],
    ])
  })

  it("turns root-level span and a into their own normal paragraphs", async () => {
    const model = await convert(dom, '<span>first</span><a href="https://example.com/">second</a>')

    expect(paragraphs(model).map((p) => [p.formatting.styleAlias, text(p)])).toEqual([
      [HTML_STYLE_NORMAL, "first"],
      [HTML_STYLE_NORMAL, "second"],
    ])
  })

  it("collapses whitespace inside text", async () => {
    const model = await convert(dom, "<p>a   b\t\tc</p>")

    expect(text(paragraphs(model)[0])).toBe("a b c")
  })

  it("collapses whitespace across inline elements", async () => {
    const model = await convert(dom, "<p> a <b> b </b> c <i>x</i> <i>y</i> </p><p>one<br/> two</p><p>cl<cite> source </cite></p>")
    const [first, second, third] = paragraphs(model)

    expect([text(first), text(second), text(third)]).toEqual(["a b c x y", "one\ntwo", "cl"])
    expect(third.content.find((chunk) => chunk.comment !== undefined)!.comment!.content.map(text)).toEqual(["source"])
  })

  it("maps inline formatting elements to character formatting", async () => {
    const model = await convert(dom, "<p><b>B</b><strong>S</strong><i>I</i><em>E</em><u>U</u><s>X</s><sub>1</sub><sup>2</sup></p>")
    const result = chunks(paragraphs(model)[0]).map((chunk) => [chunkText(chunk), chunk.formatting])

    expect(result).toEqual([
      ["B", { bold: true }],
      ["S", { bold: true }],
      ["I", { italic: true }],
      ["E", { italic: true }],
      ["U", { underline: true }],
      ["X", { strikethrough: true }],
      ["1", { flags: ["subscript"] }],
      ["2", { flags: ["superscript"] }],
    ])
  })

  it("combines nested inline formatting, the innermost sub/sup winning", async () => {
    const model = await convert(dom, "<p><b><i>both</i></b><sup><sub>low</sub></sup></p>")
    const [both, low] = chunks(paragraphs(model)[0])

    expect(both.formatting).toEqual({ bold: true, italic: true })
    expect(low.formatting).toEqual({ flags: ["subscript"] })
  })

  it("maps external links to hyperlink chunks", async () => {
    const model = await convert(dom, '<p><a href="https://example.com/x?y=1">site</a></p>')
    const [link] = chunks(paragraphs(model)[0])

    expect(chunkText(link)).toBe("site")
    expect(link.link).toEqual({ type: "external", url: "https://example.com/x?y=1" })
    expect(link.formatting.styleAlias).toBe(HTML_STYLE_HYPERLINK)
  })

  it("maps #fragment links to bookmark links and registers element ids as bookmarks", async () => {
    const model = await convert(dom, '<h2 id="sec">Title</h2><p><a href="#sec">go</a></p>')
    const [link] = chunks(paragraphs(model)[1])

    expect(model.bookmarkRegistry.has("sec")).toBe(true)
    expect(link.link).toEqual({ type: "bookmark", bookmarkAlias: "sec" })
    expect(chunkText(link)).toBe("go")
  })

  it("converts each nested list into a list of its own, one level below its item, with its own format", async () => {
    const model = await convert(dom, "<ul><li>one</li><li>two<ol><li>sub</li></ol></li></ul>")
    const items = paragraphs(model)
    const listAlias = items[0].formatting.listAlias!
    const nestedAlias = items[2].formatting.listAlias!

    expect(nestedAlias).not.toBe(listAlias)
    expect(items.map((p) => [text(p), p.formatting.listLevel, p.formatting.listItem, p.formatting.listAlias])).toEqual([
      ["one", 0, true, listAlias],
      ["two", 0, true, listAlias],
      ["sub", 1, true, nestedAlias],
    ])
    expect(model.listRegistry.get(listAlias).item.levels[0].format).toBe("bullet")
    expect(model.listRegistry.get(nestedAlias).item.levels[1].format).toBe("decimal")
    expect(items.map((p) => p.formatting.styleAlias)).toEqual([HTML_STYLE_LIST, HTML_STYLE_LIST, HTML_STYLE_LIST])
    expect(chunks(items[0])[0].formatting.styleAlias).toBeUndefined()
  })

  it("uses a decimal format for ordered lists", async () => {
    const model = await convert(dom, "<ol><li>first</li></ol>")
    const [item] = paragraphs(model)

    expect(model.listRegistry.get(item.formatting.listAlias!).item.levels[0].format).toBe("decimal")
  })

  it("ignores list children that are not li elements", async () => {
    const model = await convert(dom, "<ul> <li>a</li> text <li>b</li></ul>")

    expect(paragraphs(model).map(text)).toEqual(["a", "b"])
  })

  it("converts tables, with thead rows as repeated header rows", async () => {
    const model = await convert(
      dom,
      "<table><thead><tr><th>H1</th><th>H2</th></tr></thead><tbody><tr><td>a</td><td>b</td></tr></tbody><tfoot><tr><td>f</td><td>g</td></tr></tfoot></table>"
    )
    const [table] = tables(model)

    expect(table.rows.map((row) => row.formatting.flags)).toEqual([["repeatHeader"], [], []])
    expect(table.rows.map((row) => row.cells.map((cell) => text(cell.content[0] as RTFParagraphElement)))).toEqual([
      ["H1", "H2"],
      ["a", "b"],
      ["f", "g"],
    ])
    expect((table.rows[1].cells[0].content[0] as RTFParagraphElement).formatting.styleAlias).toBe(HTML_STYLE_TABLE)
    expect(chunks(table.rows[1].cells[0].content[0] as RTFParagraphElement)[0].formatting.styleAlias).toBeUndefined()
  })

  it("converts hr into an empty paragraph with a bottom border", async () => {
    const model = await convert(dom, "<p>above</p><hr/><p>below</p>")
    const hr = paragraphs(model)[1]

    expect(text(hr)).toBe("")
    expect(hr.formatting.borders?.bottom).toMatchObject({ style: "single", colorAlias: "hr" })
  })

  it("converts br inside a paragraph into a line break", async () => {
    const model = await convert(dom, "<p>one<br/>two</p>")

    expect(text(paragraphs(model)[0])).toBe("one\ntwo")
  })

  it("attaches cite elements as comments on the preceding chunk", async () => {
    const model = await convert(dom, "<p>Some <b>claim</b><cite>the source</cite></p>")
    const commented = paragraphs(model)[0].content.filter((chunk) => chunk.comment !== undefined)

    expect(commented).toHaveLength(1)
    expect(chunkText(commented[0])).toBe("claim")
    expect(commented[0].comment).toMatchObject({ highlight: "firstWord" })
    expect(commented[0].comment!.content.map(text)).toEqual(["the source"])
    expect(model.commentRegistry.size).toBe(1)
  })

  it("inserts a mark before a cite in an empty paragraph", async () => {
    const model = await convert(dom, '<p><cite data-mark="*">note</cite></p><p><cite>other</cite></p>')
    const [withMark, withDagger] = paragraphs(model)

    expect(text(withMark)).toBe("*")
    expect(text(withDagger)).toBe("†")
  })

  it("adds an img inside a cite to the comment, not the main paragraph", async () => {
    const model = await convert(dom, '<p>claim<cite>see <img src="x.png"/></cite></p>')
    const [paragraph] = paragraphs(model)
    const comment = paragraph.content.find((chunk) => chunk.comment !== undefined)!.comment!

    expect(paragraph.content.flatMap((chunk) => chunk.content).some((item) => item.type === "picture")).toBe(false)
    expect(comment.content.flatMap((p) => p.content.flatMap((chunk) => chunk.content)).some((item) => item.type === "picture")).toBe(true)
  })

  it("converts img into a picture encoded as jpeg", async () => {
    const model = await convert(dom, '<p>before<img src="x.png"/>after</p>')
    const pictures = paragraphs(model)[0]
      .content.flatMap((chunk) => chunk.content)
      .filter((item) => item.type === "picture")

    expect(createPictureDataFromImage).toHaveBeenCalledTimes(1)
    expect(vi.mocked(createPictureDataFromImage).mock.calls[0][1]).toBe("jpeg")
    expect(pictures).toHaveLength(1)
    expect(pictures[0]).toMatchObject({ picture: PNG_PICTURE })
  })

  it("renders a rich page to valid RTF and DOCX", async () => {
    const builder = await createBuilderFromSimpleHtml(
      dom.parse(
        page(
          '<h1 id="top">Title</h1><p>Text <b>bold</b> <i>italic</i> <a href="https://example.com/">link</a> <a href="#top">up</a><cite>source</cite></p>' +
            "<ul><li>one</li><li>two<ul><li>nested</li></ul></li></ul><ol><li>first</li></ol>" +
            "<table><thead><tr><th>H</th></tr></thead><tbody><tr><td>c</td></tr></tbody></table>" +
            '<pre>code</pre><blockquote>quote</blockquote><hr/><p>image <img src="x.png"/></p>'
        )
      )
    )
    const rtf = renderRtf(builder)

    assertWellFormed(rtf)
    expect(plainText(rtf)).toContain("Title")
    expect(plainText(rtf)).toContain("nested")
    expect(packageProblems(renderDocx(builder))).toEqual([])
  })

  describe("regressions", () => {
    it("keeps spaces around inline elements", async () => {
      const model = await convert(dom, "<p>a <b>b</b> c</p>")

      expect(text(paragraphs(model)[0])).toBe("a b c")
    })

    it("trims leading and trailing whitespace of a paragraph", async () => {
      const model = await convert(dom, "<p>\n  Hello world\n</p>")

      expect(text(paragraphs(model)[0])).toBe("Hello world")
    })

    it("trims trailing whitespace of a list item", async () => {
      const model = await convert(dom, "<ul><li>one </li></ul>")

      expect(text(paragraphs(model)[0])).toBe("one")
    })

    it("accepts an id on an element with several text nodes", async () => {
      await expect(convert(dom, '<p id="x">a <b>b</b></p>')).resolves.toBeDefined()
    })

    it("places bookmarks from id attributes in the content", async () => {
      const model = await convert(dom, '<h2 id="sec">Title</h2>')

      expect(paragraphs(model)[0].content.some((chunk) => chunk.bookmarkAlias === "sec")).toBe(true)
    })

    it("places each bookmark once, on the first content of its element", async () => {
      const model = await convert(dom, '<p id="x">a <b>b</b></p><p><a id="y" href="https://example.com/">link</a> <img id="z" src="x.png"/></p>')
      const bookmarked = paragraphs(model).flatMap((p) =>
        p.content.filter((chunk) => chunk.bookmarkAlias !== undefined).map((chunk) => [chunk.bookmarkAlias, chunkText(chunk), chunk.link?.type])
      )

      expect(bookmarked).toEqual([
        ["x", "a ", undefined],
        ["y", "link", "external"],
        ["z", "[picture]", undefined],
      ])
    })

    it("keeps the line breaks of pre", async () => {
      const model = await convert(dom, "<pre>line1\nline2</pre>")

      expect(text(paragraphs(model)[0])).toBe("line1\nline2")
    })

    it("keeps the white space of pre, as line breaks and tabs, without its first and last line break", async () => {
      const model = await convert(dom, "<pre>\nif (x) {\n\treturn  <b>y</b>\n}\n</pre>")

      expect(text(paragraphs(model)[0])).toBe("if (x) {\n[tab]return  y\n}")
    })

    it("keeps non-breaking spaces", async () => {
      const model = await convert(dom, "<p>a&#160;&#160;b</p>")

      expect(text(paragraphs(model)[0])).toBe("a\u00a0\u00a0b")
    })

    it("keeps paragraphs nested in a blockquote apart", async () => {
      const model = await convert(dom, "<blockquote><p>one</p><p>two</p></blockquote>")

      expect(paragraphs(model).map(text)).toEqual(["one", "two"])
    })

    it("quotes the blocks and the inline content of a blockquote in separate paragraphs", async () => {
      const model = await convert(
        dom,
        "<blockquote>\n  intro <b>bold</b>\n  <p>para</p>\n  <blockquote><p>nested</p></blockquote>\n  <ul><li>item</li></ul>\n  outro\n</blockquote>"
      )

      expect(paragraphs(model).map((p) => [p.formatting.styleAlias, text(p)])).toEqual([
        [HTML_STYLE_QUOTE, "intro bold"],
        [HTML_STYLE_QUOTE, "para"],
        [HTML_STYLE_QUOTE, "nested"],
        [HTML_STYLE_LIST, "item"],
        [HTML_STYLE_QUOTE, "outro"],
      ])
    })

    it("puts text after a block element in a new paragraph", async () => {
      const model = await convert(dom, "<p>one</p>two")

      expect(paragraphs(model).map(text)).toEqual(["one", "two"])
    })

    it("keeps attaching a root-level cite to the previous paragraph", async () => {
      const model = await convert(dom, "<h1>one</h1> two <pre>three</pre><p>claim</p><cite>source</cite>")
      const result = paragraphs(model)

      expect(result.map(text)).toEqual(["one", "two", "three", "claim"])
      expect(result[3].content.find((chunk) => chunk.comment !== undefined)!.comment!.content.map(text)).toEqual(["source"])
    })

    it("keeps root-level inline formatting", async () => {
      const model = await convert(dom, "<b>bold</b>")

      expect(chunks(paragraphs(model)[0])[0].formatting.bold).toBe(true)
    })

    it("converts a root-level img", async () => {
      const model = await convert(dom, '<img src="x.png"/>')

      expect(
        paragraphs(model)
          .flatMap((p) => p.content.flatMap((chunk) => chunk.content))
          .some((item) => item.type === "picture")
      ).toBe(true)
    })

    it("groups root-level text and inline elements into one paragraph between blocks", async () => {
      const model = await convert(dom, "<p>first</p>\n text <b>bold</b> <i>it</i> more \n<p>last</p>")
      const result = paragraphs(model)

      expect(result.map(text)).toEqual(["first", "text bold it more", "last"])
      expect(chunks(result[1]).map((chunk) => [chunkText(chunk), chunk.formatting])).toEqual([
        ["text ", {}],
        ["bold", { bold: true }],
        [" ", {}],
        ["it", { italic: true }],
        [" more", {}],
      ])
    })

    it("formats comment paragraphs with the comment paragraph style", async () => {
      const model = await convert(dom, "<p>claim<cite>source</cite></p>")
      const comment = paragraphs(model)[0].content.find((chunk) => chunk.comment !== undefined)!.comment!
      const styleAlias = comment.content[0].formatting.styleAlias

      expect(styleAlias === undefined || model.styleRegistry.get(styleAlias).item.type === "paragraph").toBe(true)
      expect(styleAlias).toBe(HTML_STYLE_COMMENT)
      expect(comment.content[0].content.map((chunk) => chunk.formatting.styleAlias)).toEqual([undefined])
    })

    it.each([
      ["a list item", '<ul><li id="target">entry</li></ul>', "entry"],
      ["a list", '<ol id="target"><li>entry</li></ol>', "entry"],
      ["a table", '<table id="target"><tr><td>entry</td></tr></table>', "entry"],
      ["a table cell", '<table><tr><td id="target">entry</td></tr></table>', "entry"],
      ["a division", '<div id="target"><p>entry</p></div>', "entry"],
      ["a blockquote", '<blockquote id="target"><p>entry</p></blockquote>', "entry"],
      ["an empty anchor before a heading", '<a id="target"></a><h2>entry</h2>', "entry"],
    ])("bookmarks the first content of %s with its id, so links to it resolve", async (_, html, bookmarked) => {
      const model = await convert(dom, `${html}<p><a href="#target">go</a></p>`)
      const allChunks = [
        ...paragraphs(model).flatMap((p) => p.content),
        ...tables(model).flatMap((t) => t.rows.flatMap((r) => r.cells.flatMap((c) => c.content.flatMap((p) => (p.type === "paragraph" ? p.content : []))))),
      ]
      const link = allChunks.find((chunk) => chunkText(chunk) === "go")!

      expect(model.bookmarkRegistry.has("target")).toBe(true)
      expect(allChunks.find((chunk) => chunk.bookmarkAlias === "target") && chunkText(allChunks.find((chunk) => chunk.bookmarkAlias === "target")!)).toBe(
        bookmarked
      )
      expect(link.link).toEqual({ type: "bookmark", bookmarkAlias: "target" })
    })

    it("shares one bookmark between the ids of nested elements starting with the same content", async () => {
      const model = await convert(dom, '<div id="outer"><p id="inner">text</p></div><p><a href="#outer">a</a> <a href="#inner">b</a></p>')

      expect(model.bookmarkRegistry.index("outer")).toBe(model.bookmarkRegistry.index("inner"))
      expect(chunks(paragraphs(model)[1]).map((chunk) => chunk.link)).toEqual([
        { type: "bookmark", bookmarkAlias: "outer" },
        undefined,
        { type: "bookmark", bookmarkAlias: "inner" },
      ])
    })

    it("ignores duplicate ids instead of failing", async () => {
      const model = await convert(dom, '<p id="x">one</p><p id="x">two</p><p><a href="#x">go</a></p>')

      expect(paragraphs(model).map(text)).toEqual(["one", "two", "go"])
      expect(paragraphs(model)[0].content[0].bookmarkAlias).toBe("x")
    })

    it("drops a link to a missing anchor, keeping its text, so that the document renders", async () => {
      const html = '<p>see <a href="#nowhere">there</a> and <a href="#">top</a></p>'
      const model = await convert(dom, html)
      const linkChunks = chunks(paragraphs(model)[0]).filter((chunk) => chunkText(chunk) === "there" || chunkText(chunk) === "top")
      const builder = await createBuilderFromSimpleHtml(dom.parse(page(html)))

      expect(text(paragraphs(model)[0])).toBe("see there and top")
      expect(linkChunks.map((chunk) => [chunk.link, chunk.formatting.styleAlias])).toEqual([
        [undefined, undefined],
        [undefined, undefined],
      ])
      expect(plainText(renderRtf(builder))).toBe("see there and top")
      expect(packageProblems(renderDocx(builder))).toEqual([])
    })

    it("resolves percent-encoded fragment links to non-ASCII ids", async () => {
      const model = await convert(dom, '<h2 id="café">Title</h2><p><a href="#caf%C3%A9">go</a></p>')

      expect(chunks(paragraphs(model)[1])[0].link).toEqual({ type: "bookmark", bookmarkAlias: "café" })
    })

    it("loads images with the loadImage option", async () => {
      const loadImage = vi.fn(async () => JPEG_PICTURE)
      const model = await convert(dom, '<p><img src="x.png"/></p>', { loadImage })
      const items = paragraphs(model)[0].content.flatMap((chunk) => chunk.content)

      expect(loadImage).toHaveBeenCalledTimes(1)
      expect(createPictureDataFromImage).not.toHaveBeenCalled()
      expect(items).toMatchObject([{ type: "picture", picture: JPEG_PICTURE }])
    })

    it("writes the alternative text of an image that cannot be loaded, or skips it", async () => {
      const model = await convert(dom, '<p>a <img src="x.png" alt=" a  diagram "/> b<img src="y.png"/></p>', { loadImage: async () => null })

      expect(text(paragraphs(model)[0])).toBe("a a diagram b")
    })

    it("does not fail when the default image loader cannot draw the image (no DOM canvas)", async () => {
      vi.mocked(createPictureDataFromImage).mockRejectedValueOnce(new ReferenceError("HTMLImageElement is not defined"))

      const model = await convert(dom, '<p><img src="x.png" alt="logo"/></p>')

      expect(text(paragraphs(model)[0])).toBe("logo")
    })

    it("writes code, kbd, samp and pre in a monospace font", async () => {
      const model = await convert(dom, "<p><code>a</code> <kbd>b</kbd> <samp>c</samp></p><pre>d</pre>")
      const [paragraph, pre] = paragraphs(model)

      expect(chunks(paragraph).map((chunk) => [chunkText(chunk), chunk.formatting.fontAlias])).toEqual([
        ["a", HTML_FONT_MONOSPACE],
        [" ", undefined],
        ["b", HTML_FONT_MONOSPACE],
        [" ", undefined],
        ["c", HTML_FONT_MONOSPACE],
      ])
      expect(model.styleRegistry.get(pre.formatting.styleAlias!).item.characterFormatting?.fontAlias).toBe(HTML_FONT_MONOSPACE)
      expect(model.fontRegistry.get(HTML_FONT_MONOSPACE).item).toMatchObject({ name: "Courier New", pitch: "fixed" })
    })

    it("maps mark to a yellow highlight, del and strike to a strikethrough and ins to an underline", async () => {
      const model = await convert(dom, "<p><mark>m</mark><del>d</del><strike>s</strike><ins>i</ins></p>")

      expect(chunks(paragraphs(model)[0]).map((chunk) => chunk.formatting)).toEqual([
        { highlight: "yellow" },
        { strikethrough: true },
        { strikethrough: true },
        { underline: true },
      ])
    })

    it("keeps root-level code and mark inline, in the paragraph of the text around them", async () => {
      const model = await convert(dom, "run <code>npm</code> <mark>now</mark>")

      expect(paragraphs(model).map(text)).toEqual(["run npm now"])
    })

    it("draws the borders of tables, bolds header cells and aligns cells", async () => {
      const model = await convert(
        dom,
        '<table><tr><th>H</th></tr><tr><td align="right">r</td></tr><tr><td style="color: red; text-align: center">c</td></tr></table>'
      )
      const [table] = tables(model)
      const paragraphOf = (row: number) => table.rows[row].cells[0].content[0] as RTFParagraphElement

      expect(Object.keys(table.formatting.borders!).sort()).toEqual(["bottom", "horizontal", "left", "right", "top", "vertical"])
      expect(chunks(paragraphOf(0))[0].formatting.bold).toBe(true)
      expect([paragraphOf(1).formatting.align, paragraphOf(2).formatting.align]).toEqual(["right", "center"])
    })

    it("merges cells spanning columns and rows", async () => {
      const model = await convert(
        dom,
        '<table><tr><td colspan="2">wide</td><td rowspan="2">tall</td></tr><tr><td>a</td><td>b</td></tr><tr><td rowspan="2" colspan="2">big</td><td>c</td></tr><tr><td>d</td></tr></table>'
      )
      const [table] = tables(model)

      expect(table.rows.map((row) => row.cells.map((cell) => [cell.formatting.hspan ?? "-", cell.formatting.vspan ?? "-"]))).toEqual([
        [
          ["first", "-"],
          ["next", "-"],
          ["-", "first"],
        ],
        [
          ["-", "-"],
          ["-", "-"],
          ["-", "next"],
        ],
        [
          ["first", "first"],
          ["next", "first"],
          ["-", "-"],
        ],
        [
          ["first", "next"],
          ["next", "next"],
          ["-", "-"],
        ],
      ])
      expect(table.rows[3].cells.map((cell) => cell.content.map((p) => text(p as RTFParagraphElement)).join())).toEqual(["", "", "d"])
    })

    it("renders merged cells consistently in both formats", async () => {
      const builder = await createBuilderFromSimpleHtml(
        dom.parse(page('<table><tr><td colspan="2">wide</td></tr><tr><td rowspan="2">tall</td><td>a</td></tr><tr><td>b</td></tr></table>'))
      )

      assertWellFormed(renderRtf(builder))
      expect(packageProblems(renderDocx(builder))).toEqual([])
    })

    it("writes one paragraph per block in list items and table cells", async () => {
      const model = await convert(dom, "<ul><li><p>one</p><p>two</p></li></ul><table><tr><td><p>a</p><p>b</p></td></tr></table>")
      const items = paragraphs(model)
      const cell = tables(model)[0].rows[0].cells[0]

      expect(items.map((p) => [text(p), p.formatting.listItem])).toEqual([
        ["one", true],
        ["two", false],
      ])
      expect(cell.content.map((p) => text(p as RTFParagraphElement))).toEqual(["a", "b"])
    })

    it("converts definition lists into bold terms and indented definitions", async () => {
      const model = await convert(dom, "<dl><dt>term</dt><dd>definition</dd><dd><p>more</p></dd></dl>")

      expect(paragraphs(model).map((p) => [p.formatting.styleAlias, text(p)])).toEqual([
        [HTML_STYLE_TERM, "term"],
        [HTML_STYLE_DEFINITION, "definition"],
        [HTML_STYLE_DEFINITION, "more"],
      ])
      expect(model.styleRegistry.get(HTML_STYLE_TERM).item.characterFormatting?.bold).toBe(true)
    })

    it("converts figures and table captions into paragraphs of their own", async () => {
      const model = await convert(
        dom,
        '<figure><img src="x.png"/><figcaption>Figure 1</figcaption></figure><table><caption>Table 1</caption><tr><td>c</td></tr></table>'
      )

      expect(paragraphs(model).map(text)).toEqual(["[picture]", "Figure 1", "Table 1"])
      expect(
        paragraphs(model)
          .map((p) => p.formatting.styleAlias)
          .slice(1)
      ).toEqual(["caption", "caption"])
      expect(tables(model)[0].formatting.caption).toBe("Table 1")
      expect(model.styleRegistry.get("caption").item.characterFormatting).toEqual({ italic: true, fontSize: pt(10) })
    })

    it("maps the lang and dir attributes to the languages and directions of the text", async () => {
      const model = await convert(dom, '<p dir="rtl" lang="ar">مرحبا <span lang="fr-CH">bonjour</span> <span dir="ltr">abc</span></p><p lang="bad tag">x</p>')
      const [rtl, plain] = paragraphs(model)

      expect(rtl.formatting.rtl).toBe(true)
      expect(chunks(rtl).map((chunk) => [chunkText(chunk).trim(), chunk.formatting.language, chunk.formatting.rtl])).toEqual([
        ["مرحبا", "ar", true],
        ["bonjour", "fr-CH", true],
        ["", "ar", true],
        ["abc", "ar", false],
      ])
      expect(chunks(plain).map((chunk) => chunk.formatting.language)).toEqual([undefined])
    })

    it("converts a table in a table cell into a nested table", async () => {
      const model = await convert(dom, "<table><tr><td>a<table><tr><td>n1</td><td>n2</td></tr></table></td></tr></table>")
      const content = tables(model)[0].rows[0].cells[0].content
      const nested = content.find((element): element is RTFTableElement => element.type === "table")!

      expect(content.map((element) => element.type)).toEqual(["paragraph", "table"])
      expect(nested.formatting.nestedLevel).toBe(1)
      expect(nested.rows[0].cells.map((cell) => text(cell.content[0] as RTFParagraphElement))).toEqual(["n1", "n2"])
    })

    it("writes the alternative text and title of images", async () => {
      const model = await convert(dom, '<p><img src="x.png" alt=" a  diagram " title="Flow"/><img src="y.png"/></p>', { loadImage: async () => JPEG_PICTURE })
      const items = paragraphs(model)[0].content.flatMap((chunk) => chunk.content)

      expect(items.map((item) => item.type === "picture" && item.formatting)).toEqual([{ altText: "a diagram", title: "Flow" }, {}])
    })

    it("converts each nested list into a list of its own, so that sibling ordered lists restart", async () => {
      const model = await convert(dom, "<ol><li>a<ol><li>a1</li></ol></li><li>b<ul><li>b1</li></ul></li></ol>")
      const items = paragraphs(model)
      const aliases = items.map((p) => p.formatting.listAlias)

      expect(new Set(aliases).size).toBe(3)
      expect(model.listRegistry.get(aliases[3]!).item.levels[1].format).toBe("bullet")
    })

    it("starts ordered lists at their start number", async () => {
      const model = await convert(dom, '<ol start="3"><li>three</li></ol>')

      expect(model.listRegistry.get(paragraphs(model)[0].formatting.listAlias!).item.levels[0].startAt).toBe(3)
    })

    it.each([
      ['<ol type="a" start="2">', { format: "lowerLetter", startAt: 2 }],
      ['<ol type="I">', { format: "upperRoman" }],
      ['<ol type="1">', { format: "decimal" }],
      ['<ol style="list-style-type: lower-roman" type="A">', { format: "lowerRoman" }],
      ['<ol style="color: red; list-style-type: upper-latin">', { format: "upperLetter" }],
      ['<ul style="list-style-type: square">', { format: "bullet", bullet: { char: "\u25AA" } }],
      ['<ul style="list-style: circle">', { format: "bullet", bullet: { char: "\u25E6" } }],
      ['<ul style="list-style-type: none">', { format: "none" }],
      ['<ul type="a">', { format: "bullet" }],
    ])("maps the list format of %s", async (open, level) => {
      const close = open.startsWith("<ol") ? "</ol>" : "</ul>"
      const model = await convert(dom, `${open}<li>x</li>${close}`)

      expect(model.listRegistry.get(paragraphs(model)[0].formatting.listAlias!).item.levels[0]).toEqual(level)
    })

    it("writes task list check boxes as ballot boxes", async () => {
      const model = await convert(dom, '<ul><li><input type="checkbox" checked disabled> done</li><li><input type="checkbox" disabled> todo</li></ul>')

      expect(paragraphs(model).map(text)).toEqual(["☑ done", "☐ todo"])
    })
  })
})

describe("renderers", () => {
  it("write a link to an unknown bookmark as plain text instead of failing", () => {
    const builder = section((s) => s.body.withText("see ").withBookmarkLink("missing", "there").closeParagraph())
    const rtf = renderRtf(builder, {}, false)
    const docx = renderDocx(builder, {}, false)

    expect(rtf).not.toContain("HYPERLINK")
    expect(plainText(rtf)).toBe("see there")
    expect(docx.text("word/document.xml")).not.toContain("w:hyperlink")
    expect(docx.paragraphs()).toEqual(["see there"])
  })
})

describe("createBuilderFromSimpleHtml (xmldom specifics)", () => {
  it("converts nothing when the document has no body element", async () => {
    // xmldom does not imply <html>/<body> like browsers do
    const builder = await createBuilderFromSimpleHtml(XMLDOM.parse("<p>hi</p>"))

    expect(builder.buildInto(new ModelDocument()).render().sections[0].content).toEqual([])
  })

  it("detects header rows from th cells outside thead (lowercase node names)", async () => {
    const model = await convert(XMLDOM, "<table><tr><th>H</th></tr><tr><td>c</td></tr></table>")

    expect(tables(model)[0].rows.map((row) => row.formatting.flags)).toEqual([["repeatHeader"], []])
  })
})

describe("createBuilderFromSimpleHtml (browser DOM specifics)", () => {
  describe("regressions", () => {
    it("detects header rows from th cells outside thead (uppercase node names)", async () => {
      const model = await convert(HAPPY_DOM, "<table><tr><th>H</th></tr><tr><td>c</td></tr></table>")

      expect(tables(model)[0].rows.map((row) => row.formatting.flags)).toEqual([["repeatHeader"], []])
    })
  })
})
