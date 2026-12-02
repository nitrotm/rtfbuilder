import { describe, expect, it } from "vitest"

import { mm, pt, RichTextDocument, RichTextDocumentBuilder } from "../../lib"
import { doc, section } from "../helpers/fixtures"
import { buildModel, ModelDocument } from "./model"

const RED = { red: 255, green: 0, blue: 0 }
const BLUE = { red: 0, green: 0, blue: 255 }

describe("RichTextDocumentBuilder", () => {
  describe("defaults", () => {
    it("uses A4 paper with 20mm margins", () => {
      const model = buildModel(doc())

      expect(model.pageSetup.paperWidth).toEqual(mm(210))
      expect(model.pageSetup.paperHeight).toEqual(mm(297))
      expect(model.pageSetup.margin).toEqual({ top: mm(20), right: mm(20), bottom: mm(20), left: mm(20) })
    })

    it("uses the ansi charset and has no sections", () => {
      const model = buildModel(doc())

      expect(model.charset).toBe("ansi")
      expect(model.sections).toEqual([])
    })

    it("computes page and content sizes in twips", () => {
      const builder = doc()

      expect(builder.computedPageWidth).toBe(11906)
      expect(builder.computedPageHeight).toBe(16838)
      expect(builder.computedMarginLeft).toBe(1134)
      expect(builder.computedMarginRight).toBe(1134)
      expect(builder.computedMarginTop).toBe(1134)
      expect(builder.computedMarginBottom).toBe(1134)
      expect(builder.computedContentWidth).toBe(11906 - 2 * 1134)
      expect(builder.computedContentHeight).toBe(16838 - 2 * 1134)
    })

    it("is empty and neither landscape nor facing pages", () => {
      const builder = doc()

      expect(builder.empty).toBe(true)
      expect(builder.landscape).toBe(false)
      expect(builder.facingPages).toBe(false)
    })
  })

  describe("settings", () => {
    it("merges document info", () => {
      const model = buildModel(doc((b) => b.info({ title: "Title" }).info({ author: "Author" })))

      expect(model.info).toEqual({ title: "Title", author: "Author" })
    })

    it("sets the charset", () => {
      expect(buildModel(doc((b) => b.charset("mac"))).charset).toBe("mac")
    })

    it("merges page setup into the A4 defaults", () => {
      const builder = doc((b) => b.pageSetup({ landscape: true, facingPages: true }).pageSetup({ gutter: mm(5) }))
      const model = buildModel(builder)

      expect(builder.landscape).toBe(true)
      expect(builder.facingPages).toBe(true)
      expect(model.pageSetup).toMatchObject({ paperWidth: mm(210), landscape: true, facingPages: true, gutter: mm(5) })
    })

    it("merges view settings into the document defaults", () => {
      const model = buildModel(doc((b) => b.viewSettings({ viewScale: 150 }).viewSettings({ viewZoomKind: "bestFit" })))

      expect(model.viewSettings).toEqual({ viewKind: "pageLayout", viewScale: 150, viewZoomKind: "bestFit" })
    })

    it("merges typography into the document defaults", () => {
      const model = buildModel(doc((b) => b.typography({ tabWidth: pt(36) }).typography({ hyphenateCaps: true })))

      expect(model.typography).toEqual({ autoHyphenation: false, tabWidth: pt(36), hyphenateCaps: true })
    })

    it("accepts page setup and typography before any section exists", () => {
      const builder = doc()

      expect(() => builder.pageSetup({ landscape: true }).typography({ tabWidth: pt(36) })).not.toThrow()
    })
  })

  describe("named resources", () => {
    it("allocates sequential variable names", () => {
      const builder = doc()

      expect(builder.newVariable("one")).toBe("v1")
      expect(builder.newVariable("two")).toBe("v2")
      builder.withVariable("custom", "three")
      expect(buildModel(builder).variables).toEqual({ v1: "one", v2: "two", custom: "three" })
    })

    it("allocates sequential color aliases and registers them", () => {
      const builder = doc()

      expect(builder.newColor(RED)).toBe("c1")
      expect(builder.newColor(BLUE)).toBe("c2")
      builder.withColor("accent", { red: 1, green: 2, blue: 3 })

      const registry = buildModel(builder).colorRegistry

      expect(registry.get("c1").item).toEqual(RED)
      expect(registry.get("c2").item).toEqual(BLUE)
      expect(registry.get("accent").item).toEqual({ red: 1, green: 2, blue: 3 })
    })

    it("coalesces a color equal to a default color onto the existing entry", () => {
      const builder = doc((b) => b.withColor("black", { red: 0, green: 0, blue: 0 }))
      const registry = buildModel(builder).colorRegistry

      expect(registry.index("black")).toBe(registry.index("auto"))
    })

    it("replaces colors and variables but merges fonts and styles", () => {
      const builder = doc((b) =>
        b
          .withColor("x", RED)
          .withColor("x", BLUE)
          .withFont("body", { name: "Arial", family: "swiss", charset: 0 })
          .withFont("body", { name: "Helvetica" } as never)
          .withStyle("title", { type: "paragraph", name: "Title", paragraphFormatting: { align: "center" } })
          .withStyle("title", { characterFormatting: { bold: true } } as never)
      )
      const model = buildModel(builder)

      expect(model.colorRegistry.get("x").item).toEqual(BLUE)
      expect(model.fontRegistry.get("body").item).toEqual({ name: "Helvetica", family: "swiss", charset: 0 })
      expect(model.styleRegistry.get("title").item).toEqual({
        type: "paragraph",
        name: "Title",
        paragraphFormatting: { align: "center" },
        characterFormatting: { bold: true },
      })
    })

    it("allocates sequential font and style aliases", () => {
      const builder = doc()

      expect(builder.newFont({ name: "Arial", family: "swiss" })).toBe("f1")
      expect(builder.newStyle({ type: "character", name: "Strong", characterFormatting: { bold: true } })).toBe("s1")

      const model = buildModel(builder)

      expect(model.fontRegistry.get("f1").item.name).toBe("Arial")
      expect(model.styleRegistry.get("s1").item.name).toBe("Strong")
    })

    it("registers bookmarks with their name defaulting to the alias", () => {
      const builder = doc((b) => b.withBookmark("intro").withBookmark("outro", "Conclusion"))
      const registry = buildModel(builder).bookmarkRegistry

      expect(registry.get("intro").item).toBe("intro")
      expect(registry.get("outro").item).toBe("Conclusion")
    })

    it("rejects a duplicate bookmark alias", () => {
      const builder = doc((b) => b.withBookmark("intro"))

      expect(() => builder.withBookmark("intro")).toThrow("Bookmark with alias 'intro' already exists")
    })

    it("allocates lists and updates them", () => {
      const builder = doc()

      expect(builder.newList()).toBe("li1")
      expect(builder.newList()).toBe("li2")
      builder.updateList("li1", { levels: [{ format: "decimal" }], restartEachSection: true })

      const registry = buildModel(builder).listRegistry

      expect(registry.get("li1").item).toEqual({ levels: [{ format: "decimal" }], restartEachSection: true })
      expect(registry.get("li2").item).toEqual({ levels: [] })
    })

    it("rejects updating an unknown list", () => {
      expect(() => doc().updateList("nope", { levels: [] })).toThrow("List for override alias 'nope' does not exist")
    })

    it("allocates comment aliases", () => {
      const builder = doc()
      const alias = builder.newComment({ highlight: "all", content: [] })

      expect(alias).toBe("cm1")
      expect(buildModel(builder).commentRegistry.get("cm1").item).toEqual({ alias: "cm1", highlight: "all", content: [] })
    })
  })

  describe("sections", () => {
    it("builds one model section per section builder, in order", () => {
      const builder = doc((b) => {
        b.withSection((s) => s.body.withText("one"))
        b.withSection((s) => s.body.withText("two"))
      })
      const model = buildModel(builder)

      expect(model.sections).toHaveLength(2)
    })

    it("returns the section builder from newSection", () => {
      const builder = doc()
      const s = builder.newSection()

      expect(s.document).toBe(builder)
    })
  })

  describe("buildInto", () => {
    it("returns the target document", () => {
      const document = new ModelDocument()

      expect(section((s) => s.body.withText("x")).buildInto(document)).toBe(document)
    })

    it("populates the document in dependency order (comments before the sections referencing them)", () => {
      const calls: string[] = []
      const target = new Proxy({} as RichTextDocument<unknown>, {
        get(_target, property, receiver) {
          return () => {
            calls.push(String(property))
            return receiver
          }
        },
      })

      section((s) => s.body.withText("x")).buildInto(target)
      expect(calls).toEqual([
        "charset",
        "info",
        "pageSetup",
        "viewSettings",
        "typography",
        "language",
        "variables",
        "properties",
        "colors",
        "fonts",
        "lists",
        "styles",
        "bookmarks",
        "comments",
        "sections",
      ])
    })
  })

  describe("regressions", () => {
    it("pageSetup() is accepted while every section is still blank", () => {
      const builder = new RichTextDocumentBuilder()

      builder.newSection()
      expect(() => builder.pageSetup({ landscape: true })).not.toThrow()
    })

    it("pageSetup() is rejected after content was added", () => {
      const builder = section((s) => s.body.withText("content"))

      expect(() => builder.pageSetup({ landscape: true })).toThrow("Page setup must be defined before adding content")
    })

    it("typography() is rejected after content was added", () => {
      const builder = section((s) => s.body.withText("content"))

      expect(() => builder.typography({ tabWidth: pt(36) })).toThrow("Typography settings must be defined before adding content")
    })

    it("newColor() and newFont() do not overwrite an explicit alias", () => {
      const builder = doc((b) => b.withColor("c2", RED).withFont("f1", { name: "Explicit", family: "swiss" }))
      const alias = builder.newColor(BLUE)
      const fontAlias = builder.newFont({ name: "Generated", family: "roman" })
      const model = buildModel(builder)

      expect(model.colorRegistry.get("c2").item).toEqual(RED)
      expect(model.colorRegistry.get(alias).item).toEqual(BLUE)
      expect(model.fontRegistry.get("f1").item.name).toBe("Explicit")
      expect(model.fontRegistry.get(fontAlias).item.name).toBe("Generated")
    })

    it("a second buildInto() does not register the comments again", () => {
      const builder = section((s) =>
        s.body.withParagraph((p) =>
          p.withChunk((c) => {
            c.text("commented")
            c.comment.withText("note")
          })
        )
      )

      buildModel(builder)
      expect(buildModel(builder).commentRegistry.size).toBe(1)
    })
  })
})
