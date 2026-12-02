import { footnoteContent, RichTextDocumentModel } from "../document"
import {
  RTFCharacterContentElement,
  RTFCharacterElement,
  RTFCharacterFlag,
  RTFCharacterFormatting,
  RTFColumnBreakElement,
  RTFElement,
  RTFFieldElement,
  RTFFootnoteElement,
  RTFHyperlink,
  RTFPictureData,
  RTFPictureElement,
  RTFPictureFormatting,
} from "../types"
import { HIGHLIGHT_COLORS } from "../utils"

import { validateElements, validateRTFRect, validateRTFSize } from "./base"

/**
 * Validate text formatting properties
 */
export function validateCharacterFormatting(model: RichTextDocumentModel, formatting: Partial<RTFCharacterFormatting> = {}): void {
  // Validate style alias
  if (formatting.styleAlias !== undefined && !model.styleRegistry.has(formatting.styleAlias)) {
    throw new Error(`Style "${formatting.styleAlias}" not found.`)
  }

  // Validate languages (Windows LCIDs or BCP-47 tags)
  validateLanguage(formatting.language, "Language")
  validateLanguage(formatting.eastAsianLanguage, "East Asian language")
  validateLanguage(formatting.complexLanguage, "Complex script language")

  // Validate font styles
  for (const [name, alias] of [
    ["Font", formatting.fontAlias],
    ["East Asian font", formatting.eastAsianFontAlias],
    ["Complex script font", formatting.complexFontAlias],
  ]) {
    if (alias !== undefined && !model.fontRegistry.has(alias)) {
      throw new Error(`${name} "${alias}" not found.`)
    }
  }
  validateRTFSize(formatting.fontSize, "fontSize")
  validateRTFSize(formatting.kerning, "kerning", true)
  validateRTFSize(formatting.characterSpacing, "characterSpacing", true, true)
  if (formatting.horizontalScaling !== undefined) {
    if (formatting.horizontalScaling < 0.2 || formatting.horizontalScaling > 2.0) {
      throw new Error(`Horizontal scaling must be a ratio between 0.2 and 2.0 (20-200%), got ${formatting.horizontalScaling}`)
    }
  }

  // Validate color aliases
  if (formatting.colorAlias !== undefined && !model.colorRegistry.has(formatting.colorAlias)) {
    throw new Error(`Color "${formatting.colorAlias}" not found.`)
  }
  if (formatting.highlightColorAlias !== undefined && !model.colorRegistry.has(formatting.highlightColorAlias)) {
    throw new Error(`Highlight color "${formatting.highlightColorAlias}" not found.`)
  }
  if (formatting.highlight !== undefined && !(formatting.highlight in HIGHLIGHT_COLORS)) {
    throw new Error(`Highlight must be one of ${Object.keys(HIGHLIGHT_COLORS).join(", ")}, got ${formatting.highlight}`)
  }
  validateRTFSize(formatting.position, "position", true, true)

  // Validate flags (emboss and imprint are opposite effects)
  const flags = formatting.flags || []

  for (const flag of flags) {
    if (!CHARACTER_FLAGS.includes(flag)) {
      throw new Error(`Unknown character flag "${flag}"`)
    }
  }
  if (flags.includes("emboss") && flags.includes("imprint")) {
    throw new Error("Character flags emboss and imprint cannot be combined")
  }
}

const CHARACTER_FLAGS: RTFCharacterFlag[] = ["superscript", "subscript", "smallCaps", "allCaps", "hidden", "noProof", "outline", "shadow", "emboss", "imprint"]

/** Validate a language: a Windows LCID (0-65535) or a BCP-47 tag ("fr", "fr-CH", "zh-Hant-TW") */
export function validateLanguage(language: number | string | undefined, name: string): void {
  if (language === undefined) {
    return
  }
  if (typeof language === "string") {
    if (!/^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(language)) {
      throw new Error(`${name} must be a BCP-47 tag like "fr-CH", got "${language}"`)
    }
    return
  }
  if (!Number.isInteger(language) || language < 0 || language > 65535) {
    throw new Error(`${name} ID must be a valid Windows LCID (0-65535), got ${language}`)
  }
}

/**
 * Validate picture formatting properties
 */
