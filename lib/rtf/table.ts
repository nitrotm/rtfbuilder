import { RichTextDocumentModel } from "../document"
import {
  RTFColumnBreakElement,
  RTFElement,
  RTFTableCellFormatting,
  RTFTableElement,
  RTFTableFormatting,
  RTFTableRow,
  RTFTableRowFlag,
  RTFTableRowFormatting,
} from "../types"
import { cellColumnSpan, cellGridWidth, computeTableGeometry, mergeCellBorders, RTFTableGeometry, toTwip } from "../utils"

import { escapeRTFText, generateBorderStyle, generateElements, SectionGeometry } from "./base"

/** Generate table cell formatting control words */
export function generateTableCellFormatting(model: RichTextDocumentModel, formatting: Partial<RTFTableCellFormatting>): string {
  const parts: string[] = []

  // Cell merging
  if (formatting.hspan === "first") parts.push("\\clmgf")
  if (formatting.hspan === "next") parts.push("\\clmrg")
  if (formatting.vspan === "first") parts.push("\\clvmgf")
  if (formatting.vspan === "next") parts.push("\\clvmrg")

  // Cell vertical alignment
  if (formatting.valign !== undefined) {
    if (formatting.valign === "center") parts.push("\\clvertalc")
    else if (formatting.valign === "bottom") parts.push("\\clvertalb")
    else parts.push("\\clvertalt")
  }

  // Cell borders
  if (formatting.borders !== undefined) {
    if (formatting.borders.top) parts.push("\\clbrdrt", generateBorderStyle(model, formatting.borders.top))
    if (formatting.borders.bottom) parts.push("\\clbrdrb", generateBorderStyle(model, formatting.borders.bottom))
    if (formatting.borders.left) parts.push("\\clbrdrl", generateBorderStyle(model, formatting.borders.left))
    if (formatting.borders.right) parts.push("\\clbrdrr", generateBorderStyle(model, formatting.borders.right))
  }

  // Cell text direction and preferred width (in twips)
  if (formatting.textDirection !== undefined) {
    const directionMap: Record<RTFTableCellFormatting["textDirection"], string> = { lrtb: "\\cltxlrtb", tbrl: "\\cltxtbrl", btlr: "\\cltxbtlr" }

    parts.push(directionMap[formatting.textDirection])
  }
  if (formatting.width !== undefined) {
    parts.push(`\\clftsWidth3\\clwWidth${toTwip(formatting.width)}`)
  }

  // Cell shading
  if (formatting.backgroundColorAlias !== undefined) {
    parts.push(`\\clcbpat${model.colorRegistry.index(formatting.backgroundColorAlias)}`)
  }

  // Cell padding (\clpadfN3: the value is in twips, readers ignore padding without units)
  if (formatting.padding !== undefined) {
    if (formatting.padding.top !== undefined) parts.push(`\\clpadt${toTwip(formatting.padding.top)}\\clpadft3`)
    if (formatting.padding.bottom !== undefined) parts.push(`\\clpadb${toTwip(formatting.padding.bottom)}\\clpadfb3`)
    if (formatting.padding.left !== undefined) parts.push(`\\clpadl${toTwip(formatting.padding.left)}\\clpadfl3`)
    if (formatting.padding.right !== undefined) parts.push(`\\clpadr${toTwip(formatting.padding.right)}\\clpadfr3`)
  }
  return parts.join("")
}

/** Generate table row formatting control words */
export function generateTableRowFormatting(
  _model: RichTextDocumentModel,
  tableFormatting: Partial<RTFTableFormatting>,
  formatting: Partial<RTFTableRowFormatting>
): string {
  const parts: string[] = []

  // Half the space between cells, for readers without cell padding (\clpad*)
  const gap = tableFormatting.cellPadding?.left ?? tableFormatting.cellPadding?.right

  if (gap !== undefined) parts.push(`\\trgaph${toTwip(gap)}`)

  // Row height and left edge (the right indent only narrows the table, there is no control word for it)
  if (formatting.height) parts.push(`\\trrh${toTwip(formatting.height)}`)
  if (tableFormatting.leftIndent) parts.push(`\\trleft${toTwip(tableFormatting.leftIndent)}`)

  // Cell spacing on every side, in twips (\trspdfN3), like w:tblCellSpacing
  if (tableFormatting.cellSpacing) {
    const spacing = toTwip(tableFormatting.cellSpacing)

    parts.push(`\\trspdl${spacing}\\trspdt${spacing}\\trspdb${spacing}\\trspdr${spacing}\\trspdfl3\\trspdft3\\trspdfb3\\trspdfr3`)
  }

  // Layout fitted to the content, and preferred table width (automatic, unless the table has a width)
  if (tableFormatting.layout === "auto") parts.push("\\trautofit1")
  if (tableFormatting.width !== undefined) parts.push(`\\trftsWidth3\\trwWidth${toTwip(tableFormatting.width)}`)
  else if (tableFormatting.layout === "auto") parts.push("\\trftsWidth1")

  // Row alignment
  const alignMap: Record<RTFTableFormatting["align"], string> = {
    left: "\\trql",
    center: "\\trqc",
    right: "\\trqr",
  }

  parts.push(alignMap[tableFormatting.align || "left"])

  // Row flags
  const flagsMap: Record<RTFTableRowFlag, string> = {
    repeatHeader: "\\trhdr",
    keepTogether: "\\trkeep",
    lastRow: "\\lastrow",
  }
  const flags: RTFTableRowFlag[] = formatting.flags || []

  flags.forEach((flag) => parts.push(flagsMap[flag] || ""))

  // Title and description of the table for accessibility, starred: readers that do not know them (LibreOffice) skip them
  if (tableFormatting.caption !== undefined) parts.push(`{\\*\\tblcaption ${escapeRTFText(tableFormatting.caption)}}`)
  if (tableFormatting.description !== undefined) parts.push(`{\\*\\tbldescription ${escapeRTFText(tableFormatting.description)}}`)
  return parts.join("")
}

