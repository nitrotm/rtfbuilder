import { describe, expect, it } from "vitest"

import { OOXMLDocument } from "../../lib/ooxml"
import { FIXED_DATE, JPEG_PICTURE, PNG_PICTURE, doc, section, useFixedTime } from "../helpers/fixtures"
import { Docx, attr, el, els, packageProblems, readDocx, renderDocx } from "../helpers/ooxml"

const REL = {
  officeDocument: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument",
  extendedProperties: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties",
  customProperties: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/custom-properties",
  styles: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles",
  fontTable: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/fontTable",
  settings: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings",
  numbering: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering",
  footnotes: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/footnotes",
  endnotes: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/endnotes",
  comments: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/comments",
  header: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/header",
  footer: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer",
  image: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/image",
  hyperlink: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink",
}

const CT = {
  document: "application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml",
  styles: "application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml",
  settings: "application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml",
  fontTable: "application/vnd.openxmlformats-officedocument.wordprocessingml.fontTable+xml",
  numbering: "application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml",
  footnotes: "application/vnd.openxmlformats-officedocument.wordprocessingml.footnotes+xml",
  endnotes: "application/vnd.openxmlformats-officedocument.wordprocessingml.endnotes+xml",
  comments: "application/vnd.openxmlformats-officedocument.wordprocessingml.comments+xml",
  header: "application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml",
  footer: "application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml",
  core: "application/vnd.openxmlformats-package.core-properties+xml",
  app: "application/vnd.openxmlformats-officedocument.extended-properties+xml",
  custom: "application/vnd.openxmlformats-officedocument.custom-properties+xml",
  relationships: "application/vnd.openxmlformats-package.relationships+xml",
}

/** Relationships of a part (`""` for the package root), with an empty TargetMode normalized to undefined */
function relationships(docx: Docx, part: string): { type: string; target: string; targetMode?: string }[] {
  return [...docx.relationships(part).values()].map((rel) => ({ type: rel.type, target: rel.target, targetMode: rel.targetMode || undefined }))
}

/** Content type of a part as resolved from [Content_Types].xml (Override first, then Default by extension) */
function contentType(docx: Docx, part: string): string | undefined {
  const types = docx.xml("[Content_Types].xml")
  const override = els(types, "ct:Override").find((e) => e.getAttribute("PartName") === `/${part}`)

  if (override) {
    return override.getAttribute("ContentType")!
  }

  const extension = part.slice(part.lastIndexOf(".") + 1)

  return els(types, "ct:Default")
    .find((e) => e.getAttribute("Extension") === extension)
    ?.getAttribute("ContentType")!
}

/** Media parts referenced by the drawings of `part`, resolved through its relationships */
function embeddedMedia(docx: Docx, part: string): string[] {
  const rels = docx.relationships(part)
  const folder = part.slice(0, part.lastIndexOf("/") + 1)

  return els(docx.xml(part), "a:blip").map((blip) => {
    const rel = rels.get(attr(blip, "r:embed")!)

    expect(rel?.type).toBe(REL.image)
    return folder + rel!.target
  })
}

/** Target part of the relationship referenced by a `w:headerReference`/`w:footerReference` */
function referencedPart(docx: Docx, reference: Element): string {
  const rel = docx.relationships("word/document.xml").get(attr(reference, "r:id")!)

  return `word/${rel!.target}`
}

const ALWAYS_PRESENT = [
  "[Content_Types].xml",
  "_rels/.rels",
  "docProps/app.xml",
  "docProps/core.xml",
  "word/_rels/document.xml.rels",
  "word/document.xml",
  "word/fontTable.xml",
  "word/settings.xml",
  "word/styles.xml",
]

