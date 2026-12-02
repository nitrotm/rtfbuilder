import { RichTextDocumentBuilder } from "../../lib"
import { AbstractRichTextDocument, footnoteContent, RichTextDocumentModel, RichTextDocumentOptions } from "../../lib/document"
import { RTFCharacterElement, RTFElement, RTFFootnoteElement, RTFParagraphElement, RTFTableElement } from "../../lib/types"
import { RTF_DOCUMENT_VALIDATOR } from "../../lib/validation"

/** Document whose "rendering" is its internal model, to assert on what a builder produces */
export class ModelDocument extends AbstractRichTextDocument<RichTextDocumentModel> {
  constructor(options: Partial<RichTextDocumentOptions> = {}) {
    super(options)
  }

  override render(): RichTextDocumentModel {
    return this.model
  }
}

/** Build a builder into a fresh model (optionally validated) */
export function buildModel(builder: RichTextDocumentBuilder, validate = false): RichTextDocumentModel {
  return builder.buildInto(new ModelDocument(validate ? { validator: RTF_DOCUMENT_VALIDATOR } : {})).render()
}

/** Body content of the first section */
export function body(builder: RichTextDocumentBuilder): RTFElement[] {
  return buildModel(builder).sections[0].content as RTFElement[]
}

/** Narrow an element to a paragraph (throws otherwise) */
export function asParagraph(element: RTFElement | undefined): RTFParagraphElement {
  if (element?.type !== "paragraph") {
    throw new Error(`Expected a paragraph, got ${element?.type}`)
  }
  return element
}

/** Narrow an element to a table (throws otherwise) */
export function asTable(element: RTFElement | undefined): RTFTableElement {
  if (element?.type !== "table") {
    throw new Error(`Expected a table, got ${element?.type}`)
  }
  return element
}

/** Text of a character element (text items only) */
export function chunkText(chunk: RTFCharacterElement): string {
  return chunk.content.map((item) => (item.type === "text" ? item.text : "")).join("")
}

/** Text of a paragraph (text items only) */
export function paragraphText(paragraph: RTFParagraphElement): string {
  return paragraph.content.map(chunkText).join("")
}

/** First paragraph of a footnote or endnote (the paragraph with its mark) */
export function noteParagraph(footnote: RTFFootnoteElement): RTFParagraphElement {
  return asParagraph(footnoteContent(footnote)[0])
}