/** Whether elements end with a table (possibly the last element of a container) */
function endsWithTable(elements: (RTFElement | RTFColumnBreakElement)[]): boolean {
  const last = elements[elements.length - 1]

  return last?.type === "table" || (last?.type === "container" && endsWithTable(last.content))
}

/** Whether elements contain a table (possibly in a container) */
function containsTable(elements: (RTFElement | RTFColumnBreakElement)[]): boolean {
  return elements.some((element) => element.type === "table" || (element.type === "container" && containsTable(element.content)))
}

/** Generate a table element: a nested table when generated in a table cell, sized to the content width of that cell */
export function generateTable(model: RichTextDocumentModel, geometry: SectionGeometry, element: RTFTableElement): string {
  const parts: string[] = []
  const formatting = element.formatting
  const depth = (geometry.tableDepth ?? 0) + 1

  // Compute table layout (shared with docx)
  const tableGeometry = computeTableGeometry(element, geometry.contentWidth)

  element.rows.forEach((row, index) => {
    const isFirstRow = index === 0
    const isLastRow = index === element.rows.length - 1

    // Pass table context to row generation
    parts.push(generateTableRow(model, geometry, tableGeometry, formatting, row, isFirstRow, isLastRow, depth))
  })
  return parts.join("\n")
}

/** Generate a table row */
export function generateTableRow(
  model: RichTextDocumentModel,
  geometry: SectionGeometry,
  tableGeometry: RTFTableGeometry,
  tableFormatting: Partial<RTFTableFormatting>,
  row: RTFTableRow,
  isFirstRow: boolean,
  isLastRow: boolean,
  depth: number = 1
): string {
  const definitions: string[] = []
  const formatting = row.formatting

  // Table row preamble
  definitions.push("\\trowd", generateTableRowFormatting(model, tableFormatting, formatting))

  // Define cell boundaries and properties (a row with fewer cells than columns is padded with empty cells): the cell edges
  // only depend on the column grid, so that the rows of a table line up (borders are drawn on the edges, like in docx)
  const cellCount = Math.max(row.cells.length, tableGeometry.columnWidths.length)
  let cellX = tableGeometry.left

  for (let index = 0; index < cellCount; index++) {
    const cell = index < row.cells.length ? row.cells[index] : undefined
    const isFirstCell = index === 0
    const isLastCell = index === cellCount - 1
    const cellFormatting = cell?.formatting || {}
    const borders = mergeCellBorders(tableFormatting.borders, formatting.borders, cellFormatting.borders, isFirstRow, isLastRow, isFirstCell, isLastCell)

    cellX += tableGeometry.columnWidths[index] || 0
    definitions.push(
      generateTableCellFormatting(model, {
        ...cellFormatting,
        // the preferred width of the cell, or the width of its grid column
        width: cellFormatting.width ?? cellGridWidth(tableGeometry, index),
        borders,
        backgroundColorAlias: cellFormatting.backgroundColorAlias || formatting.backgroundColorAlias || tableFormatting.backgroundColorAlias,
        padding: cellFormatting.padding || tableFormatting.cellPadding,
      })
    )
    definitions.push(`\\cellx${cellX}`)
  }

  // Cell content, as wide as the cell without its padding (the width of nested tables); the cell mark ends the last paragraph of
  // the cell, so a nested cell without paragraphs or a cell ending with a nested table gets an empty paragraph for it
  const contents: string[] = []
  const markParagraph = `\\pard\\plain\\intbl\\itap${depth}`
  let nested = false

  for (let index = 0; index < cellCount; index++) {
    const cell = index < row.cells.length ? row.cells[index] : undefined
    const content = cell?.content || []
    const padding = cell?.formatting.padding || tableFormatting.cellPadding
    const width = cellGridWidth(tableGeometry, index, cellColumnSpan(row, index, tableGeometry.columnWidths.length))
    const contentWidth = Math.max(0, width - toTwip(padding?.left) - toTwip(padding?.right))
    const data = generateElements(model, { ...geometry, tableDepth: depth, contentWidth }, content, "", true)

    if (data.length > 0 && !data.startsWith("\\") && !data.startsWith("{")) {
      contents.push(" ")
    }
    contents.push(data)
    if (endsWithTable(content) || (depth > 1 && data.length === 0)) {
      contents.push(markParagraph)
    }
    contents.push(depth > 1 ? "\\nestcell" : "\\cell")
    nested ||= containsTable(content)
  }

  // a nested row ends with its definition, readers without nested tables get a paragraph instead (\nonesttables); a row
  // containing nested tables repeats its definition before \row, the nested definitions came after its own
  if (depth > 1) {
    return `${contents.join("")}{\\*\\nesttableprops${definitions.join("")}\\nestrow}{\\nonesttables\\par}`
  }
  return `{${definitions.join("")}${contents.join("")}${nested ? `${markParagraph}${definitions.join("")}` : ""}\\row}`
}
