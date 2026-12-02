import { RichTextDocumentModel } from "../document"
import { RTFFrame, RTFParagraphElement, RTFParagraphFormatting } from "../types"
import { toTwip } from "../utils"

import { validateRTFBorders, validateRTFSize } from "./base"
import { validateCharacter } from "./character"

/**
 * Validate paragraph formatting properties
 */
export function validateParagraphFormatting(model: RichTextDocumentModel, formatting: Partial<RTFParagraphFormatting> = {}): void {
  // Validate style alias
  if (formatting.styleAlias !== undefined && !model.styleRegistry.has(formatting.styleAlias)) {
    throw new Error(`Style "${formatting.styleAlias}" not found.`)
  }
  validateRTFSize(formatting.lineSpacing, "lineSpacing", true)
  if (formatting.lineSpacingRule !== undefined && !["atLeast", "exact", "auto"].includes(formatting.lineSpacingRule)) {
    throw new Error(`Line spacing rule must be "atLeast", "exact" or "auto", got ${formatting.lineSpacingRule}`)
  }
  if (formatting.lineSpacingRule === "auto" && formatting.lineSpacing !== undefined && typeof formatting.lineSpacing !== "number") {
    throw new Error(
      `With the "auto" rule, lineSpacing is in 240ths of a line, not a length (use lineSpacingMultiple), got ${formatting.lineSpacing.value} ${formatting.lineSpacing.unit}`
    )
  }
  validateRTFSize(formatting.firstLineIndent, "firstLineIndent", true, true)
  validateRTFSize(formatting.leftIndent, "leftIndent", true, true)
  validateRTFSize(formatting.rightIndent, "rightIndent", true, true)
  validateRTFSize(formatting.spaceBefore, "spaceBefore", true)
  validateRTFSize(formatting.spaceAfter, "spaceAfter", true)

  // Custom tab stops
  if (formatting.tabs !== undefined) {
    const positions = new Set<number>()

    formatting.tabs.forEach((tab, index) => {
      if (tab.position === undefined) {
        throw new Error(`tabs[${index}].position is required`)
      }
      validateRTFSize(tab.position, `tabs[${index}].position`)
      if (tab.align !== undefined && !["left", "center", "right", "decimal"].includes(tab.align)) {
        throw new Error(`Tab stop alignment must be "left", "center", "right" or "decimal", got ${tab.align}`)
      }
      if (tab.leader !== undefined && !["none", "dot", "middleDot", "hyphen", "underscore", "heavy"].includes(tab.leader)) {
        throw new Error(`Tab stop leader must be "none", "dot", "middleDot", "hyphen", "underscore" or "heavy", got ${tab.leader}`)
      }
      if (positions.has(toTwip(tab.position))) {
        throw new Error(`Tab stops must have distinct positions, got ${toTwip(tab.position)} twips twice`)
      }
      positions.add(toTwip(tab.position))
    })
  }

  // Style & effects
  validateRTFBorders(model, formatting.borders, "borders")

  // Validate color aliases
  if (formatting.backgroundColorAlias !== undefined && !model.colorRegistry.has(formatting.backgroundColorAlias)) {
    throw new Error(`Background color "${formatting.backgroundColorAlias}" not found.`)
  }

  // List formatting
  if (formatting.listAlias !== undefined && !model.listRegistry.has(formatting.listAlias)) {
    throw new Error(`List "${formatting.listAlias}" not found.`)
  }
  if (formatting.listLevel !== undefined) {
    if (!Number.isInteger(formatting.listLevel) || formatting.listLevel < 0 || formatting.listLevel > 8) {
      throw new Error(`List level must be an integer between 0-8, got ${formatting.listLevel}`)
    }
  }

  // Positioned frame
  if (formatting.frame !== undefined) {
    validateFrame(formatting.frame)
  }

  // Outline level
  if (formatting.outlineLevel !== undefined) {
    if (!Number.isInteger(formatting.outlineLevel) || formatting.outlineLevel < 0 || formatting.outlineLevel > 8) {
      throw new Error(`Outline level must be an integer between 0-8, got ${formatting.outlineLevel}`)
    }
  }
}

/** Validate a positioned frame: sizes, positions (signed lengths or alignments), anchors, wrapping and distances */
function validateFrame(frame: RTFFrame): void {
  const oneOf = (value: unknown, values: string[], name: string) => {
    if (value !== undefined && !values.includes(value as string)) {
      throw new Error(`Frame ${name} must be ${values.map((v) => `"${v}"`).join(", ")}, got ${value}`)
    }
  }

  validateRTFSize(frame.width, "frame.width")
  validateRTFSize(frame.height, "frame.height")
  oneOf(frame.heightRule, ["atLeast", "exact"], "heightRule")
  if (typeof frame.x === "string") oneOf(frame.x, ["left", "center", "right", "inside", "outside"], "x")
  else validateRTFSize(frame.x, "frame.x", true, true)
  if (typeof frame.y === "string") oneOf(frame.y, ["top", "center", "bottom", "inline"], "y")
  else validateRTFSize(frame.y, "frame.y", true, true)
  oneOf(frame.horizontalAnchor, ["margin", "page", "column"], "horizontalAnchor")
  oneOf(frame.verticalAnchor, ["margin", "page", "paragraph"], "verticalAnchor")
  oneOf(frame.wrap, ["around", "none", "notBeside", "through", "tight", "auto"], "wrap")
  if (frame.y === "inline" && (frame.verticalAnchor ?? "paragraph") !== "paragraph") {
    throw new Error(`Frame y "inline" needs the paragraph vertical anchor, got ${frame.verticalAnchor}`)
  }
  if (typeof frame.distance === "object" && !("unit" in frame.distance)) {
    validateRTFSize(frame.distance.horizontal, "frame.distance.horizontal", true)
    validateRTFSize(frame.distance.vertical, "frame.distance.vertical", true)
  } else {
    validateRTFSize(frame.distance, "frame.distance", true)
  }
}

/**
 * Validate paragraph
 */
export function validateParagraph(model: RichTextDocumentModel, element: RTFParagraphElement): void {
  // Validate paragraph formatting
  validateParagraphFormatting(model, element.formatting)

  // Validate content elements
  element.content.forEach((item) => validateCharacter(model, item))
}
