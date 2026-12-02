import { resolveSectionFormatting, RichTextDocumentModel } from "../document"
import { RTFLineNumbering, RTFSection, RTFSectionFormatting } from "../types"
import { toTwip } from "../utils"

import { generateBorderStyle, generateElements, SectionGeometry } from "./base"

/** Generate section formatting control words */
export function generateSectionFormatting(model: RichTextDocumentModel, formatting: Partial<RTFSectionFormatting> = {}): [string, SectionGeometry] {
  const parts: string[] = []

  // Section break type
  if (formatting.sectionBreak) {
    const breakMap: Record<RTFSectionFormatting["sectionBreak"], string> = {
      column: "\\sbkcol",
      nextPage: "\\sbkpage",
      evenPage: "\\sbkeven",
      oddPage: "\\sbkodd",
      none: "\\sbknone",
    }

    parts.push(breakMap[formatting.sectionBreak])
  }

  // Paper dimensions (swapped when the section orientation differs from the document orientation)
  const documentLandscape = model.pageSetup.landscape ?? false
  const landscape = formatting.landscape ?? documentLandscape
  const swap = landscape !== documentLandscape
  const pageWidth: number = toTwip(formatting.pageWidth ?? (swap ? model.pageSetup.paperHeight : model.pageSetup.paperWidth))
  const pageHeight: number = toTwip(formatting.pageHeight ?? (swap ? model.pageSetup.paperWidth : model.pageSetup.paperHeight))

  parts.push(`\\pgwsxn${pageWidth}`)
  parts.push(`\\pghsxn${pageHeight}`)

  // Margins
  const marginLeft: number = toTwip(formatting.margin?.left ?? model.pageSetup.margin?.left)
  const marginRight: number = toTwip(formatting.margin?.right ?? model.pageSetup.margin?.right)
  const marginTop: number = toTwip(formatting.margin?.top ?? model.pageSetup.margin?.top)
  const marginBottom: number = toTwip(formatting.margin?.bottom ?? model.pageSetup.margin?.bottom)

  parts.push(`\\marglsxn${marginLeft}`)
  parts.push(`\\margrsxn${marginRight}`)
  parts.push(`\\margtsxn${marginTop}`)
  parts.push(`\\margbsxn${marginBottom}`)
  if (formatting.marginMirror) parts.push("\\margmirsxn")

  // Gutter
  const gutter: number = toTwip(formatting.gutter ?? model.pageSetup.gutter)

  parts.push(`\\guttersxn${gutter}`)

  // Page options
  if (landscape) parts.push("\\lndscpsxn")

  // Header and footer distances
  if (formatting.headerDistance !== undefined) parts.push(`\\headery${toTwip(formatting.headerDistance)}`)
  if (formatting.footerDistance !== undefined) parts.push(`\\footery${toTwip(formatting.footerDistance)}`)

  // Vertical text alignment
  if (formatting.valign !== undefined) {
    const alignMap: Record<RTFSectionFormatting["valign"], string> = {
      top: "\\vertalt",
      center: "\\vertalc",
      bottom: "\\vertalb",
      justified: "\\vertalj",
    }

    parts.push(alignMap[formatting.valign])
  }

  // Column layout (with the width of each column and the space after it, when they differ)
  if (formatting.columnCount !== undefined) {
    parts.push(`\\cols${formatting.columnCount}`)
    if (formatting.columnSpacing !== undefined) {
      parts.push(`\\colsx${toTwip(formatting.columnSpacing)}`)
    }
    if (formatting.lineBetweenColumns) {
      parts.push("\\linebetcol")
    }
    formatting.columnWidths?.forEach((column, index) => {
      parts.push(`\\colno${index + 1}\\colw${toTwip(column.width)}`)
      if (column.spacing !== undefined) parts.push(`\\colsr${toTwip(column.spacing)}`)
    })
  }

  // Line numbering
  if (formatting.lineNumbering !== undefined) {
    const numbering = formatting.lineNumbering
    const restartMap: Record<NonNullable<RTFLineNumbering["restart"]>, string> = { page: "\\lineppage", section: "\\linerestart", continuous: "\\linecont" }

    parts.push(`\\linemod${numbering.countBy}`)
    if (numbering.distance !== undefined) parts.push(`\\linex${toTwip(numbering.distance)}`)
    if (numbering.start !== undefined) parts.push(`\\linestarts${numbering.start}`)
    if (numbering.restart !== undefined) parts.push(restartMap[numbering.restart])
  }

  // Page borders (\pgbrdropt8 measures their spacing from the text)
  if (formatting.pageBorders !== undefined) {
    const borders = formatting.pageBorders

    if (borders.top !== undefined) parts.push("\\pgbrdrt", generateBorderStyle(model, borders.top))
    if (borders.bottom !== undefined) parts.push("\\pgbrdrb", generateBorderStyle(model, borders.bottom))
    if (borders.left !== undefined) parts.push("\\pgbrdrl", generateBorderStyle(model, borders.left))
    if (borders.right !== undefined) parts.push("\\pgbrdrr", generateBorderStyle(model, borders.right))
    if (formatting.pageBorderOffsetFrom === "text") parts.push("\\pgbrdropt8")
  }

  // Page numbering
  if (formatting.pageNumberStart !== undefined) parts.push(`\\pgnstarts${formatting.pageNumberStart}`)
  if (formatting.pageNumberRestart !== undefined) parts.push(formatting.pageNumberRestart ? "\\pgnrestart" : "\\pgncont")
  if (formatting.pageNumberFormat !== undefined) {
    const formatMap: Record<RTFSectionFormatting["pageNumberFormat"], string> = {
      decimal: "\\pgndec",
      upperRoman: "\\pgnucrm",
      lowerRoman: "\\pgnlcrm",
      upperLetter: "\\pgnucltr",
      lowerLetter: "\\pgnlcltr",
    }

    parts.push(formatMap[formatting.pageNumberFormat])
  }

  // Include endnotes in this section
  if (formatting.endnotesHere) parts.push("\\endnhere")
  if (formatting.suppressEndnotes) parts.push("\\noendnotes")

  // Title page
  if (formatting.titlePage) parts.push("\\titlepg")

  return [
    parts.join(""),
    {
      pageWidth,
      pageHeight,
      marginLeft,
      marginRight,
      marginTop,
      marginBottom,
      gutter,
      contentWidth: pageWidth - marginLeft - marginRight - gutter,
      contentHeight: pageHeight - marginTop - marginBottom,
    },
  ]
}

