import { resolveParagraphFormatting } from "../document"
import { fieldResults, tableOfContentsInstruction, tableOfContentsPlaceholder, tocStyleAlias } from "../fields"
import { RTFParagraphElement, RTFTableOfContentsElement } from "../types"

import { OOXMLDocumentModel, styleId } from "./base"
import { generateCharacterStyles } from "./character"
import { generateParagraphProperties } from "./paragraph"

function spacePreserve(text: string): string | undefined {
  return text.match(/^\s/) || text.match(/\s$/) ? "preserve" : undefined
}

/**
 * Generate a table of contents: a TOC field whose cached result has a paragraph per heading (linked to the bookmark around
 * the heading), or the placeholder text when there are no headings; the field begins in the first paragraph and ends in the
 * last one, and readers fill in the page numbers when they update it
 */
export function generateTableOfContents(model: OOXMLDocumentModel, element: RTFTableOfContentsElement): JSX.IntrinsicElements[] {
  const entries = fieldResults(model).tableOfContents.get(element) ?? []
  const items = entries.length > 0 ? entries : [{ level: undefined, text: tableOfContentsPlaceholder(element), bookmark: undefined }]

  return items.map((entry, index) => {
    const styleAlias = entry.level !== undefined && model.styleRegistry.has(tocStyleAlias(entry.level)) ? tocStyleAlias(entry.level) : undefined
    const { formatting, characterFormatting } = resolveParagraphFormatting(model, { styleAlias })
    const properties = generateParagraphProperties(model, formatting, { pStyle: styleAlias !== undefined ? styleId(model, styleAlias) : undefined })
    const runProperties = generateCharacterStyles(model, characterFormatting)
    const rPr = runProperties.length > 0 && <w:rPr>{runProperties}</w:rPr>
    const text = (
      <w:r>
        {rPr}
        <w:t xml:space={spacePreserve(entry.text)}>{entry.text}</w:t>
      </w:r>
    )

    return (
      <w:p>
        {properties.length > 0 && <w:pPr>{properties}</w:pPr>}
        {index === 0 && (
          <>
            <w:r>
              {rPr}
              <w:fldChar w:fldCharType="begin" />
            </w:r>
            <w:r>
              {rPr}
              <w:instrText xml:space="preserve">{` ${tableOfContentsInstruction(element)} `}</w:instrText>
            </w:r>
            <w:r>
              {rPr}
              <w:fldChar w:fldCharType="separate" />
            </w:r>
          </>
        )}
        {element.hyperlinks && entry.bookmark !== undefined ? <w:hyperlink w:anchor={entry.bookmark}>{text}</w:hyperlink> : text}
        {index === items.length - 1 && (
          <w:r>
            {rPr}
            <w:fldChar w:fldCharType="end" />
          </w:r>
        )}
      </w:p>
    )
  })
}

/**
 * Bookmark around a heading listed by a table of contents: its start and end, undefined when the heading is not listed (the
 * ids follow those of the bookmarks of the document)
 */
export function headingBookmark(model: OOXMLDocumentModel, paragraph: RTFParagraphElement): [JSX.IntrinsicElements, JSX.IntrinsicElements] | undefined {
  const bookmark = fieldResults(model).headingBookmarks.get(paragraph)

  if (bookmark === undefined) {
    return undefined
  }

  const id = model.bookmarkRegistry.size + bookmark.number

  return [<w:bookmarkStart w:id={id} w:name={bookmark.name} />, <w:bookmarkEnd w:id={id} />]
}
