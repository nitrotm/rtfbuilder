import { describe, expect, it } from "vitest"

import * as root from "../../lib"
import * as builder from "../../lib/builder"
import * as html from "../../lib/html"
import * as ooxml from "../../lib/ooxml"
import * as rtf from "../../lib/rtf"
import * as validation from "../../lib/validation"

describe("package entry points", () => {
  it("rtfbuilder exports the unit helpers, picture helpers and the builder", () => {
    expect(Object.keys(root).sort()).toEqual([
      "DEFAULT_COLOR_ALIAS",
      "DEFAULT_FONT_ALIAS",
      "DEFAULT_PARAGRAPH_STYLE_ALIAS",
      "RichTextDocumentBuilder",
      "cm",
      "createPictureDataFromBinary",
      "createPictureDataFromImage",
      "inch",
      "mm",
      "pt",
      "px",
      "readBase64",
    ])
    expect(root.RichTextDocumentBuilder).toBe(builder.RichTextDocumentBuilder)
  })

  it("rtfbuilder/builder exports the document builder", () => {
    expect(Object.keys(builder)).toEqual(["RichTextDocumentBuilder"])
    expect(new builder.RichTextDocumentBuilder()).toBeInstanceOf(builder.RichTextDocumentBuilder)
  })

  it("rtfbuilder/rtf and rtfbuilder/ooxml export the renderers", () => {
    expect(Object.keys(rtf)).toEqual(["RTFDocument"])
    expect(Object.keys(ooxml)).toEqual(["OOXMLDocument"])
    expect(typeof new rtf.RTFDocument().render()).toBe("string")
    expect(new ooxml.OOXMLDocument().render()).toBeInstanceOf(Uint8Array)
  })

  it("rtfbuilder/html exports the converter and its style aliases", () => {
    expect(typeof html.createBuilderFromSimpleHtml).toBe("function")
    expect({
      h1: html.HTML_STYLE_H1,
      h6: html.HTML_STYLE_H6,
      normal: html.HTML_STYLE_NORMAL,
      code: html.HTML_STYLE_CODE,
      quote: html.HTML_STYLE_QUOTE,
      list: html.HTML_STYLE_LIST,
      table: html.HTML_STYLE_TABLE,
      comment: html.HTML_STYLE_COMMENT,
      hyperlink: html.HTML_STYLE_HYPERLINK,
    }).toEqual({
      h1: "heading 1",
      h6: "heading 6",
      normal: "normal",
      code: "code",
      quote: "quote",
      list: "list",
      table: "table",
      comment: "comment",
      hyperlink: "hyperlink",
    })
  })

  it("rtfbuilder/validation exports a validator implementing every hook", () => {
    expect(Object.keys(validation)).toEqual(["RTF_DOCUMENT_VALIDATOR"])
    expect(Object.keys(validation.RTF_DOCUMENT_VALIDATOR).sort()).toEqual([
      "validateColorEntry",
      "validateCommentEntry",
      "validateDocumentInfo",
      "validateDocumentLanguage",
      "validateFontEntry",
      "validateListEntry",
      "validatePageSetup",
      "validatePropertyEntry",
      "validateSection",
      "validateStyleEntry",
      "validateTypography",
      "validateVariableEntry",
      "validateViewSettings",
    ])
    for (const hook of Object.values(validation.RTF_DOCUMENT_VALIDATOR)) {
      expect(typeof hook).toBe("function")
    }
  })
})

describe("regressions", () => {
  it("DEFAULT_*_ALIAS constants are exported as values", () => {
    const values = root as unknown as Record<string, unknown>

    expect({
      color: values.DEFAULT_COLOR_ALIAS,
      font: values.DEFAULT_FONT_ALIAS,
      style: values.DEFAULT_PARAGRAPH_STYLE_ALIAS,
    }).toEqual({ color: "auto", font: "default", style: "default" })
  })
})
