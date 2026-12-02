import {
  RTFColumnBreakElement,
  RTFElement,
  RTFTableCell,
  RTFTableCellFormatting,
  RTFTableElement,
  RTFTableFormatting,
  RTFTableRow,
  RTFTableRowFormatting,
} from "../types"
import { cellGridWidth, computeTableGeometry, mergeCellBorders, RTFRegistry, RTFTableGeometry, toTwip } from "../utils"

import { convertBorderProps, convertColorToHex, generateElements, OOXMLDocumentModel, OOXMLRelationship, SectionGeometry } from "./base"

/** Whether elements end with a table (possibly the last element of a container) */
function endsWithTable(elements: (RTFElement | RTFColumnBreakElement)[]): boolean {
  const last = elements[elements.length - 1]

  return last?.type === "table" || (last?.type === "container" && endsWithTable(last.content))
}

/** Generate table from RTFTableElement */
export function generateTable(
  model: OOXMLDocumentModel,
  relationshipRegistry: RTFRegistry<OOXMLRelationship>,
  geometry: SectionGeometry,
  element: RTFTableElement
): JSX.IntrinsicElements {
  const formattingChildren: JSX.IntrinsicElements[] = []
  const formatting = element.formatting || {}

  // Compute table layout (shared with rtf): the table width is the width of its grid
  const tableGeometry = computeTableGeometry(element, geometry.contentWidth)

  // preferred width: automatic for a table fitted to its content without a width
  formattingChildren.push(
    formatting.layout === "auto" && formatting.width === undefined ? <w:tblW w:type="auto" w:w={0} /> : <w:tblW w:type="dxa" w:w={tableGeometry.tableWidth} />
  )

  // Table alignment
  const alignMap: Record<RTFTableFormatting["align"], string> = {
    left: "start",
    center: "center",
    right: "end",
  }

  formattingChildren.push(<w:jc w:val={alignMap[formatting.align || "left"]} />)
  if (formatting.cellSpacing !== undefined) {
    formattingChildren.push(<w:tblCellSpacing w:type="dxa" w:w={toTwip(formatting.cellSpacing)} />)
  }
  formattingChildren.push(<w:tblInd w:type="dxa" w:w={toTwip(formatting.leftIndent) + toTwip(formatting.cellPadding?.left)} />)
  if (formatting.borders !== undefined) {
    formattingChildren.push(
      <w:tblBorders>
        {formatting.borders.top && <w:top {...convertBorderProps(model, formatting.borders.top)} />}
        {formatting.borders.left && <w:start {...convertBorderProps(model, formatting.borders.left)} />}
        {formatting.borders.bottom && <w:bottom {...convertBorderProps(model, formatting.borders.bottom)} />}
        {formatting.borders.right && <w:end {...convertBorderProps(model, formatting.borders.right)} />}
        {formatting.borders.horizontal && <w:insideH {...convertBorderProps(model, formatting.borders.horizontal)} />}
        {formatting.borders.vertical && <w:insideV {...convertBorderProps(model, formatting.borders.vertical)} />}
      </w:tblBorders>
    )
  }
  formattingChildren.push(<w:tblLayout w:type={formatting.layout === "auto" ? "autofit" : "fixed"} />)
  formattingChildren.push(
    <w:tblCellMar>
      <w:top w:type="dxa" w:w={toTwip(formatting.cellPadding?.top)} />
      <w:start w:type="dxa" w:w={toTwip(formatting.cellPadding?.left)} />
      <w:bottom w:type="dxa" w:w={toTwip(formatting.cellPadding?.bottom)} />
      <w:end w:type="dxa" w:w={toTwip(formatting.cellPadding?.right)} />
    </w:tblCellMar>
  )
  // title and description of the table for accessibility
  if (formatting.caption !== undefined) {
    formattingChildren.push(<w:tblCaption w:val={formatting.caption} />)
  }
  if (formatting.description !== undefined) {
    formattingChildren.push(<w:tblDescription w:val={formatting.description} />)
  }

  // Generate table rows
  const children: JSX.IntrinsicElements[] = []

  if (element.columns && element.columns.length > 0) {
    const gridChildren: JSX.IntrinsicElements[] = []

    for (const width of tableGeometry.columnWidths) {
      gridChildren.push(<w:gridCol w:w={width} />)
    }
    children.push(<w:tblGrid>{gridChildren}</w:tblGrid>)
  }

  element.rows.forEach((row, index) => {
    const isFirstRow = index === 0
    const isLastRow = index === element.rows.length - 1

    children.push(generateTableRow(model, relationshipRegistry, geometry, tableGeometry, row, formatting, isFirstRow, isLastRow))
  })
  return (
    <w:tbl>
      <w:tblPr>{formattingChildren}</w:tblPr>
      {children}
    </w:tbl>
  )
}