/** Generate a document section */
export function generateSection(model: RichTextDocumentModel, section: RTFSection): string {
  const parts: string[] = []
  // style properties must be written with the section (like paragraph styles)
  const formatting = resolveSectionFormatting(model, section.formatting)

  // Section preamble
  const [sectionFormattingData, geometry] = generateSectionFormatting(model, formatting)

  parts.push("\\sectd")
  if (section.formatting.styleAlias !== undefined) parts.push(`\\ds${model.styleRegistry.index(section.formatting.styleAlias)}`)
  if (sectionFormattingData.length > 0) parts.push(sectionFormattingData)

  // Generate headers / footers
  if (formatting.titlePage && section.firstHeader) {
    parts.push("{\\headerf ")
    parts.push(generateElements(model, geometry, section.firstHeader, "\n", true))
    parts.push("}")
  }
  if (formatting.titlePage && section.firstFooter) {
    parts.push("{\\footerf ")
    parts.push(generateElements(model, geometry, section.firstFooter, "\n", true))
    parts.push("}")
  }
  if (section.header) {
    parts.push("{\\headerl ")
    parts.push(generateElements(model, geometry, section.evenHeader || section.header, "\n", true))
    parts.push("}")
    parts.push("{\\headerr ")
    parts.push(generateElements(model, geometry, section.header, "\n", true))
    parts.push("}")
  }
  if (section.footer) {
    parts.push("{\\footerl ")
    parts.push(generateElements(model, geometry, section.evenFooter || section.footer, "\n", true))
    parts.push("}")
    parts.push("{\\footerr ")
    parts.push(generateElements(model, geometry, section.footer, "\n", true))
    parts.push("}")
  }

  // Generate the section content
  const data = generateElements(model, geometry, section.content, "\n", "unlessEmpty")

  if (parts.length > 0 && data.length > 0 && !data.startsWith("\\") && !data.startsWith("{")) parts.push(" ")
  parts.push(data)

  return parts.join("")
}
