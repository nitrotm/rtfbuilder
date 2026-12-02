import { describe, expect, it, vi } from "vitest"

import { inch, pt, RTFColor, RTFComment, RTFFont, RTFList, RTFSection, RTFStyle } from "../../lib"
import {
  AbstractRichTextDocument,
  DEFAULT_COLOR_ALIAS,
  DEFAULT_FONT_ALIAS,
  DEFAULT_PARAGRAPH_STYLE_ALIAS,
  DEFAULT_TAB_WIDTH,
  FOOTNOTE_BACKGROUND_COLOR_ALIAS,
  FOOTNOTE_COLOR_ALIAS,
  RichTextDocumentModel,
  RichTextDocumentOptions,
  RichTextDocumentValidator,
  SHADING_COLOR_ALIAS,
} from "../../lib/document"
import { RTFDocument } from "../../lib/rtf"
import { RTF_DOCUMENT_VALIDATOR } from "../../lib/validation"
import { FIXED_DATE, PNG_PICTURE, section, useFixedTime } from "../helpers/fixtures"

/** Concrete document whose render() exposes the model */
class ModelDocument extends AbstractRichTextDocument<RichTextDocumentModel> {
  constructor(options: Partial<RichTextDocumentOptions> = {}) {
    super(options)
  }

  render(): RichTextDocumentModel {
    return this.model
  }
}

/** Validator whose methods are all spies (none throws unless told to) */
function spyValidator(): { [K in keyof RichTextDocumentValidator]: ReturnType<typeof vi.fn> } {
  return {
    validateDocumentInfo: vi.fn(),
    validatePageSetup: vi.fn(),
    validateViewSettings: vi.fn(),
    validateTypography: vi.fn(),
    validateVariableEntry: vi.fn(),
    validateColorEntry: vi.fn(),
    validateFontEntry: vi.fn(),
    validateStyleEntry: vi.fn(),
    validateListEntry: vi.fn(),
    validateCommentEntry: vi.fn(),
    validateSection: vi.fn(),
  }
}

function names<T>(registry: { entries(): IterableIterator<{ index: number; name: string; item: T }> }) {
  return [...registry.entries()].map((e) => [e.index, e.name])
}

const RED: RTFColor = { red: 255, green: 0, blue: 0 }
const ARIAL: RTFFont = { name: "Arial", family: "swiss" }
const EMPTY_SECTION: RTFSection = { formatting: {}, content: [] }