/** Generate table row from RTFTableRow */
function generateTableRow(
  model: OOXMLDocumentModel,
  relationshipRegistry: RTFRegistry<OOXMLRelationship>,
  geometry: SectionGeometry,
  tableGeometry: RTFTableGeometry,
  row: RTFTableRow,
  tableFormatting: Partial<RTFTableFormatting>,
  isFirstRow: boolean,
  isLastRow: boolean
): JSX.IntrinsicElements {
  const formattingChildren: JSX.IntrinsicElements[] = []
  const formatting = row.formatting || {}

  if (row.formatting.flags?.includes("keepTogether")) {
    formattingChildren.push(<w:cantSplit />)
  }

  // Row height
  if (row.formatting.height !== undefined) {
    const heightTwips = toTwip(row.formatting.height)

    formattingChildren.push(<w:trHeight w:val={Math.abs(heightTwips)} w:hRule={heightTwips < 0 ? "exact" : "atLeast"} />)
  }

  if (row.formatting.flags?.includes("repeatHeader")) {
    formattingChildren.push(<w:tblHeader />)
  }

  // Generate table cells
  const children: JSX.IntrinsicElements[] = []

  // a merged cell covers the grid columns of the cells merged into it
  for (let index = 0; index < tableGeometry.columnWidths.length;) {
    const isFirstCell = index === 0
    const cell = index < row.cells.length ? row.cells[index] : { formatting: {}, content: [] }
    let colSpan = 1

    if (cell.formatting.hspan === "first") {
      while (
        index + colSpan < tableGeometry.columnWidths.length &&
        index + colSpan < row.cells.length &&
        row.cells[index + colSpan].formatting.hspan === "next"
      ) {
        colSpan++
      }
    }

    // the last cell is the one reaching the last grid column (rows with fewer cells are padded with empty cells)
    const isLastCell = index + colSpan === tableGeometry.columnWidths.length

    children.push(
      generateTableCell(
        model,
        relationshipRegistry,
        geometry,
        tableGeometry,
        tableFormatting,
        formatting,
        cell,
        index,
        colSpan,
        isFirstRow,
        isLastRow,
        isFirstCell,
        isLastCell
      )
    )
    index += colSpan
  }
  return (
    <w:tr>
      {formattingChildren.length > 0 && <w:trPr>{formattingChildren}</w:trPr>}
      {children}
    </w:tr>
  )
}