describe("ooxml package", () => {
  useFixedTime()

  it("contains only the mandatory parts for a simple document", () => {
    const docx = renderDocx(section((s) => s.body.withText("hello").closeParagraph()))

    expect([...docx.parts].sort()).toEqual(ALWAYS_PRESENT)
    expect(packageProblems(docx)).toEqual([])
  })

  it("renders a consistent package for an empty builder", () => {
    const docx = renderDocx(doc())

    expect([...docx.parts].sort()).toEqual(ALWAYS_PRESENT)
    expect(packageProblems(docx)).toEqual([])
  })

  it("declares the content type of every part", () => {
    const docx = renderDocx(section((s) => s.body.withText("hello").closeParagraph()))

    expect(contentType(docx, "word/document.xml")).toBe(CT.document)
    expect(contentType(docx, "word/styles.xml")).toBe(CT.styles)
    expect(contentType(docx, "word/settings.xml")).toBe(CT.settings)
    expect(contentType(docx, "word/fontTable.xml")).toBe(CT.fontTable)
    expect(contentType(docx, "docProps/core.xml")).toBe(CT.core)
    expect(contentType(docx, "docProps/app.xml")).toBe(CT.app)
    expect(contentType(renderDocx(doc((b) => b.withProperty("x", 1))), "docProps/custom.xml")).toBe(CT.custom)
    expect(contentType(docx, "_rels/.rels")).toBe(CT.relationships)
    expect(contentType(docx, "word/_rels/document.xml.rels")).toBe(CT.relationships)
  })

  it("declares default content types for xml, rels and picture extensions", () => {
    const types = renderDocx(doc()).xml("[Content_Types].xml")
    const defaults = Object.fromEntries(els(types, "ct:Default").map((e) => [e.getAttribute("Extension"), e.getAttribute("ContentType")]))

    expect(defaults).toMatchObject({ xml: "application/xml", rels: CT.relationships, png: "image/png", jpeg: "image/jpeg", jpg: "image/jpeg" })
  })

  it("links the package to its properties and main document", () => {
    const rels = relationships(renderDocx(doc()), "")

    expect(rels).toContainEqual({ type: REL.officeDocument, target: "word/document.xml", targetMode: undefined })
    expect(rels).toContainEqual({ type: REL.extendedProperties, target: "docProps/app.xml", targetMode: undefined })
    expect(rels.map((rel) => rel.target)).toContain("docProps/core.xml")
    expect(rels.map((rel) => rel.type)).not.toContain(REL.customProperties)
    expect(relationships(renderDocx(doc((b) => b.withProperty("x", 1))), "")).toContainEqual({
      type: REL.customProperties,
      target: "docProps/custom.xml",
      targetMode: undefined,
    })
  })

  it("links the main document to styles, font table and settings", () => {
    const rels = relationships(renderDocx(doc()), "word/document.xml")

    expect(rels).toContainEqual({ type: REL.styles, target: "styles.xml", targetMode: undefined })
    expect(rels).toContainEqual({ type: REL.fontTable, target: "fontTable.xml", targetMode: undefined })
    expect(rels).toContainEqual({ type: REL.settings, target: "settings.xml", targetMode: undefined })
  })

  it("uses unique relationship ids", () => {
    const docx = renderDocx(
      section((s) => {
        s.header.withText("head").closeParagraph()
        s.footer.withText("foot").closeParagraph()
        s.body
          .withText("a")
          .withPicture(PNG_PICTURE, { displayWidth: 100, displayHeight: 100 })
          .withExternalLink("https://example.com", "link")
          .closeParagraph()
      })
    )

    for (const part of docx.parts.filter((p) => p.endsWith(".rels"))) {
      const ids = els(docx.xml(part), "rel:Relationship").map((rel) => rel.getAttribute("Id"))

      expect(new Set(ids).size, part).toBe(ids.length)
    }
  })

  it("is deterministic for a fixed clock", () => {
    const builder = () =>
      section((s) => {
        s.header.withText("head").closeParagraph()
        s.body.withText("hello").withPicture(JPEG_PICTURE, { displayWidth: 100, displayHeight: 100 }).closeParagraph()
      })
    const first = renderDocx(builder())
    const second = renderDocx(builder())

    expect(second.parts).toEqual(first.parts)
    for (const part of first.parts) {
      expect(second.files[part], part).toEqual(first.files[part])
    }
  })

  it("renders the same package twice from one document", () => {
    const document = section((s) => s.body.withText("hello").closeParagraph()).buildInto(new OOXMLDocument())
    const first = readDocx(document.render())
    const second = readDocx(document.render())

    expect(second.files).toEqual(first.files)
  })

  describe("conditional parts", () => {
    it("adds numbering.xml for lists", () => {
      const docx = renderDocx(section((s) => s.body.withList((l) => l.withItem((i) => i.withText("item")))))

      expect(docx.has("word/numbering.xml")).toBe(true)
      expect(contentType(docx, "word/numbering.xml")).toBe(CT.numbering)
      expect(relationships(docx, "word/document.xml")).toContainEqual({ type: REL.numbering, target: "numbering.xml", targetMode: undefined })
      expect(packageProblems(docx)).toEqual([])
    })

    it("adds footnotes.xml for footnotes only", () => {
      const docx = renderDocx(section((s) => s.body.withText("text").withFootnote("1", "note").closeParagraph()))

      expect(docx.has("word/footnotes.xml")).toBe(true)
      expect(docx.has("word/endnotes.xml")).toBe(false)
      expect(contentType(docx, "word/footnotes.xml")).toBe(CT.footnotes)
      expect(relationships(docx, "word/document.xml")).toContainEqual({ type: REL.footnotes, target: "footnotes.xml", targetMode: undefined })
      expect(packageProblems(docx)).toEqual([])
    })

    it("adds endnotes.xml for endnotes only", () => {
      const docx = renderDocx(section((s) => s.body.withText("text").withEndnote("1", "note").closeParagraph()))

      expect(docx.has("word/endnotes.xml")).toBe(true)
      expect(docx.has("word/footnotes.xml")).toBe(false)
      expect(contentType(docx, "word/endnotes.xml")).toBe(CT.endnotes)
      expect(relationships(docx, "word/document.xml")).toContainEqual({ type: REL.endnotes, target: "endnotes.xml", targetMode: undefined })
      expect(packageProblems(docx)).toEqual([])
    })

    it("adds comments.xml for comments", () => {
      const docx = renderDocx(
        section((s) =>
          s.body.withParagraph((p) =>
            p.withChunk((c) => {
              c.text("commented")
              c.comment.author("Ann").withText("remark")
            })
          )
        )
      )

      expect(docx.has("word/comments.xml")).toBe(true)
      expect(contentType(docx, "word/comments.xml")).toBe(CT.comments)
      expect(relationships(docx, "word/document.xml")).toContainEqual({ type: REL.comments, target: "comments.xml", targetMode: undefined })
      expect(packageProblems(docx)).toEqual([])
    })

    it("adds header and footer parts", () => {
      const docx = renderDocx(
        section((s) => {
          s.header.withText("head").closeParagraph()
          s.footer.withText("foot").closeParagraph()
          s.body.withText("body").closeParagraph()
        })
      )

      expect(contentType(docx, "word/header0.xml")).toBe(CT.header)
      expect(contentType(docx, "word/footer0.xml")).toBe(CT.footer)
      expect(docx.parts.filter((p) => /word\/(first|even)?(header|footer)/i.test(p)).sort()).toEqual(["word/footer0.xml", "word/header0.xml"])
      expect(packageProblems(docx)).toEqual([])
    })

    it("adds first page header and footer parts when the section has a title page", () => {
      const docx = renderDocx(
        section((s) => {
          s.titlePage()
          s.header.withText("head").closeParagraph()
          s.firstHeader.withText("first head").closeParagraph()
          s.footer.withText("foot").closeParagraph()
          s.firstFooter.withText("first foot").closeParagraph()
          s.body.withText("body").closeParagraph()
        })
      )

      expect(docx.text("word/firstHeader0.xml")).toContain("first head")
      expect(docx.text("word/firstFooter0.xml")).toContain("first foot")
      expect(contentType(docx, "word/firstHeader0.xml")).toBe(CT.header)
      expect(contentType(docx, "word/firstFooter0.xml")).toBe(CT.footer)
      expect(packageProblems(docx)).toEqual([])
    })

    it("adds even page header and footer parts with facing pages", () => {
      const docx = renderDocx(
        doc((b) =>
          b.pageSetup({ facingPages: true }).withSection((s) => {
            s.header.withText("odd head").closeParagraph()
            s.evenHeader.withText("even head").closeParagraph()
            s.footer.withText("odd foot").closeParagraph()
            s.evenFooter.withText("even foot").closeParagraph()
            s.body.withText("body").closeParagraph()
          })
        )
      )

      expect(docx.text("word/evenHeader0.xml")).toContain("even head")
      expect(docx.text("word/evenFooter0.xml")).toContain("even foot")
      expect(el(docx.xml("word/evenFooter0.xml"), "w:ftr")).toBeDefined()
      expect(packageProblems(docx)).toEqual([])
    })

    it("numbers header and footer parts by section", () => {
      const docx = renderDocx(
        doc((b) => {
          b.withSection((s) => {
            s.header.withText("head 1").closeParagraph()
            s.body.withText("one").closeParagraph()
          })
          b.withSection((s) => {
            s.header.withText("head 2").closeParagraph()
            s.body.withText("two").closeParagraph()
          })
        })
      )

      expect(docx.text("word/header0.xml")).toContain("head 1")
      expect(docx.text("word/header1.xml")).toContain("head 2")
      expect(packageProblems(docx)).toEqual([])
    })

    it("references external hyperlinks with an external relationship", () => {
      const docx = renderDocx(section((s) => s.body.withExternalLink("https://example.com/?a=1&b=2", "link").closeParagraph()))
      const hyperlink = el(docx.xml("word/document.xml"), "w:hyperlink")
      const rel = docx.relationships("word/document.xml").get(attr(hyperlink, "r:id")!)

      expect({ ...rel }).toEqual({ type: REL.hyperlink, target: "https://example.com/?a=1&b=2", targetMode: "External" })
      expect(packageProblems(docx)).toEqual([])
    })
  })

  describe("media", () => {
    it("stores png pictures as .png parts", () => {
      const docx = renderDocx(section((s) => s.body.withPicture(PNG_PICTURE, { displayWidth: 100, displayHeight: 100 }).closeParagraph()))

      expect(embeddedMedia(docx, "word/document.xml")).toEqual(["word/media/image0.png"])
      expect(docx.files["word/media/image0.png"]).toEqual(PNG_PICTURE.data)
      expect(contentType(docx, "word/media/image0.png")).toBe("image/png")
      expect(packageProblems(docx)).toEqual([])
    })

    // regression: v0.9.29 named jpeg parts .jpg without declaring a content type for that extension
    it("stores jpeg pictures as .jpg parts with a content type", () => {
      const docx = renderDocx(section((s) => s.body.withPicture(JPEG_PICTURE, { displayWidth: 100, displayHeight: 100 }).closeParagraph()))

      expect(embeddedMedia(docx, "word/document.xml")).toEqual(["word/media/image0.jpg"])
      expect(docx.files["word/media/image0.jpg"]).toEqual(JPEG_PICTURE.data)
      expect(contentType(docx, "word/media/image0.jpg")).toBe("image/jpeg")
      expect(packageProblems(docx)).toEqual([])
    })

    it("stores one media part per picture occurrence", () => {
      const docx = renderDocx(
        section((s) => {
          s.body
            .withPicture(PNG_PICTURE, { displayWidth: 100, displayHeight: 100 })
            .withPicture(PNG_PICTURE, { displayWidth: 200, displayHeight: 200 })
            .closeParagraph()
        })
      )

      expect(embeddedMedia(docx, "word/document.xml")).toEqual(["word/media/image0.png", "word/media/image1.png"])
      expect(packageProblems(docx)).toEqual([])
    })

    // regression: v0.9.29 only wrote the media of word/document.xml, and numbered media per part
    it("writes pictures of every part with names unique across the package", () => {
      const size = { displayWidth: 100, displayHeight: 100 }
      const docx = renderDocx(
        section((s) => {
          s.header.withText("header ").withPicture(JPEG_PICTURE, size).closeParagraph()
          s.footer.withText("footer ").withPicture(PNG_PICTURE, size).closeParagraph()
          s.body.withText("body ").withPicture(JPEG_PICTURE, size).closeParagraph()
          s.body.withParagraph((p) =>
            p.withChunk((c) => {
              c.text("noted")
              c.withFootnote((f) => f.withText("footnote ").withPicture(PNG_PICTURE, size))
              c.withEndnote((f) => f.withText("endnote ").withPicture(JPEG_PICTURE, size))
              c.comment.author("Ann").withText("comment ").withPicture(PNG_PICTURE, size)
            })
          )
        })
      )
      const media = ["word/header0.xml", "word/footer0.xml", "word/document.xml", "word/footnotes.xml", "word/endnotes.xml", "word/comments.xml"].flatMap(
        (part) => {
          const found = embeddedMedia(docx, part)

          expect(found, part).toHaveLength(1)
          return found
        }
      )

      expect(new Set(media).size).toBe(6)
      expect(docx.parts.filter((p) => p.startsWith("word/media/")).sort()).toEqual([...media].sort())
      for (const part of media) {
        expect(docx.files[part]).toEqual(part.endsWith(".png") ? PNG_PICTURE.data : JPEG_PICTURE.data)
      }
      expect(packageProblems(docx)).toEqual([])
    })
  })

  describe("headers and footers", () => {
    // regression: v0.9.29 registered the default and even footers as headers, so the footer showed the header
    it("renders the default footer as its own footer part", () => {
      const docx = renderDocx(
        section((s) => {
          s.header.withText("HEADER TEXT").closeParagraph()
          s.footer.withText("FOOTER TEXT").closeParagraph()
          s.body.withText("body").closeParagraph()
        })
      )
      const document = docx.xml("word/document.xml")
      const headerParts = new Set(els(document, "w:headerReference").map((ref) => referencedPart(docx, ref)))
      const footerParts = new Set(els(document, "w:footerReference").map((ref) => referencedPart(docx, ref)))

      expect([...headerParts]).toEqual(["word/header0.xml"])
      expect([...footerParts]).toEqual(["word/footer0.xml"])
      expect(docx.xml("word/header0.xml").documentElement.localName).toBe("hdr")
      expect(docx.xml("word/footer0.xml").documentElement.localName).toBe("ftr")
      expect(docx.paragraphs("word/header0.xml")).toEqual(["HEADER TEXT"])
      expect(docx.paragraphs("word/footer0.xml")).toEqual(["FOOTER TEXT"])
      expect(docx.relationships("word/document.xml").get(attr(el(document, "w:footerReference"), "r:id")!)?.type).toBe(REL.footer)
      expect(packageProblems(docx)).toEqual([])
    })

    it("renders a footer without a header", () => {
      const docx = renderDocx(
        section((s) => {
          s.footer.withText("FOOTER TEXT").closeParagraph()
          s.body.withText("body").closeParagraph()
        })
      )

      expect(docx.has("word/header0.xml")).toBe(false)
      expect(docx.paragraphs("word/footer0.xml")).toEqual(["FOOTER TEXT"])
      expect(els(docx.xml("word/document.xml"), "w:headerReference")).toHaveLength(0)
    })

    it("references the default part for even pages when there is no even header or footer", () => {
      const docx = renderDocx(
        section((s) => {
          s.header.withText("head").closeParagraph()
          s.footer.withText("foot").closeParagraph()
          s.body.withText("body").closeParagraph()
        })
      )
      const document = docx.xml("word/document.xml")
      const references = (name: string) => Object.fromEntries(els(document, name).map((ref) => [attr(ref, "w:type"), referencedPart(docx, ref)]))

      expect(references("w:headerReference")).toEqual({ default: "word/header0.xml", even: "word/header0.xml" })
      expect(references("w:footerReference")).toEqual({ default: "word/footer0.xml", even: "word/footer0.xml" })
    })

    it("references distinct even parts with facing pages", () => {
      const docx = renderDocx(
        doc((b) =>
          b.pageSetup({ facingPages: true }).withSection((s) => {
            s.header.withText("odd head").closeParagraph()
            s.evenHeader.withText("even head").closeParagraph()
            s.footer.withText("odd foot").closeParagraph()
            s.evenFooter.withText("even foot").closeParagraph()
          })
        )
      )
      const document = docx.xml("word/document.xml")
      const references = (name: string) => Object.fromEntries(els(document, name).map((ref) => [attr(ref, "w:type"), referencedPart(docx, ref)]))

      expect(references("w:headerReference")).toEqual({ default: "word/header0.xml", even: "word/evenHeader0.xml" })
      expect(references("w:footerReference")).toEqual({ default: "word/footer0.xml", even: "word/evenFooter0.xml" })
      expect(docx.paragraphs("word/evenFooter0.xml")).toEqual(["even foot"])
    })
  })

  describe("document properties", () => {
    it("writes generation options to core.xml with the current date", () => {
      const docx = renderDocx(
        section((s) => s.body.withText("x").closeParagraph()),
        {
          creator: "Ann",
          title: "Title",
          subject: "Subject",
          description: "Description",
          keywords: "a, b",
        }
      )
      const core = docx.xml("docProps/core.xml")

      expect(el(core, "dc:creator").textContent).toBe("Ann")
      expect(el(core, "dc:title").textContent).toBe("Title")
      expect(el(core, "dc:subject").textContent).toBe("Subject")
      expect(el(core, "dc:description").textContent).toBe("Description")
      expect(el(core, "cp:keywords").textContent).toBe("a, b")
      expect(el(core, "dcterms:created").textContent).toBe(FIXED_DATE.toISOString())
      expect(el(core, "dcterms:modified").textContent).toBe(FIXED_DATE.toISOString())
    })

    it("escapes generation options in core.xml", () => {
      const core = renderDocx(doc(), { title: "a < b & c" }).xml("docProps/core.xml")

      expect(el(core, "dc:title").textContent).toBe("a < b & c")
    })

    it("writes well-formed app.xml, and custom.xml only with custom properties", () => {
      const docx = renderDocx(doc())

      expect(docx.xml("docProps/app.xml").documentElement.localName).toBe("Properties")
      expect(docx.parts).not.toContain("docProps/custom.xml")
    })

    it("writes each custom property with its variant type, numbered from 2", () => {
      const custom = renderDocx(
        doc((b) =>
          b
            .withProperty("Client", "A & B <C>")
            .withProperty("Count", 42)
            .withProperty("Ratio", 0.5)
            .withProperty("Big", 3000000000)
            .withProperty("Final", false)
            .withProperty("Due", new Date(Date.UTC(2024, 0, 15, 10, 30)))
        )
      ).xml("docProps/custom.xml")

      expect(
        els(custom, "custom:property").map((p) => [p.getAttribute("pid"), p.getAttribute("name"), (p.firstChild as Element).localName, p.textContent])
      ).toEqual([
        ["2", "Client", "lpwstr", "A & B <C>"],
        ["3", "Count", "i4", "42"],
        ["4", "Ratio", "r8", "0.5"],
        ["5", "Big", "r8", "3000000000"],
        ["6", "Final", "bool", "false"],
        ["7", "Due", "filetime", "2024-01-15T10:30:00Z"],
      ])
      expect(els(custom, "custom:property").every((p) => p.getAttribute("fmtid") === "{D5CDD505-2E9C-101B-9397-08002B2CF9AE}")).toBe(true)
    })
  })

  describe("regressions", () => {
    it("writes the document info set on the builder to core.xml and app.xml", () => {
      const docx = renderDocx(
        doc((b) =>
          b.info({
            title: "Info title",
            author: "Info author",
            subject: "Info subject",
            keywords: "k1 k2",
            doccomm: "Info comments",
            category: "Info category",
            operator: "Info operator",
            manager: "Info manager",
            company: "A & B",
            hlinkbase: "https://example.com/",
          })
        )
      )
      const core = docx.xml("docProps/core.xml")
      const app = docx.xml("docProps/app.xml").documentElement
      const appText = (name: string) => Array.from(app.getElementsByTagName(name)).map((e) => e.textContent)

      expect(el(core, "dc:title").textContent).toBe("Info title")
      expect(el(core, "dc:creator").textContent).toBe("Info author")
      expect(el(core, "dc:subject").textContent).toBe("Info subject")
      expect(el(core, "cp:keywords").textContent).toBe("k1 k2")
      expect(el(core, "dc:description").textContent).toBe("Info comments")
      expect(el(core, "cp:category").textContent).toBe("Info category")
      expect(el(core, "cp:lastModifiedBy").textContent).toBe("Info operator")
      expect([appText("Manager"), appText("Company"), appText("HyperlinkBase")]).toEqual([["Info manager"], ["A & B"], ["https://example.com/"]])
    })

    it("prefers the generation options over the document info in core.xml", () => {
      const core = renderDocx(
        doc((b) => b.info({ title: "Info title", author: "Info author" })),
        { title: "Option title", creator: "Option creator" }
      ).xml("docProps/core.xml")

      expect([el(core, "dc:title").textContent, el(core, "dc:creator").textContent]).toEqual(["Option title", "Option creator"])
    })

    it("writes the document creation date as the core.xml created date", () => {
      const document = new OOXMLDocument()

      document.creationDate(new Date("2020-02-03T04:05:06Z"))

      const core = readDocx(
        section((s) => s.body.withText("x").closeParagraph())
          .buildInto(document)
          .render()
      ).xml("docProps/core.xml")

      expect(el(core, "dcterms:created").textContent).toBe("2020-02-03T04:05:06.000Z")
    })

    it("names the application rtfbuilder in app.xml", () => {
      const app = renderDocx(doc()).text("docProps/app.xml")

      expect(app).toMatch(/<Application>rtfbuilder/)
    })
  })
})