export function validatePictureFormatting(_model: RichTextDocumentModel, formatting: Partial<RTFPictureFormatting> = {}): void {
  // Validate display dimensions
  validateRTFSize(formatting.displayWidth, "displayWidth")
  validateRTFSize(formatting.displayHeight, "displayHeight")

  // Validate crop values (must be non-negative)
  if (formatting.cropTop !== undefined && formatting.cropTop < 0) {
    throw new Error(`Picture cropTop must be non-negative, got ${formatting.cropTop}`)
  }
  if (formatting.cropRight !== undefined && formatting.cropRight < 0) {
    throw new Error(`Picture cropRight must be non-negative, got ${formatting.cropRight}`)
  }
  if (formatting.cropBottom !== undefined && formatting.cropBottom < 0) {
    throw new Error(`Picture cropBottom must be non-negative, got ${formatting.cropBottom}`)
  }
  if (formatting.cropLeft !== undefined && formatting.cropLeft < 0) {
    throw new Error(`Picture cropLeft must be non-negative, got ${formatting.cropLeft}`)
  }

  // Floating picture
  const float = formatting.float

  if (float !== undefined) {
    const oneOf = (value: string | undefined, values: string[], name: string) => {
      if (value !== undefined && !values.includes(value)) {
        throw new Error(`Picture float ${name} must be ${values.map((v) => `"${v}"`).join(", ")}, got ${value}`)
      }
    }

    oneOf(float.align, ["left", "center", "right"], "align")
    oneOf(float.horizontalRelativeTo, ["margin", "page", "column"], "horizontalRelativeTo")
    oneOf(float.verticalRelativeTo, ["paragraph", "margin", "page"], "verticalRelativeTo")
    oneOf(float.wrap, ["square", "topAndBottom", "none", "behind"], "wrap")
    validateRTFSize(float.x, "float.x", true, true)
    validateRTFSize(float.y, "float.y", true, true)
    if (float.distance !== undefined && typeof float.distance === "object" && !("unit" in float.distance)) {
      validateRTFRect(float.distance, "float.distance")
    } else {
      validateRTFSize(float.distance, "float.distance", true)
    }
  }
}

/** Reject floating pictures in content that cannot have them (notes and comments) */
export function rejectFloatingPictures(elements: (RTFElement | RTFColumnBreakElement)[], where: string): void {
  for (const element of elements) {
    if (element.type === "paragraph") {
      if (element.content.some((chunk) => chunk.content.some((item) => item.type === "picture" && item.formatting.float !== undefined))) {
        throw new Error(`Floating pictures are not allowed in ${where}`)
      }
    } else if (element.type === "container") {
      rejectFloatingPictures(element.content, where)
    } else if (element.type === "table") {
      element.rows.forEach((row) => row.cells.forEach((cell) => rejectFloatingPictures(cell.content, where)))
    }
  }
}

/**
 * Validate hyperlink properties
 */
export function validateHyperlink(model: RichTextDocumentModel, link: RTFHyperlink): void {
  switch (link.type) {
    case "bookmark":
      // not an error: renderers write the text of a link to an unknown bookmark without the link
      if (!model.bookmarkRegistry.has(link.bookmarkAlias)) {
        console.debug(`Bookmark "${link.bookmarkAlias}" not found: the link is written as plain text.`)
      }
      break

    case "external":
      if (!link.url || link.url.length === 0) {
        throw new Error("Hyperlink URL cannot be empty")
      }
      if (link.url.length > 2048) {
        throw new Error(`Hyperlink URL cannot exceed 2048 characters, got ${link.url.length}`)
      }
      break

    default:
      throw new Error(`Unknown hyperlink type: ${(link as any).type}`)
  }
}

/**
 * Validate text
 */
export function validateCharacter(model: RichTextDocumentModel, element: RTFCharacterElement): void {
  validateCharacterFormatting(model, element.formatting)
  if (element.bookmarkAlias !== undefined && !model.bookmarkRegistry.has(element.bookmarkAlias)) {
    throw new Error(`Bookmark "${element.bookmarkAlias}" not found.`)
  }
  if (element.link?.type !== undefined) {
    validateHyperlink(model, element.link)
  }
  if (element.comment !== undefined && !model.commentRegistry.has(element.comment.alias)) {
    throw new Error(`Comment "${element.comment.alias}" not found.`)
  }
  for (const item of element.content) {
    validateTextContentElement(model, item)
  }
}