describe("AbstractRichTextDocument", () => {
  describe("defaults", () => {
    useFixedTime()

    it("starts with default metadata and settings", () => {
      const model = new ModelDocument().render()

      expect(model.creationDate).toEqual(FIXED_DATE)
      expect(model.author).toBe("Unknown")
      expect(model.charset).toBe("ansi")
      expect(model.info).toEqual({})
      expect(model.pageSetup).toEqual({ margin: { top: inch(1), right: inch(1.25), bottom: inch(1), left: inch(1.25) } })
      expect(model.viewSettings).toEqual({ viewKind: "pageLayout", viewScale: 100 })
      expect(model.typography).toEqual({ autoHyphenation: false, tabWidth: DEFAULT_TAB_WIDTH })
      expect(DEFAULT_TAB_WIDTH).toEqual(inch(0.5))
      expect(model.variables).toEqual({})
      expect(model.sections).toEqual([])
    })

    it("registers the four default colors", () => {
      const colors = new ModelDocument().render().colorRegistry

      expect(names(colors)).toEqual([
        [0, DEFAULT_COLOR_ALIAS],
        [1, SHADING_COLOR_ALIAS],
        [2, FOOTNOTE_COLOR_ALIAS],
        [3, FOOTNOTE_BACKGROUND_COLOR_ALIAS],
      ])
      expect([DEFAULT_COLOR_ALIAS, SHADING_COLOR_ALIAS, FOOTNOTE_COLOR_ALIAS, FOOTNOTE_BACKGROUND_COLOR_ALIAS]).toEqual([
        "auto",
        "shadingbg",
        "footnotefg",
        "footnotebg",
      ])
      expect(colors.get("auto").item).toEqual({ red: 0, green: 0, blue: 0 })
      expect(colors.get("shadingbg").item).toEqual({ red: 128, green: 128, blue: 128 })
      expect(colors.get("footnotefg").item).toEqual({ red: 80, green: 80, blue: 80 })
      expect(colors.get("footnotebg").item).toEqual({ red: 240, green: 240, blue: 240 })
    })

    it("registers the default font and paragraph style", () => {
      const model = new ModelDocument().render()

      expect(DEFAULT_FONT_ALIAS).toBe("default")
      expect(DEFAULT_PARAGRAPH_STYLE_ALIAS).toBe("default")
      expect(model.fontRegistry.get(DEFAULT_FONT_ALIAS)).toEqual({
        index: 0,
        name: "default",
        item: { name: "Times New Roman", family: "roman", charset: 0, pitch: "variable" },
      })
      expect(model.styleRegistry.get(DEFAULT_PARAGRAPH_STYLE_ALIAS)).toEqual({
        index: 0,
        name: "default",
        item: { type: "paragraph", name: "RTF", characterFormatting: { fontAlias: "default", fontSize: pt(12) } },
      })
    })

    it("starts with empty list, bookmark and comment registries", () => {
      const model = new ModelDocument().render()

      expect(model.listRegistry.empty).toBe(true)
      expect(model.bookmarkRegistry.empty).toBe(true)
      expect(model.commentRegistry.empty).toBe(true)
    })
  })

  describe("constructor options", () => {
    it("overrides the default font and style name", () => {
      const model = new ModelDocument({ defaultFont: ARIAL, defaultStyleName: "Normal" }).render()

      expect(model.fontRegistry.get("default").item).toEqual(ARIAL)
      expect(model.styleRegistry.get("default").item.name).toBe("Normal")
    })

    it("registers initial variables, colors, fonts and styles", () => {
      const style: RTFStyle = { type: "character", name: "Strong", characterFormatting: { bold: true } }
      const model = new ModelDocument({ variables: { v: "x" }, colors: { red: RED }, fonts: { arial: ARIAL }, styles: { strong: style } }).render()

      expect(model.variables).toEqual({ v: "x" })
      expect(model.colorRegistry.get("red")).toEqual({ index: 4, name: "red", item: RED })
      expect(model.fontRegistry.get("arial")).toEqual({ index: 1, name: "arial", item: ARIAL })
      expect(model.styleRegistry.get("strong")).toEqual({ index: 1, name: "strong", item: style })
    })
  })

  describe("settings", () => {
    it("merges document info, page setup, view settings and typography", () => {
      const model = new ModelDocument()
        .info({ title: "T" })
        .info({ author: "A" })
        .pageSetup({ paperWidth: inch(8.5) })
        .pageSetup({ paperHeight: inch(11) })
        .viewSettings({ viewScale: 150 })
        .typography({ autoHyphenation: true })
        .render()

      expect(model.info).toEqual({ title: "T", author: "A" })
      expect(model.pageSetup).toMatchObject({ paperWidth: inch(8.5), paperHeight: inch(11), margin: { top: inch(1) } })
      expect(model.viewSettings).toEqual({ viewKind: "pageLayout", viewScale: 150 })
      expect(model.typography).toEqual({ autoHyphenation: true, tabWidth: DEFAULT_TAB_WIDTH })
    })

    it("sets charset, author and a copy of the creation date", () => {
      const date = new Date("2020-02-02T02:02:02Z")
      const model = new ModelDocument().charset("mac").author("Ada").creationDate(date).render()

      expect(model.charset).toBe("mac")
      expect(model.author).toBe("Ada")
      expect(model.creationDate).toEqual(date)
      expect(model.creationDate).not.toBe(date)
    })

    it("validates the merged settings before applying them", () => {
      const validator = spyValidator()
      const document = new ModelDocument({ validator: validator as RichTextDocumentValidator })

      document.info({ title: "T" }).info({ subject: "S" })
      expect(validator.validateDocumentInfo).toHaveBeenLastCalledWith(document.render(), { title: "T", subject: "S" })
      document.pageSetup({ gutter: 0 })
      expect(validator.validatePageSetup).toHaveBeenLastCalledWith(document.render(), expect.objectContaining({ gutter: 0, margin: expect.any(Object) }))
      document.viewSettings({ viewScale: 50 })
      expect(validator.validateViewSettings).toHaveBeenLastCalledWith(document.render(), { viewKind: "pageLayout", viewScale: 50 })
      document.typography({ autoHyphenation: true })
      expect(validator.validateTypography).toHaveBeenLastCalledWith(document.render(), { autoHyphenation: true, tabWidth: DEFAULT_TAB_WIDTH })
    })

    it("leaves the model unchanged when validation fails", () => {
      const validator = spyValidator()

      validator.validatePageSetup.mockImplementation(() => {
        throw new Error("bad page")
      })
      validator.validateDocumentInfo.mockImplementation(() => {
        throw new Error("bad info")
      })

      const document = new ModelDocument({ validator: validator as RichTextDocumentValidator })

      expect(() => document.pageSetup({ paperWidth: inch(100) })).toThrow("bad page")
      expect(() => document.info({ title: "x" })).toThrow("bad info")
      expect(document.render().pageSetup.paperWidth).toBeUndefined()
      expect(document.render().info).toEqual({})
    })
  })

  describe("registries", () => {
    it("adds colors after the defaults and coalesces equal colors", () => {
      const colors = new ModelDocument().colors({ red: RED, black: { red: 0, green: 0, blue: 0 }, red2: { ...RED } }).render().colorRegistry

      expect(colors.size).toBe(5)
      expect(colors.index("red")).toBe(4)
      expect(colors.index("black")).toBe(0)
      expect(colors.index("red2")).toBe(4)
    })

    it("rejects reusing an alias for a different value", () => {
      expect(() => new ModelDocument().colors({ auto: RED })).toThrow('Alias "auto" is already in use in this registry.')
      expect(() => new ModelDocument().fonts({ default: ARIAL })).toThrow('Alias "default" is already in use in this registry.')
    })

    it("numbers lists and comments from 1 and never coalesces them", () => {
      const list: RTFList = { levels: [{ format: "bullet" }] }
      const comment: RTFComment = { alias: "c", highlight: "all", content: [] }
      const model = new ModelDocument().lists({ a: list, b: list }).comments({ x: comment, y: comment }).render()

      expect(names(model.listRegistry)).toEqual([
        [1, "a"],
        [2, "b"],
      ])
      expect(names(model.commentRegistry)).toEqual([
        [1, "x"],
        [2, "y"],
      ])
    })

    it("registers bookmarks by alias", () => {
      const model = new ModelDocument().bookmarks({ intro: "Introduction", end: "End" }).render()

      expect(names(model.bookmarkRegistry)).toEqual([
        [0, "intro"],
        [1, "end"],
      ])
      expect(model.bookmarkRegistry.get("intro").item).toBe("Introduction")
    })

    it("validates each entry with the matching validator method", () => {
      const validator = spyValidator()
      const document = new ModelDocument({ validator: validator as RichTextDocumentValidator })
      const style: RTFStyle = { type: "paragraph", name: "Body" }
      const list: RTFList = { levels: [{ format: "decimal" }] }
      const comment: RTFComment = { alias: "c", highlight: "all", content: [] }
      const model = document.render()

      document
        .variables({ v: "1" })
        .colors({ red: RED })
        .fonts({ arial: ARIAL })
        .styles({ body: style, other: style })
        .lists({ l: list })
        .comments({ c: comment })
        .sections(EMPTY_SECTION)
      expect(validator.validateVariableEntry).toHaveBeenCalledWith(model, "v", "1")
      expect(validator.validateColorEntry).toHaveBeenCalledWith(model, "red", RED)
      expect(validator.validateFontEntry).toHaveBeenCalledWith(model, "arial", ARIAL)
      expect(validator.validateStyleEntry).toHaveBeenCalledWith(model, "body", style, ["body", "other"])
      expect(validator.validateListEntry).toHaveBeenCalledWith(model, "l", list)
      expect(validator.validateCommentEntry).toHaveBeenCalledWith(model, "c", comment)
      expect(validator.validateSection).toHaveBeenCalledWith(model, EMPTY_SECTION)
      expect(model.sections).toEqual([EMPTY_SECTION])
    })

    it("keeps the entries registered before a validation failure", () => {
      const validator = spyValidator()

      validator.validateColorEntry.mockImplementation((_model, alias: string) => {
        if (alias === "bad") throw new Error("bad color")
      })

      const document = new ModelDocument({ validator: validator as RichTextDocumentValidator })

      expect(() => document.colors({ red: RED, bad: { red: 1, green: 1, blue: 1 } })).toThrow("bad color")
      expect(document.render().colorRegistry.has("red")).toBe(true)
      expect(document.render().colorRegistry.has("bad")).toBe(false)
    })
  })

  describe("copyFrom", () => {
    it("copies settings, registries and sections", () => {
      const source = new ModelDocument()
        .author("Ada")
        .charset("pc")
        .creationDate(FIXED_DATE)
        .info({ title: "T" })
        .variables({ v: "1" })
        .colors({ red: RED })
        .fonts({ arial: ARIAL })
        .bookmarks({ b: "B" })
        .sections(EMPTY_SECTION)
      const copy = new ModelDocument().copyFrom(source).render()
      const original = source.render()

      expect(copy.author).toBe("Ada")
      expect(copy.charset).toBe("pc")
      expect(copy.creationDate).toEqual(FIXED_DATE)
      expect(copy.info).toEqual({ title: "T" })
      expect(copy.variables).toEqual({ v: "1" })
      expect(copy.colorRegistry.get("red").item).toEqual(RED)
      expect(copy.fontRegistry.get("arial").item).toEqual(ARIAL)
      expect(copy.bookmarkRegistry.get("b").item).toBe("B")
      expect(copy.sections).toEqual(original.sections)
    })

    it("produces an independent copy", () => {
      const source = new ModelDocument().info({ title: "T" }).sections({ formatting: { columnCount: 2 }, content: [] })
      const copy = new ModelDocument().copyFrom(source)

      source.info({ title: "changed" }).colors({ red: RED })
      source.render().sections[0].formatting.columnCount = 3
      expect(copy.render().info).toEqual({ title: "T" })
      expect(copy.render().colorRegistry.has("red")).toBe(false)
      expect(copy.render().sections[0].formatting.columnCount).toBe(2)
    })
  })

  describe("rendering with unknown aliases", () => {
    it("fails at render time without a validator", () => {
      const builder = section((s) => s.body.withText({ colorAlias: "nope" }, "x").closeParagraph())
      const document = builder.buildInto(new RTFDocument())

      expect(() => document.render()).toThrow('Alias "nope" not found in this registry.')
    })

    it("fails while building with a validator", () => {
      const builder = section((s) => s.body.withText({ colorAlias: "nope" }, "x").closeParagraph())

      expect(() => builder.buildInto(new RTFDocument({ validator: RTF_DOCUMENT_VALIDATOR }))).toThrow(/nope/)
    })
  })
})

describe("known bugs", () => {
  it.fails("bug: constructor colors/fonts/styles/variables are not validated", () => {
    expect(() => new ModelDocument({ validator: RTF_DOCUMENT_VALIDATOR, colors: { bad: { red: 300, green: 0, blue: 0 } } })).toThrow()
  })

  it.fails("bug: copyFrom loses picture bytes", () => {
    const source = section((s) => s.body.withPicture(PNG_PICTURE, { displayWidth: pt(10), displayHeight: pt(10) }).closeParagraph()).buildInto(
      new RTFDocument()
    )
    const copy = new RTFDocument().copyFrom(source)

    // "89504e47" is the PNG signature, rendered as hex picture data
    expect(copy.render()).toContain("89504e47")
  })
})
