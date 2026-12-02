import { beforeEach, describe, expect, it, vi } from "vitest"

import { inch, mm, pt, RichTextDocumentBuilder, RTFFootnoteElement } from "../../lib"
import { ParagraphBuilder } from "../../lib/builder/paragraph"
import { RTFDocument } from "../../lib/rtf"
import { RTF_DOCUMENT_VALIDATOR } from "../../lib/validation"
import { FIXED_DATE, JPEG_PICTURE, PNG_PICTURE, doc, section } from "../helpers/fixtures"

/** Fresh document validated with RTF_DOCUMENT_VALIDATOR */
function validated(): RTFDocument {
  return new RTFDocument({ validator: RTF_DOCUMENT_VALIDATOR })
}

/** Build `builder` into a validated document */
function validate(builder: RichTextDocumentBuilder): RTFDocument {
  return builder.buildInto(validated())
}

/** Builder with a single body paragraph configured by `f` */
function chunk(f: (p: ParagraphBuilder) => void) {
  return section((s) => s.body.withParagraph(f))
}

beforeEach(() => {
  // the validator reports guidance through console.debug
  vi.spyOn(console, "debug").mockImplementation(() => {})
})

describe("RTF_DOCUMENT_VALIDATOR", () => {
  it("accepts a document using every kind of content", () => {
    const builder = doc((b) => {
      b.info({ title: "Title", author: "Author", keywords: "a b" })
      b.viewSettings({ viewScale: 120 })
      b.typography({ autoHyphenation: true, hyphenationHotZone: pt(18), consecutiveHyphens: 2, tabWidth: inch(0.5) })
      b.withVariable("customer", "ACME")
      b.withColor("accent", { red: 10, green: 20, blue: 30 })
      b.withFont("mono", { name: "Courier New", family: "modern", charset: 0, pitch: "fixed", falt: "Courier" })
      b.withStyle("base", { type: "paragraph", name: "Base", nextStyleAlias: "base", characterFormatting: { fontAlias: "mono" } })
      b.withStyle("derived", { type: "paragraph", name: "Derived", baseStyleAlias: "base", paragraphFormatting: { spaceAfter: pt(6) } })
      b.withSection((s) => {
        s.columns(2).columnSpacing(mm(5)).with({ pageNumberStart: 3 })
        s.header.withText("Header ", { special: "pageNumber" })
        s.footer.withText("Footer")
        s.body.withHeading("Intro", 1, "intro")
        s.body.withParagraph((p) =>
          p
            .style("derived")
            .border("all", { colorAlias: "accent", width: pt(1) })
            .backgroundColor("accent")
            .withChunk((c) => {
              c.text("styled").font("mono").fontSize(pt(11)).color("accent").highlightColor("auto").language(1033).horizontalScaling(1.2)
              c.comment.author("Ann").timestamp(FIXED_DATE).withText("comment")
            })
            .withBookmarkLink("intro", " back")
            .withExternalLink("https://example.com", " site")
            .withPicture(PNG_PICTURE, { displayWidth: pt(20), displayHeight: pt(20), cropTop: 1 })
            .withPicture(JPEG_PICTURE)
            .withFootnote("[1]", "note")
            .withEndnote("[2]", "end")
        )
        s.body.withList((l) => l.simple("decimal", 3).withItem((i) => i.withText("one").withItem((c) => c.withText("nested"))))
        s.body.withTable((t) => {
          t.column(0, mm(40))
            .column(1, undefined, 2)
            .border("all")
            .cellPadding({ left: pt(2) })
          t.withHeaderRow((r) => r.newCell().withText("H"))
          t.withRow((r) => r.height(pt(-20)).withCell((c) => c.hspan("first").backgroundColor("accent").withText("cell")))
        })
      })
    })

    expect(() => validate(builder)).not.toThrow()
  })

  describe("rejects invalid document settings", () => {
    it.each<[string, (b: RichTextDocumentBuilder) => void, RegExp]>([
      ["a title with a brace", (b) => b.info({ title: "a{b" }), /Document info field "title" contains RTF control characters/],
      ["a title longer than 255 characters", (b) => b.info({ title: "x".repeat(256) }), /exceeds maximum length of 255/],
      ["a category longer than 100 characters", (b) => b.info({ category: "x".repeat(101) }), /exceeds maximum length of 100/],
      ["an unknown info field", (b) => b.info({ bogus: "x" } as never), /"bogus" exceeds maximum length of 0/],
      ["a null byte in info", (b) => b.info({ subject: "a\0b" }), /contains null bytes/],
      ["a paper width above 22 inches", (b) => b.pageSetup({ paperWidth: inch(30) }), /Paper width must be between 1440 and 31680/],
      ["a paper width below 1 inch", (b) => b.pageSetup({ paperWidth: inch(0.5) }), /Paper width must be between/],
      ["a paper height above 34 inches", (b) => b.pageSetup({ paperHeight: inch(40) }), /Paper height must be between 1440 and 48960/],
      ["a zero paper width", (b) => b.pageSetup({ paperWidth: 0 }), /paperWidth must be finite and positive/],
      ["a margin above 5 inches", (b) => b.pageSetup({ margin: { top: inch(6) } }), /Margins must be between 0 and 7200/],
      ["a negative margin", (b) => b.pageSetup({ margin: { left: -1 } }), /margin.left must be finite and positive/],
      ["margins wider than the page", (b) => b.pageSetup({ margin: { left: mm(110), right: mm(110) } }), /Combined left and right margins/],
      [
        "margins taller than the page",
        (b) => b.pageSetup({ margin: { top: mm(127), bottom: mm(127) }, paperHeight: mm(250) }),
        /Combined top and bottom margins/,
      ],
      ["a gutter above 2 inches", (b) => b.pageSetup({ gutter: inch(3) }), /Gutter must be between 0 and 2880/],
      ["a view scale below 10%", (b) => b.viewSettings({ viewScale: 5 }), /viewScale must be between 10 and 500/],
      ["a view scale above 500%", (b) => b.viewSettings({ viewScale: 600 }), /viewScale must be between 10 and 500/],
      [
        "a hot zone without auto hyphenation",
        (b) => b.typography({ hyphenationHotZone: pt(10) }),
        /Auto hyphenation is disabled but hyphenation hot zone is set/,
      ],
      ["a hyphen limit without auto hyphenation", (b) => b.typography({ consecutiveHyphens: 2 }), /consecutive hyphens limit is set/],
      ["a hot zone above 1 inch", (b) => b.typography({ autoHyphenation: true, hyphenationHotZone: inch(2) }), /Hyphenation hot zone cannot exceed 1440/],
      ["more than 10 consecutive hyphens", (b) => b.typography({ autoHyphenation: true, consecutiveHyphens: 11 }), /should not exceed 10/],
      ["a negative consecutive hyphens count", (b) => b.typography({ autoHyphenation: true, consecutiveHyphens: -1 }), /cannot be negative/],
      ["a tab width below 1/12 inch", (b) => b.typography({ tabWidth: pt(5) }), /Default tab width too small/],
      ["a tab width above 2 inches", (b) => b.typography({ tabWidth: inch(3) }), /Default tab width too large/],
    ])("%s", (_, f, error) => {
      expect(() => validate(doc(f))).toThrow(error)
    })

    it("a page setup without a paper size (only the builder provides A4 defaults)", () => {
      expect(() => validated().pageSetup({})).toThrow(/Paper width must be between 1440 and 31680 twips .*got 0/)
    })
  })

  describe("rejects invalid resources", () => {
    it.each<[string, (b: RichTextDocumentBuilder) => void, RegExp]>([
      ["a color component above 255", (b) => b.withColor("x", { red: 300, green: 0, blue: 0 }), /Color component must be an integer between 0-255/],
      ["a negative color component", (b) => b.withColor("x", { red: 0, green: -1, blue: 0 }), /Color component must be an integer between 0-255/],
      ["a fractional color component", (b) => b.withColor("x", { red: 0, green: 0, blue: 0.5 }), /Color component must be an integer between 0-255/],
      ["an empty font name", (b) => b.withFont("f", { name: "", family: "nil" }), /Font name cannot be empty/],
      ["an empty property name", (b) => b.withProperty(" ", "x"), /Property name cannot be empty or exceed 255 characters/],
      ["an invalid document language", (b) => b.language("french"), /Document language must be a BCP-47 tag/],
      ["two properties differing by case", (b) => b.withProperty("Client", "a").withProperty("client", "b"), /same name as property "Client"/],
      ["an infinite property", (b) => b.withProperty("x", Infinity), /Property "x" must be a finite number/],
      ["an invalid date property", (b) => b.withProperty("x", new Date(NaN)), /Property "x" must be a valid date/],
      ["an object property", (b) => b.withProperty("x", {} as never), /must be a string, a number, a boolean or a date, got object/],
      [
        "a font name longer than 64 characters",
        (b) => b.withFont("f", { name: "x".repeat(65), family: "nil" }),
        /Font name cannot be empty string or exceed 64/,
      ],
      ["a font name with a semicolon", (b) => b.withFont("f", { name: "Ar;ial", family: "swiss" }), /Font name contains invalid RTF characters/],
      ["a font charset above 255", (b) => b.withFont("f", { name: "Arial", family: "swiss", charset: 300 }), /Font charset must be between 0-255/],
      ["a fractional font charset", (b) => b.withFont("f", { name: "Arial", family: "swiss", charset: 1.5 }), /Font charset must be an integer/],
      [
        "an alternative font name with a brace",
        (b) => b.withFont("f", { name: "Arial", family: "swiss", falt: "a{" }),
        /Font alternative name contains invalid/,
      ],
      ["a reserved variable name", (b) => b.withVariable("PAGE", "x"), /Variable name "PAGE" is reserved/],
      ["a reserved variable name in lowercase", (b) => b.withVariable("title", "x"), /Variable name "title" is reserved/],
      ["a variable name starting with a digit", (b) => b.withVariable("1a", "x"), /must start with a letter or underscore/],
      ["a variable name with a brace", (b) => b.withVariable("a{", "x"), /Variable name contains invalid RTF characters/],
      ["an empty variable name", (b) => b.withVariable("", "x"), /Variable name cannot be empty/],
      ["a variable value above 32767 characters", (b) => b.withVariable("big", "x".repeat(32768)), /Variable value cannot exceed 32,767 characters/],
      ["a style based on an unknown style", (b) => b.withStyle("s", { type: "paragraph", baseStyleAlias: "missing" }), /Base style alias "missing" not found/],
      [
        "a style followed by an unknown style",
        (b) => b.withStyle("s", { type: "paragraph", nextStyleAlias: "missing" }),
        /Next style alias "missing" not found/,
      ],
      ["an empty style name", (b) => b.withStyle("s", { type: "paragraph", name: "" }), /Style name cannot be empty/],
      ["a style name with a backslash", (b) => b.withStyle("s", { type: "paragraph", name: "a\\b" }), /Style name contains invalid RTF characters/],
      ["a style using an unknown font", (b) => b.withStyle("s", { type: "character", characterFormatting: { fontAlias: "nope" } }), /Font "nope" not found/],
      [
        "a style using an unknown character style",
        (b) => b.withStyle("s", { type: "paragraph", characterFormatting: { styleAlias: "nope" } }),
        /Style "nope" not found/,
      ],
      ["a style with negative spacing", (b) => b.withStyle("s", { type: "paragraph", paragraphFormatting: { spaceAfter: -1 } }), /spaceAfter must be finite/],
      ["a style with 0 columns", (b) => b.withStyle("s", { type: "section", sectionFormatting: { columnCount: 0 } }), /Column count must be between 1-45/],
    ])("%s", (_, f, error) => {
      expect(() => validate(doc(f))).toThrow(error)
    })

    it("accepts a style based on a style defined in the same batch", () => {
      const builder = doc((b) => b.withStyle("child", { type: "paragraph", baseStyleAlias: "parent" }).withStyle("parent", { type: "paragraph" }))

      expect(() => validate(builder)).not.toThrow()
    })
  })

  describe("rejects invalid lists", () => {
    it.each<[string, (b: RichTextDocumentBuilder) => void, RegExp]>([
      [
        "a list without levels",
        (b) => b.withSection((s) => s.body.withList((l) => l.custom().withItem((i) => i.withText("x")))),
        /List "li1" must have at least one level/,
      ],
      [
        "a list with 10 levels",
        (b) => b.withSection((s) => s.body.withList((l) => l.level(9, { format: "bullet" }))),
        /List "li1" has 10 levels, but maximum is 9/,
      ],
      [
        "a negative start number",
        (b) => b.withSection((s) => s.body.withList((l) => l.levels({ format: "decimal", startAt: -1 }))),
        /List "li1" level 0: Start number must be a non-negative integer/,
      ],
      [
        "a start number above 32767",
        (b) => b.withSection((s) => s.body.withList((l) => l.levels({ format: "decimal", startAt: 40000 }))),
        /exceeds maximum value of 32767/,
      ],
      [
        "an unknown number format",
        (b) => b.withSection((s) => s.body.withList((l) => l.levels({ format: "hex" as never }))),
        /List "li1" level 0: Format must be "decimal"/,
      ],
      [
        "a level text referencing a deeper level",
        (b) => b.withSection((s) => s.body.withList((l) => l.levels({ format: "decimal" }, { format: "decimal", text: "%1.%3." }))),
        /List "li1" level 1: Number text "%1.%3." references level 3, below this level \(2\)/,
      ],
      [
        "a level text longer than 255 characters",
        (b) => b.withSection((s) => s.body.withList((l) => l.levels({ format: "decimal", text: "x".repeat(256) }))),
        /Number text cannot exceed 255 characters/,
      ],
      [
        "a bullet of two characters",
        (b) => b.withSection((s) => s.body.withList((l) => l.levels({ format: "bullet", bullet: { char: "->" } }))),
        /Bullet must be a single character, got "->"/,
      ],
      [
        "an unknown bullet font",
        (b) => b.withSection((s) => s.body.withList((l) => l.levels({ format: "bullet", bullet: { char: "*", fontAlias: "nope" } }))),
        /Bullet font "nope" not found/,
      ],
      [
        "a restart level deeper than the level",
        (b) => b.withSection((s) => s.body.withList((l) => l.levels({ format: "decimal", restartAfterLevel: 1 }))),
        /Restart after level 1 cannot be greater than current level 0/,
      ],
      [
        "items nested 10 levels deep",
        (b) =>
          b.withSection((s) =>
            s.body.withList((l) => {
              let item = l.newItem().withText("0")

              for (let i = 1; i < 10; i++) {
                item = item.newItem().withText(String(i))
              }
            })
          ),
        /List level must be an integer between 0-8, got 9/,
      ],
    ])("%s", (_, f, error) => {
      expect(() => validate(doc(f))).toThrow(error)
    })
  })

  describe("rejects invalid content", () => {
    it.each<[string, RichTextDocumentBuilder, RegExp]>([
      ["an unknown text color", chunk((p) => p.withChunk((c) => c.text("x").color("nope"))), /Color "nope" not found/],
      ["an unknown highlight color", chunk((p) => p.withChunk((c) => c.text("x").highlightColor("nope"))), /Highlight color "nope" not found/],
      ["an unknown font", chunk((p) => p.withChunk((c) => c.text("x").font("nope"))), /Font "nope" not found/],
      ["an unknown highlight", chunk((p) => p.withChunk((c) => c.text("x").highlight("orange" as never))), /Highlight must be one of black, blue/],
      ["an unknown character flag", chunk((p) => p.withChunk((c) => c.text("x").flags("blink" as never))), /Unknown character flag "blink"/],
      ["emboss with imprint", chunk((p) => p.withChunk((c) => c.text("x").flags("emboss", "imprint"))), /emboss and imprint cannot be combined/],
      ["an infinite position", chunk((p) => p.withChunk((c) => c.text("x").position(Infinity))), /position must be finite/],
      ["an unknown character style", chunk((p) => p.withChunk((c) => c.text("x").style("nope"))), /Style "nope" not found/],
      ["a language outside 0-65535", chunk((p) => p.withChunk((c) => c.text("x").language(70000))), /Language ID must be a valid Windows LCID/],
      ["an invalid language tag", chunk((p) => p.withChunk((c) => c.text("x").language("fr_CH"))), /Language must be a BCP-47 tag like "fr-CH", got "fr_CH"/],
      [
        "an invalid complex language",
        chunk((p) => p.withChunk((c) => c.text("x").with({ complexLanguage: -1 }))),
        /Complex script language ID must be a valid Windows LCID/,
      ],
      ["an unknown East Asian font", chunk((p) => p.withChunk((c) => c.text("x").eastAsianFont("nope"))), /East Asian font "nope" not found/],
      ["an unknown complex script font", chunk((p) => p.withChunk((c) => c.text("x").complexFont("nope"))), /Complex script font "nope" not found/],
      ["a zero font size", chunk((p) => p.withChunk((c) => c.text("x").fontSize(pt(0)))), /fontSize must be finite and positive/],
      ["a negative kerning", chunk((p) => p.withChunk((c) => c.text("x").kerning(-1))), /kerning must be finite and positive/],
      ["an unknown paragraph style", chunk((p) => p.style("nope").withText("x")), /Style "nope" not found/],
      ["an unknown paragraph background", chunk((p) => p.backgroundColor("nope").withText("x")), /Background color "nope" not found/],
      ["an unknown border color", chunk((p) => p.border("top", { colorAlias: "nope" }).withText("x")), /borders.top.color "nope" not found/],
      ["a negative space before", chunk((p) => p.spaceBefore(-10).withText("x")), /spaceBefore must be finite and positive/],
      ["a zero tab stop position", chunk((p) => p.tabStop(0).withText("x")), /tabs\[0\].position must be finite and positive/],
      ["two tab stops at the same position", chunk((p) => p.tabStop(pt(10)).tabStop(200).withText("x")), /distinct positions, got 200 twips twice/],
      ["an unknown tab stop alignment", chunk((p) => p.tabStop(pt(10), { align: "middle" as never }).withText("x")), /Tab stop alignment must be/],
      ["an unknown tab stop leader", chunk((p) => p.tabStop(pt(10), { leader: "wave" as never }).withText("x")), /Tab stop leader must be/],
      ["an invalid sequence name", chunk((p) => p.withText({ special: "seq", name: "1st figure" })), /Sequence name must start with a letter/],
      ["an empty field instruction", chunk((p) => p.withText({ field: " " })), /Field instruction cannot be empty/],
      ["an empty document property name", chunk((p) => p.withText({ special: "docProperty", name: "" })), /Document property name cannot be empty/],
      ["a zero frame width", chunk((p) => p.frame({ width: 0 }).withText("x")), /frame.width must be finite and positive/],
      ["an unknown frame alignment", chunk((p) => p.frame({ x: "middle" as never }).withText("x")), /Frame x must be "left", "center"/],
      ["an unknown frame wrapping", chunk((p) => p.frame({ wrap: "square" as never }).withText("x")), /Frame wrap must be/],
      [
        "an inline frame anchored on the page",
        chunk((p) => p.frame({ y: "inline", verticalAnchor: "page" }).withText("x")),
        /Frame y "inline" needs the paragraph vertical anchor/,
      ],
      [
        "a negative frame distance",
        chunk((p) => p.frame({ distance: { horizontal: -1 } }).withText("x")),
        /frame.distance.horizontal must be finite and positive/,
      ],
      ["an outline level above 8", chunk((p) => p.outlineLevel(9).withText("x")), /Outline level must be an integer between 0-8, got 9/],
      ["a fractional outline level", chunk((p) => p.outlineLevel(1.5).withText("x")), /Outline level must be an integer between 0-8, got 1.5/],
      ["an empty URL", chunk((p) => p.withExternalLink("", "x")), /Hyperlink URL cannot be empty/],
      ["a URL longer than 2048 characters", chunk((p) => p.withExternalLink("https://x/" + "a".repeat(2048), "x")), /cannot exceed 2048 characters/],
      ["a picture without width", chunk((p) => p.withPicture({ ...PNG_PICTURE, width: 0 })), /Picture cannot be empty and must have positive width and height/],
      ["a picture without data", chunk((p) => p.withPicture({ ...PNG_PICTURE, data: new Uint8Array() })), /Picture cannot be empty/],
      ["an unknown float alignment", chunk((p) => p.withPicture(PNG_PICTURE, { float: { align: "top" as never } })), /Picture float align must be/],
      ["an unknown float wrapping", chunk((p) => p.withPicture(PNG_PICTURE, { float: { wrap: "tight" as never } })), /Picture float wrap must be/],
      ["a negative float distance", chunk((p) => p.withPicture(PNG_PICTURE, { float: { distance: -1 } })), /float.distance must be finite and positive/],
      [
        "a floating picture in a footnote",
        chunk((p) => p.withChunk((c) => c.text("x").withFootnote((f) => f.withPicture(PNG_PICTURE, { float: { align: "left" } })))),
        /Floating pictures are not allowed in footnotes and endnotes/,
      ],
      [
        "a floating picture in a comment",
        chunk((p) =>
          p.withChunk((c) => {
            c.text("x")
            c.comment.withPicture(PNG_PICTURE, { float: { align: "left" } })
          })
        ),
        /Floating pictures are not allowed in comments/,
      ],
      [
        "an unknown picture format",
        chunk((p) => p.withPicture({ ...PNG_PICTURE, format: "bmp" as never })),
        /Picture format must be png, jpeg, emf, wmf, gif or svg/,
      ],
      ["an svg picture without fallback", chunk((p) => p.withPicture({ ...PNG_PICTURE, format: "svg" })), /A svg picture needs a png or jpeg fallback/],
      [
        "a gif picture with a gif fallback",
        chunk((p) => p.withPicture({ ...PNG_PICTURE, format: "gif", fallback: { ...PNG_PICTURE, format: "gif" } })),
        /A gif picture needs a png or jpeg fallback/,
      ],
      [
        "an empty fallback",
        chunk((p) => p.withPicture({ ...PNG_PICTURE, format: "svg", fallback: { ...PNG_PICTURE, width: 0 } })),
        /Picture fallback cannot be empty/,
      ],
      ["a zero display width", chunk((p) => p.withPicture(PNG_PICTURE, { displayWidth: 0 })), /displayWidth must be finite and positive/],
      ["a negative crop", chunk((p) => p.withPicture(PNG_PICTURE, { cropTop: -1 })), /Picture cropTop must be non-negative, got -1/],
    ])("%s", (_, builder, error) => {
      expect(() => validate(builder)).toThrow(error)
    })

    it("a footnote without content, or starting with a table", () => {
      const paragraphWith = (content: RTFFootnoteElement["content"]) => ({
        formatting: {},
        content: [
          {
            type: "paragraph" as const,
            formatting: {},
            content: [{ type: "character" as const, formatting: {}, content: [{ type: "footnote" as const, content }] }],
          },
        ],
      })

      expect(() => validated().sections(paragraphWith([]))).toThrow(/Footnote must have content/)
      expect(() => validated().sections(paragraphWith([{ type: "table", formatting: {}, columns: [], rows: [] }]))).toThrow(
        /Footnote content must start with a paragraph, got table/
      )
    })

    it("an empty footnote mark", () => {
      // the builder turns customMark("") into automatic numbering, so build the model directly
      const footnote = { type: "footnote" as const, customMark: "", content: { type: "paragraph" as const, formatting: {}, content: [] } }

      expect(() =>
        validated().sections({
          formatting: {},
          content: [{ type: "paragraph", formatting: {}, content: [{ type: "character", formatting: {}, content: [footnote] }] }],
        })
      ).toThrow(/Footnote custom mark cannot be empty/)
    })

    it.each([[[0, 3]], [[1, 10]], [[3, 2]], [[1.5, 3]]] as [number, number][][])("a table of contents of levels %j", (levels) => {
      expect(() => validate(section((s) => s.body.withTableOfContents({ levels })))).toThrow(/Table of contents levels must be integers between 1-9/)
    })

    it("warns about references to unknown bookmarks and variables, without throwing", () => {
      const debug = vi.spyOn(console, "debug").mockImplementation(() => {})

      try {
        validate(chunk((p) => p.withText({ special: "pageRef", bookmark: "nope" }, { special: "docVariable", name: "missing" })))
        expect(debug.mock.calls.map((call) => call[0])).toEqual([
          'Warning: pageRef field to unknown bookmark "nope", written as its result only',
          'Warning: DOCVARIABLE field to unknown variable "missing"',
        ])
      } finally {
        debug.mockRestore()
      }
    })

    it("an unknown content type", () => {
      expect(() => validated().sections({ formatting: {}, content: [{ type: "bogus" } as never] })).toThrow("Unknown content type: bogus")
    })

    it("an unknown inline content type", () => {
      expect(() =>
        validated().sections({
          formatting: {},
          content: [{ type: "paragraph", formatting: {}, content: [{ type: "character", formatting: {}, content: [{ type: "bogus" } as never] }] }],
        })
      ).toThrow("Unknown text content type: bogus")
    })

    it("validates header, footer and comment content too", () => {
      expect(() => validate(section((s) => s.header.withParagraph((p) => p.withChunk((c) => c.text("x").color("nope")))))).toThrow(/Color "nope"/)
      expect(() => validate(section((s) => s.footer.withParagraph((p) => p.withChunk((c) => c.text("x").font("nope")))))).toThrow(/Font "nope"/)
      expect(() =>
        validate(
          chunk((p) =>
            p.withChunk((c) => {
              c.text("x")
              c.comment.withExternalLink("", "empty")
            })
          )
        )
      ).toThrow(/Hyperlink URL cannot be empty/)
    })
  })

  describe("rejects invalid sections and tables", () => {
    it.each<[string, RichTextDocumentBuilder, RegExp]>([
      ["zero columns", section((s) => s.columns(0)), /Column count must be between 1-45, got 0/],
      ["46 columns", section((s) => s.columns(46)), /Column count must be between 1-45, got 46/],
      ["a page number start of 0", section((s) => s.with({ pageNumberStart: 0 })), /Page number start must be a positive integer/],
      ["an unknown section style", section((s) => s.style("nope")), /Section style "nope" not found/],
      ["a zero page width", section((s) => s.pageWidth(0)), /pageWidth must be finite and positive/],
      [
        "column widths for fewer columns",
        section((s) => s.columns([pt(100), pt(100)]).columns(3)),
        /Column widths must be given for each of the 3 columns, got 2/,
      ],
      ["a zero column width of a section", section((s) => s.columns([pt(100), 0])), /columnWidths\[1\].width must be finite and positive/],
      ["line numbering by 0", section((s) => s.lineNumbering({ countBy: 0 })), /Line numbering countBy must be a positive integer, got 0/],
      ["line numbering from 0", section((s) => s.lineNumbering({ countBy: 1, start: 0 })), /Line numbering start must be a positive integer, got 0/],
      ["an unknown line numbering restart", section((s) => s.lineNumbering({ countBy: 1, restart: "never" as never })), /Line numbering restart must be/],
      ["an unknown page border color", section((s) => s.pageBorder("all", { colorAlias: "nope" })), /pageBorders.top.color "nope" not found/],
      [
        "an unknown page border offset",
        section((s) => s.pageBorder("top", {}, "margin" as never)),
        /Page border offset must be measured from "text" or "page"/,
      ],
      [
        "a header row flagged as last row",
        section((s) => s.body.withTable((t) => t.withHeaderRow((r) => r.flags("lastRow").newCell().withText("x")))),
        /cannot be both a repeating header and the last row/,
      ],
      ["a zero column width", section((s) => s.body.withTable((t) => t.column(0, 0))), /columns\[0\].width must be finite and positive/],
      ["an unknown table layout", section((s) => s.body.withTable((t) => t.layout("fit" as never))), /Table layout must be "fixed" or "auto"/],
      ["a zero cell width", section((s) => s.body.withTable((t) => t.withRow((r) => r.newCell().width(0)))), /width must be finite and positive/],
      [
        "an unknown cell text direction",
        section((s) => s.body.withTable((t) => t.withRow((r) => r.newCell().textDirection("rtl" as never)))),
        /Cell text direction must be "lrtb", "tbrl" or "btlr"/,
      ],
      [
        "a negative column weight",
        section((s) => s.body.withTable((t) => t.column(0, undefined, -1))),
        /Column weight must be a positive number, got -1 for column 0/,
      ],
      ["a zero table width", section((s) => s.body.withTable((t) => t.width(0))), /width must be finite and positive/],
      ["an unknown table background", section((s) => s.body.withTable((t) => t.backgroundColor("nope"))), /Cell background color "nope" not found/],
      [
        "an unknown row background",
        section((s) => s.body.withTable((t) => t.withRow((r) => r.backgroundColor("nope")))),
        /Cell background color "nope" not found/,
      ],
      [
        "an unknown cell background",
        section((s) => s.body.withTable((t) => t.withRow((r) => r.withCell((c) => c.backgroundColor("nope"))))),
        /Cell background color "nope" not found/,
      ],
      [
        "an invalid horizontal span",
        section((s) => s.body.withTable((t) => t.withRow((r) => r.withCell((c) => c.with({ hspan: "bogus" as never }))))),
        /Invalid horizontal span value: bogus/,
      ],
      [
        "an invalid vertical span",
        section((s) => s.body.withTable((t) => t.withRow((r) => r.withCell((c) => c.with({ vspan: "bogus" as never }))))),
        /Invalid vertical span value: bogus/,
      ],
      [
        "an unknown cell border color",
        section((s) => s.body.withTable((t) => t.withRow((r) => r.withCell((c) => c.border("left", { colorAlias: "nope" }))))),
        /cell.borders.left.color "nope" not found/,
      ],
      ["a table nested 10 levels deep", section((s) => s.body.withTable((t) => t.with({ nestedLevel: 10 }))), /Table nesting level must be between 0-9/],
      [
        "a nested table with the nesting level of its parent",
        section((s) => s.body.withTable((t) => t.withRow((r) => r.newCell().withTable((n) => n.with({ nestedLevel: 0 }))))),
        /Table nested in a table of nesting level 0 must have nesting level 1, got 0/,
      ],
      [
        "invalid cell content",
        section((s) => s.body.withTable((t) => t.withRow((r) => r.withCell((c) => c.withText({ colorAlias: "nope" }, "x"))))),
        /Color "nope" not found/,
      ],
    ])("%s", (_, builder, error) => {
      expect(() => validate(builder)).toThrow(error)
    })
  })

  describe("regressions", () => {
    it("horizontalScaling is a ratio: 1 and 1.5 are accepted, 100 is rejected", () => {
      expect(() => validate(chunk((p) => p.withChunk((c) => c.text("x").horizontalScaling(1))))).not.toThrow()
      expect(() => validate(chunk((p) => p.withChunk((c) => c.text("x").horizontalScaling(1.5))))).not.toThrow()
      expect(() => validate(chunk((p) => p.withChunk((c) => c.text("x").horizontalScaling(100))))).toThrow(/Horizontal scaling must be a ratio/)
    })

    it("rejects a character referencing an unregistered comment", () => {
      expect(() =>
        validated().sections({
          formatting: {},
          content: [
            {
              type: "paragraph",
              formatting: {},
              content: [
                { type: "character", formatting: {}, comment: { alias: "missing", highlight: "all", content: [] }, content: [{ type: "text", text: "x" }] },
              ],
            },
          ],
        })
      ).toThrow(/missing/)
    })

    it("accepts a style referencing a list", () => {
      const builder = doc((b) => {
        const list = b.newList()

        b.updateList(list, { levels: [{ format: "decimal" }] })
        b.withStyle("numbered", { type: "paragraph", paragraphFormatting: { listAlias: list } })
      })

      expect(() => validate(builder)).not.toThrow()
    })

    it("accepts a style using a character style defined later in the same batch", () => {
      const builder = doc((b) => {
        b.withStyle("para", { type: "paragraph", characterFormatting: { styleAlias: "strong" } })
        b.withStyle("strong", { type: "character", characterFormatting: { bold: true } })
      })

      expect(() => validate(builder)).not.toThrow()
    })

    it("warns about a link to an unknown bookmark instead of rejecting it (renderers write its text without a link)", () => {
      const debug = vi.mocked(console.debug)

      expect(() => validate(chunk((p) => p.withBookmarkLink("missing", "x")))).not.toThrow()
      expect(debug).toHaveBeenCalledWith(expect.stringContaining('Bookmark "missing" not found'))
    })

    it("accepts the three line spacing rules and rejects a length with the multiple-of-single rule", () => {
      expect(() => validate(chunk((p) => p.lineSpacing(pt(12)).lineSpacingRule("atLeast").withText("x")))).not.toThrow()
      expect(() => validate(chunk((p) => p.lineSpacing(pt(12)).lineSpacingRule("exact").withText("x")))).not.toThrow()
      expect(() => validate(chunk((p) => p.lineSpacingMultiple(1.5).withText("x")))).not.toThrow()
      expect(() => validate(chunk((p) => p.lineSpacing(pt(12)).lineSpacingRule("auto").withText("x")))).toThrow(/240ths of a line/)
      expect(() =>
        validate(
          chunk((p) =>
            p
              .lineSpacing(240)
              .lineSpacingRule("multiple" as never)
              .withText("x")
          )
        )
      ).toThrow(/Line spacing rule/)
    })

    it("rejects a NaN color component", () => {
      expect(() => validate(doc((b) => b.withColor("x", { red: NaN, green: 0, blue: 0 })))).toThrow(/Color component/)
    })

    it("rejects a font without a name with a validation error", () => {
      expect(() => validate(doc((b) => b.withFont("f", { family: "nil" } as never)))).toThrow(/Font name/)
    })

    it("debug guidance prints the offending value", () => {
      const debug = vi.mocked(console.debug)

      validate(doc((b) => b.viewSettings({ viewScale: 20 })))
      expect(debug).toHaveBeenCalledWith(expect.stringContaining("View scale 20%"))
      validate(doc((b) => b.viewSettings({ viewScale: 400 })))
      expect(debug).toHaveBeenCalledWith(expect.stringContaining("View scale 400%"))
      validate(doc((b) => b.typography({ autoHyphenation: true, consecutiveHyphens: 6 })))
      expect(debug).toHaveBeenCalledWith(expect.stringContaining("Consecutive hyphens set to 6."))
    })
  })
})