/**
 * Validate text content element (items that can appear inside character elements)
 */
function validateTextContentElement(model: RichTextDocumentModel, item: RTFCharacterContentElement): void {
  switch (item.type) {
    case "text":
      break

    case "footnote":
      validateFootnote(model, item)
      break

    case "picture":
      validatePicture(model, item)
      break

    case "pageBreak":
    case "lineBreak":
    case "tab":
    case "nonBreakingSpace":
    case "nonBreakingHyphen":
    case "optionalHyphen":
    case "pageNumber":
    case "totalPages":
    case "sectionPages":
    case "date":
    case "time":
      // These are simple elements with no additional properties to validate
      break

    case "field":
      validateField(model, item)
      break

    default:
      throw new Error(`Unknown text content type: ${(item as any).type}`)
  }
}

/**
 * Validate general field element: references to unknown bookmarks, variables or properties are reported (a reference to an
 * unknown bookmark is written as its result only)
 */
function validateField(model: RichTextDocumentModel, item: RTFFieldElement): void {
  const field = item.field

  switch (field.kind) {
    case "sequence":
      if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(field.name ?? "")) {
        throw new Error(`Sequence name must start with a letter and contain letters, digits and underscores, got "${field.name}"`)
      }
      break
    case "ref":
    case "pageRef":
      if (!model.bookmarkRegistry.has(field.bookmarkAlias)) {
        console.debug(`Warning: ${field.kind} field to unknown bookmark "${field.bookmarkAlias}", written as its result only`)
      }
      break
    case "docVariable":
      if (!(field.name in model.variables)) {
        console.debug(`Warning: DOCVARIABLE field to unknown variable "${field.name}"`)
      }
      break
    case "docProperty":
      if ((field.name ?? "").trim().length === 0) {
        throw new Error("Document property name cannot be empty")
      }
      break
    case "custom":
      if ((field.instruction ?? "").trim().length === 0) {
        throw new Error("Field instruction cannot be empty")
      }
      break
    default:
      throw new Error(`Unknown field kind: ${(field as { kind: string }).kind}`)
  }
  if (item.result !== undefined && typeof item.result !== "string") {
    throw new Error(`Field result must be a string, got ${typeof item.result}`)
  }
}

/**
 * Validate footnote element
 */
function validateFootnote(model: RichTextDocumentModel, item: RTFFootnoteElement): void {
  // Validate custom mark if provided
  if (item.customMark !== undefined && item.customMark.length === 0) {
    throw new Error("Footnote custom mark cannot be empty if provided")
  }

  // Validate footnote content (elements starting with the paragraph of the note mark)
  const content = item.content ? footnoteContent(item) : []

  if (content.length === 0) {
    throw new Error("Footnote must have content")
  }
  if (content[0].type !== "paragraph") {
    throw new Error(`Footnote content must start with a paragraph, got ${content[0].type}`)
  }
  validateElements(model, content)
  rejectFloatingPictures(content, "footnotes and endnotes")
}

/**
 * Validate picture element
 */
function validatePicture(model: RichTextDocumentModel, element: RTFPictureElement): void {
  // Validate data
  if (!element.picture.data || element.picture.data.length === 0 || element.picture.width <= 0 || element.picture.height <= 0) {
    throw new Error("Picture cannot be empty and must have positive width and height")
  }

  validatePictureData(element.picture)

  // Validate formatting
  validatePictureFormatting(model, element.formatting)
}

/** Validate the format of picture data, and the png or jpeg fallback that gif and svg pictures need */
function validatePictureData(picture: RTFPictureData): void {
  if (!["png", "jpeg", "emf", "wmf", "gif", "svg"].includes(picture.format)) {
    throw new Error(`Picture format must be png, jpeg, emf, wmf, gif or svg, got ${picture.format}`)
  }
  if (picture.format === "gif" || picture.format === "svg") {
    const fallback = picture.fallback

    if (fallback === undefined || (fallback.format !== "png" && fallback.format !== "jpeg")) {
      throw new Error(`A ${picture.format} picture needs a png or jpeg fallback (rtf has no ${picture.format} pictures)`)
    }
    if (!fallback.data || fallback.data.length === 0 || fallback.width <= 0 || fallback.height <= 0) {
      throw new Error("Picture fallback cannot be empty and must have positive width and height")
    }
  }
}
