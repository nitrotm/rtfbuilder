import { AbstractRichTextDocument, RichTextDocumentOptions } from "../document"
import { computeFieldResults } from "../fields"

import {
  generateCharset,
  generateColorTable,
  generateDefaultLanguages,
  generateDocumentInfo,
  generateDocumentVariables,
  generateFontTable,
  generateListTable,
  generatePageSetup,
  generateStyleTable,
  generateTypographySettings,
  generateUserProperties,
  generateViewSettings,
} from "./document"
import { resetShapeIds } from "./character"
import { computeHighlightColors } from "./colors"
import { computeListTexts } from "./list"
import { generateSection } from "./section"

/** RTF generation options */
export type RTFGenerationOptions = {
  generator: string // Generator name
  creationTime: Date // Document creation time
  version: number // Document version
  internalVersion: number // Internal version number
}

/** Generate RTF document from the given model */
export class RTFDocument extends AbstractRichTextDocument<string> {
  /**
   * Create a new RTF document
   */
  constructor(options: Partial<RichTextDocumentOptions> = {}) {
    super(options)
  }

  /**
   * Render the document to the desired output format
   */
  override render(options: Partial<RTFGenerationOptions> = {}): string {
    const parts: string[] = []

    // Start RTF document
    parts.push("{\\rtf1")

    // Character set
    parts.push(generateCharset(this.model.charset))

    // Default font
    parts.push(`\\deff0`)

    // Default languages (of the text, East Asian text and complex script text; unknown tags are left out)
    parts.push(generateDefaultLanguages(this.model), "\n")

    // Font table
    if (!this.model.fontRegistry.empty) {
      parts.push(generateFontTable(this.model))
    }

    // Color table (with the highlight colors of the document)
    computeHighlightColors(this.model)
    if (!this.model.colorRegistry.empty) {
      parts.push(generateColorTable(this.model))
    }

    // Style table
    if (!this.model.styleRegistry.empty) {
      parts.push(generateStyleTable(this.model))
    }

    // List/override table
    if (!this.model.listRegistry.empty) {
      parts.push(generateListTable(this.model))
    }

    // Document info, custom properties and variables
    parts.push(generateDocumentInfo(this.model, options))
    parts.push(generateUserProperties(this.model))
    parts.push(generateDocumentVariables(this.model))

    // Generator info
    if (options.generator !== undefined) {
      parts.push(`{\\*\\generator ${options.generator};}\n`)
    }

    // Page setup
    parts.push(generatePageSetup(this.model.pageSetup))

    // Typography settings
    parts.push(generateTypographySettings(this.model.typography))

    // View settings
    parts.push(generateViewSettings(this.model.viewSettings))

    // Document sections (with the numbers of their list items, for readers that do not understand lists)
    computeListTexts(this.model)
    computeFieldResults(this.model)
    resetShapeIds(this.model)
    for (const [index, section] of this.model.sections.entries()) {
      if (index > 0) {
        parts.push("\\sect")
      }
      parts.push(generateSection(this.model, section))
    }

    // Close RTF document
    parts.push("}")
    return parts.join("")
  }
}
