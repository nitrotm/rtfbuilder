import { resolveParagraphFormatting, RichTextDocumentModel } from "../document"
import { fieldResults, tableOfContentsInstruction, tableOfContentsPlaceholder, tocStyleAlias } from "../fields"
import { RTFParagraphElement, RTFTableOfContentsElement } from "../types"

import { escapeRTFText, SectionGeometry, tablePreamble } from "./base"
import { escapeRTFContent, generateCharacterFormatting } from "./character"
import { generateParagraphFormatting } from "./paragraph"

/** Paragraph preamble of a table of contents entry, in the style of its level when the document has it */
function entryPreamble(model: RichTextDocumentModel, geometry: SectionGeometry, level: number | undefined): string {
  const styleAlias = level !== undefined && model.styleRegistry.has(tocStyleAlias(level)) ? tocStyleAlias(level) : undefined
  const { formatting, characterFormatting } = resolveParagraphFormatting(model, { styleAlias })
  const style = styleAlias !== undefined ? `\\s${model.styleRegistry.index(styleAlias)}` : ""

  return `\\pard\\plain${tablePreamble(geometry)}${style}${generateCharacterFormatting(model, characterFormatting)}${generateParagraphFormatting(model, formatting)} `
}

/**
 * Generate a table of contents: a TOC field whose cached result has a paragraph per heading (linked to the bookmark around
 * the heading), or the placeholder text when there are no headings; readers fill in the page numbers when they update it
 */
export function generateTableOfContents(model: RichTextDocumentModel, geometry: SectionGeometry, element: RTFTableOfContentsElement): string {
  const entries = fieldResults(model).tableOfContents.get(element) ?? []
  const instruction = `{\\field{\\*\\fldinst ${escapeRTFText(tableOfContentsInstruction(element))}}{\\fldrslt `
  const parts: string[] = []

  if (entries.length === 0) {
    return `${entryPreamble(model, geometry, undefined)}${instruction}${escapeRTFContent(tableOfContentsPlaceholder(element))}}}\\par`
  }
  entries.forEach((entry, index) => {
    const text = escapeRTFContent(entry.text)

    // the entries are paragraphs of the field result: the field ends with the last entry, before its \par
    parts.push(index === 0 ? `${entryPreamble(model, geometry, entry.level)}${instruction}` : `\\par${entryPreamble(model, geometry, entry.level)}`)
    parts.push(element.hyperlinks ? `{\\field{\\*\\fldinst HYPERLINK \\\\l "${escapeRTFText(entry.bookmark)}"}{\\fldrslt ${text}}}` : text)
  })
  parts.push("}}\\par")
  return parts.join("")
}

/** Bookmark around a heading listed by a table of contents: its start and end, empty when the heading is not listed */
export function headingBookmark(model: RichTextDocumentModel, paragraph: RTFParagraphElement): [string, string] {
  const bookmark = fieldResults(model).headingBookmarks.get(paragraph)

  return bookmark === undefined ? ["", ""] : [`{\\*\\bkmkstart ${escapeRTFText(bookmark.name)}}`, `{\\*\\bkmkend ${escapeRTFText(bookmark.name)}}`]
}
