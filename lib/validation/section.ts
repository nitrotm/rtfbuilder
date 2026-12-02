import { RichTextDocumentModel } from "../document"
import { RTFSection, RTFSectionFormatting } from "../types"

import { validateElements, validateRTFBorders, validateRTFRect, validateRTFSize } from "./base"

/**
 * Validate section formatting properties
 */
export function validateSectionFormatting(model: RichTextDocumentModel, formatting: Partial<RTFSectionFormatting> = {}): void {
  // Validate style alias
  if (formatting.styleAlias !== undefined && !model.styleRegistry.has(formatting.styleAlias)) {
    throw new Error(`Section style "${formatting.styleAlias}" not found.`)
  }

  // Validate page dimensions
  validateRTFSize(formatting.pageWidth, "pageWidth")
  validateRTFSize(formatting.pageHeight, "pageHeight")
  validateRTFRect(formatting.margin, "margin")
  validateRTFSize(formatting.gutter, "gutter", true)

  // Validate header/footer distances
  validateRTFSize(formatting.headerDistance, "headerDistance", true)
  validateRTFSize(formatting.footerDistance, "footerDistance", true)

  // Validate column layout
  if (formatting.columnCount !== undefined) {
    if (!Number.isInteger(formatting.columnCount) || formatting.columnCount < 1 || formatting.columnCount > 45) {
      throw new Error(`Column count must be between 1-45, got ${formatting.columnCount}`)
    }
  }
  validateRTFSize(formatting.columnSpacing, "columnSpacing", true)
  if (formatting.columnWidths !== undefined) {
    if (formatting.columnCount !== undefined && formatting.columnWidths.length !== formatting.columnCount) {
      throw new Error(`Column widths must be given for each of the ${formatting.columnCount} columns, got ${formatting.columnWidths.length}`)
    }
    formatting.columnWidths.forEach((column, index) => {
      if (column.width === undefined) {
        throw new Error(`columnWidths[${index}].width is required`)
      }
      validateRTFSize(column.width, `columnWidths[${index}].width`)
      validateRTFSize(column.spacing, `columnWidths[${index}].spacing`, true)
    })
  }

  // Validate line numbering and page borders
  if (formatting.lineNumbering !== undefined) {
    const numbering = formatting.lineNumbering

    if (!Number.isInteger(numbering.countBy) || numbering.countBy < 1) {
      throw new Error(`Line numbering countBy must be a positive integer, got ${numbering.countBy}`)
    }
    if (numbering.start !== undefined && (!Number.isInteger(numbering.start) || numbering.start < 1)) {
      throw new Error(`Line numbering start must be a positive integer, got ${numbering.start}`)
    }
    validateRTFSize(numbering.distance, "lineNumbering.distance", true)
    if (numbering.restart !== undefined && !["page", "section", "continuous"].includes(numbering.restart)) {
      throw new Error(`Line numbering restart must be "page", "section" or "continuous", got ${numbering.restart}`)
    }
  }
  validateRTFBorders(model, formatting.pageBorders, "pageBorders")
  if (formatting.pageBorderOffsetFrom !== undefined && !["text", "page"].includes(formatting.pageBorderOffsetFrom)) {
    throw new Error(`Page border offset must be measured from "text" or "page", got ${formatting.pageBorderOffsetFrom}`)
  }

  // Validate page numbering
  if (formatting.pageNumberStart !== undefined) {
    if (!Number.isInteger(formatting.pageNumberStart) || formatting.pageNumberStart < 1) {
      throw new Error(`Page number start must be a positive integer, got ${formatting.pageNumberStart}`)
    }
  }
}

/**
 * Validate individual RTFSection
 */
export function validateSection(model: RichTextDocumentModel, section: Partial<RTFSection> = {}): void {
  // Validate section formatting
  if (section.formatting) {
    validateSectionFormatting(model, section.formatting)
  }

  // Validate section content areas
  validateElements(model, section.header)
  validateElements(model, section.evenHeader)
  validateElements(model, section.firstHeader)
  validateElements(model, section.footer)
  validateElements(model, section.evenFooter)
  validateElements(model, section.firstFooter)
  validateElements(model, section.content)
}
