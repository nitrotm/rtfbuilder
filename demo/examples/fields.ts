import { RichTextDocumentBuilder, pt } from "../../lib"

const builder = new RichTextDocumentBuilder()

builder.info({ title: "Fields Demo", author: "RTF Builder" })
builder.withVariable("client", "ACME Corporation")

builder.withSection((section) => {
  // Footer: page number of the section
  section.footer.withParagraph((p) => {
    p.center()
    p.withText({ fontSize: pt(10) }, "Page ", { special: "pageNumber" }, " of ", { special: "sectionPages" })
  })

  section.body.withTitle("Fields Demo")
  section.body.withText("Prepared for ", { special: "docVariable", name: "client" }, " (", { special: "docProperty", name: "Title" }, ").").closeParagraph()

  // Table of contents: Word asks to update it when the document opens, LibreOffice updates it with Tools > Update
  section.body.withTableOfContents({ title: "Contents", levels: [1, 2] })

  section.body.withHeading("1. Introduction", 1, "intro")
  section.body.withText("This document shows the fields of the library: a table of contents, numbered captions and cross-references.").closeParagraph()

  section.body.withHeading("1.1 Numbered Captions", 2)
  section.body.withText("Sequence fields number captions by name, in document order:").closeParagraph()
  section.body.withParagraph((p) => p.withChunk((c) => c.italic().text("Figure ").sequence("Figure").text(": the first figure")))
  section.body.withParagraph((p) => p.withChunk((c) => c.italic().text("Figure ").sequence("Figure").text(": the second figure")))
  section.body.withParagraph((p) => p.withChunk((c) => c.italic().text("Table ").sequence("Table", "upperRoman").text(": a table numbered in roman numbers")))

  section.body.withHeading("1.2 Cross-References", 2)
  section.body.withText(
    "The introduction (",
    { special: "ref", bookmark: "intro" },
    ") starts on page ",
    { special: "pageRef", bookmark: "intro" },
    "; readers compute the page number when they update the fields."
  )
  section.body.closeParagraph()

  section.body.withHeading("2. Other Fields", 1)
  section.body
    .withText("Any field code can be written with its cached result, e.g. the author: ", { field: "AUTHOR", result: "RTF Builder" }, ".")
    .closeParagraph()
})

export default builder
