import { RichTextDocumentModel } from "../document"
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

import { validateElements, validateRTFBorder, validateRTFRect, validateRTFSize } from "./base"

/**
 * Validate table formatting properties
 */
export function validateTableFormatting(model: RichTextDocumentModel, formatting: Partial<RTFTableFormatting> = {}): void {
  // Validate nesting level
  if (formatting.nestedLevel !== undefined) {
    if (!Number.isInteger(formatting.nestedLevel) || formatting.nestedLevel < 0 || formatting.nestedLevel > 9) {
      throw new Error(`Table nesting level must be between 0-9, got ${formatting.nestedLevel}`)
    }
  }
  if (formatting.layout !== undefined && formatting.layout !== "fixed" && formatting.layout !== "auto") {
    throw new Error(`Table layout must be "fixed" or "auto", got ${formatting.layout}`)
  }

  // Validate dimensions
  validateRTFSize(formatting.width, "width")
  validateRTFSize(formatting.leftIndent, "leftIndent", true, true)
  validateRTFSize(formatting.rightIndent, "rightIndent", true, true)

  // Validate cell styles
  if (formatting.borders) {
    validateRTFBorder(model, formatting.borders.top, "cell.borders.top")
    validateRTFBorder(model, formatting.borders.right, "cell.borders.right")
    validateRTFBorder(model, formatting.borders.bottom, "cell.borders.bottom")
    validateRTFBorder(model, formatting.borders.left, "cell.borders.left")
    validateRTFBorder(model, formatting.borders.horizontal, "cell.borders.horizontal")
    validateRTFBorder(model, formatting.borders.vertical, "cell.borders.vertical")
  }
  if (formatting.backgroundColorAlias !== undefined && !model.colorRegistry.has(formatting.backgroundColorAlias)) {
    throw new Error(`Cell background color "${formatting.backgroundColorAlias}" not found.`)
  }
  validateRTFSize(formatting.cellSpacing, "cellSpacing", true)
  validateRTFRect(formatting.cellPadding, "cellPadding", true)
}

/**
 * Validate table row formatting properties
 */
export function validateTableRowFormatting(model: RichTextDocumentModel, formatting: Partial<RTFTableRowFormatting> = {}): void {
  // Validate row height (can be negative for exact height)
  validateRTFSize(formatting.height, "height", true, true)

  // Validate cell styles
  if (formatting.borders) {
    validateRTFBorder(model, formatting.borders.top, "cell.borders.top")
    validateRTFBorder(model, formatting.borders.right, "cell.borders.right")
    validateRTFBorder(model, formatting.borders.bottom, "cell.borders.bottom")
    validateRTFBorder(model, formatting.borders.left, "cell.borders.left")
    validateRTFBorder(model, formatting.borders.vertical, "cell.borders.vertical")
  }
  if (formatting.backgroundColorAlias !== undefined && !model.colorRegistry.has(formatting.backgroundColorAlias)) {
    throw new Error(`Cell background color "${formatting.backgroundColorAlias}" not found.`)
  }

  // Validate flags for conflicts
  if (formatting.flags) {
    if (formatting.flags.includes("repeatHeader") && formatting.flags.includes("lastRow")) {
      throw new Error("Table row cannot be both a repeating header and the last row")
    }
  }
}

/**
 * Validate table cell formatting properties
 */
export function validateTableCellFormatting(model: RichTextDocumentModel, formatting: Partial<RTFTableCellFormatting> = {}): void {
  // Validate the preferred width and text direction
  validateRTFSize(formatting.width, "width")
  if (formatting.textDirection !== undefined && !["lrtb", "tbrl", "btlr"].includes(formatting.textDirection)) {
    throw new Error(`Cell text direction must be "lrtb", "tbrl" or "btlr", got ${formatting.textDirection}`)
  }

  // Validate merge spans
  if (formatting.hspan !== undefined) {
    if (formatting.hspan !== "none" && formatting.hspan !== "first" && formatting.hspan !== "next") {
      throw new Error(`Invalid horizontal span value: ${formatting.hspan}. Must be "none", "first", or "next"`)
    }
  }
  if (formatting.vspan !== undefined) {
    if (formatting.vspan !== "none" && formatting.vspan !== "first" && formatting.vspan !== "next") {
      throw new Error(`Invalid vertical span value: ${formatting.vspan}. Must be "none", "first", or "next"`)
    }
  }

  // Validate cell styles
  if (formatting.borders) {
    validateRTFBorder(model, formatting.borders.top, "cell.borders.top")
    validateRTFBorder(model, formatting.borders.right, "cell.borders.right")
    validateRTFBorder(model, formatting.borders.bottom, "cell.borders.bottom")
    validateRTFBorder(model, formatting.borders.left, "cell.borders.left")
  }
  validateRTFRect(formatting.padding, "cell.padding", true)
  if (formatting.backgroundColorAlias !== undefined && !model.colorRegistry.has(formatting.backgroundColorAlias)) {
    throw new Error(`Cell background color "${formatting.backgroundColorAlias}" not found.`)
  }
}

/**
 * Validate table
 */
export function validateTable(model: RichTextDocumentModel, content: RTFTableElement): void {
  // Validate table formatting
  validateTableFormatting(model, content.formatting)

  // Validate columns
  content.columns.forEach((column, index) => {
    validateRTFSize(column.width, `columns[${index}].width`)
    if (column.weight !== undefined && (!Number.isFinite(column.weight) || column.weight <= 0)) {
      throw new Error(`Column weight must be a positive number, got ${column.weight} for column ${index}`)
    }
  })

  // Validate each row, and the nesting level of the tables nested in its cells (when set, one more than this table)
  content.rows.forEach((row) => validateTableRow(model, row))

  const level = content.formatting.nestedLevel ?? 0
  const checkNested = (elements: (RTFElement | RTFColumnBreakElement)[]) => {
    for (const element of elements) {
      if (element.type === "container") {
        checkNested(element.content)
      } else if (element.type === "table" && element.formatting.nestedLevel !== undefined && element.formatting.nestedLevel !== level + 1) {
        throw new Error(`Table nested in a table of nesting level ${level} must have nesting level ${level + 1}, got ${element.formatting.nestedLevel}`)
      }
    }
  }

  content.rows.forEach((row) => row.cells.forEach((cell) => checkNested(cell.content)))
}

/**
 * Validate table row
 */
export function validateTableRow(model: RichTextDocumentModel, row: RTFTableRow): void {
  // Validate row formatting
  validateTableRowFormatting(model, row.formatting)

  // Validate each cell
  row.cells.forEach((cell) => validateTableCell(model, cell))
}

/**
 * Validate table cell
 */
export function validateTableCell(model: RichTextDocumentModel, cell: RTFTableCell): void {
  // Validate cell formatting
  validateTableCellFormatting(model, cell.formatting || {})

  // Validate cell content
  validateElements(model, cell.content)
}