/** Generate table cell from RTFTableCell */
function generateTableCell(
  model: OOXMLDocumentModel,
  relationshipRegistry: RTFRegistry<OOXMLRelationship>,
  geometry: SectionGeometry,
  tableGeometry: RTFTableGeometry,
  tableFormatting: Partial<RTFTableFormatting>,
  rowFormatting: Partial<RTFTableRowFormatting>,
  cell: RTFTableCell,
  gridIndex: number,
  colSpan: number,
  isFirstRow: boolean,
  isLastRow: boolean,
  isFirstCell: boolean,
  isLastCell: boolean
): JSX.IntrinsicElements {
  const formattingChildren: JSX.IntrinsicElements[] = []
  const formatting = cell.formatting || {}

  // Preferred width: the width of the cell, or of the grid columns it covers
  formattingChildren.push(<w:tcW w:type="dxa" w:w={toTwip(formatting.width, cellGridWidth(tableGeometry, gridIndex, colSpan))} />)

  // Horizontal merge (colspan)
  if (colSpan > 1) {
    formattingChildren.push(<w:gridSpan w:val={colSpan} />)
  }

  // Vertical merge (rowspan)
  if (formatting.vspan) {
    switch (formatting.vspan) {
      case "first":
        formattingChildren.push(<w:vMerge w:val="restart" />)
        break
      case "next":
        formattingChildren.push(<w:vMerge w:val="continue" />)
        break
    }
  }

  // borders
  const borders = mergeCellBorders(tableFormatting.borders, rowFormatting.borders, formatting.borders, isFirstRow, isLastRow, isFirstCell, isLastCell)

  if (borders !== undefined && (borders.top || borders.left || borders.bottom || borders.right)) {
    formattingChildren.push(
      <w:tcBorders>
        {borders.top && <w:top {...convertBorderProps(model, borders.top)} />}
        {borders.left && <w:start {...convertBorderProps(model, borders.left)} />}
        {borders.bottom && <w:bottom {...convertBorderProps(model, borders.bottom)} />}
        {borders.right && <w:end {...convertBorderProps(model, borders.right)} />}
      </w:tcBorders>
    )
  }

  // Cell background color (falling back to the row then the table background, like RTF)
  const backgroundColorAlias = formatting.backgroundColorAlias || rowFormatting.backgroundColorAlias || tableFormatting.backgroundColorAlias

  if (backgroundColorAlias !== undefined) {
    formattingChildren.push(<w:shd w:val="clear" w:fill={convertColorToHex(model.colorRegistry.get(backgroundColorAlias).item)} />)
  }

  // Cell padding
  if (formatting.padding !== undefined) {
    formattingChildren.push(
      <w:tcMar>
        {formatting.padding.top !== undefined && <w:top w:type="dxa" w:w={toTwip(formatting.padding.top)} />}
        {formatting.padding.left !== undefined && <w:start w:type="dxa" w:w={toTwip(formatting.padding.left)} />}
        {formatting.padding.bottom !== undefined && <w:bottom w:type="dxa" w:w={toTwip(formatting.padding.bottom)} />}
        {formatting.padding.right !== undefined && <w:end w:type="dxa" w:w={toTwip(formatting.padding.right)} />}
      </w:tcMar>
    )
  }

  // Text direction (Word's transitional values)
  if (formatting.textDirection !== undefined) {
    const directionMap: Record<RTFTableCellFormatting["textDirection"], string> = { lrtb: "lrTb", tbrl: "tbRl", btlr: "btLr" }

    formattingChildren.push(<w:textDirection w:val={directionMap[formatting.textDirection]} />)
  }

  // Add alignment
  if (formatting.valign !== undefined) {
    const alignMap: Record<RTFTableCellFormatting["valign"], string> = {
      top: "top",
      center: "center",
      bottom: "bottom",
    }

    formattingChildren.push(<w:vAlign w:val={alignMap[formatting.valign]} />)
  }

  // Generate cell content, as wide as the cell without its padding (the width of nested tables); a cell must end with a
  // paragraph, so an empty cell or a cell ending with a nested table gets an empty one
  const children: JSX.IntrinsicElements[] = []
  const padding = formatting.padding || tableFormatting.cellPadding
  const contentWidth = Math.max(0, cellGridWidth(tableGeometry, gridIndex, colSpan) - toTwip(padding?.left) - toTwip(padding?.right))

  if (cell.content && cell.content.length > 0) {
    children.push(...generateElements(model, relationshipRegistry, { ...geometry, contentWidth }, cell.content))
  }
  if (children.length === 0 || endsWithTable(cell.content || [])) {
    children.push(<w:p></w:p>)
  }
  return (
    <w:tc>
      {formattingChildren.length > 0 && <w:tcPr>{formattingChildren}</w:tcPr>}
      {children}
    </w:tc>
  )
}
