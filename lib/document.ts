/**
 * RichTextDocument - Complete RTF document state management.
 */

import {
  RTFCharacterFormatting,
  RTFCharset,
  RTFColor,
  RTFColumnBreakElement,
  RTFComment,
  RTFElement,
  RTFDocumentInfo,
  RTFDocumentLanguage,
  RTFFont,
  RTFFootnoteElement,
  RTFList,
  RTFPageSetup,
  RTFParagraphElement,
  RTFParagraphFormatting,
  RTFPropertyValue,
  RTFSection,
  RTFSectionFormatting,
  RTFStyle,
  RTFTypographySettings,
  RTFViewSettings,
} from "./types"
import { deepCopy, deepEqual, inch, pt, RTFRegistry } from "./utils"

/** Default tab width */
export const DEFAULT_TAB_WIDTH = inch(0.5)

/** Default color aliases */
export const DEFAULT_COLOR_ALIAS = "auto"
export const SHADING_COLOR_ALIAS = "shadingbg"

/** Default font alias for Times New Roman */
export const DEFAULT_FONT_ALIAS = "default"

/** Default paragraph style alias */
export const DEFAULT_PARAGRAPH_STYLE_ALIAS = "default"

/** Footnote mark color aliases */
export const FOOTNOTE_COLOR_ALIAS = "footnotefg"
export const FOOTNOTE_BACKGROUND_COLOR_ALIAS = "footnotebg"

/** Internal document model */
export type RichTextDocumentModel = {
  // Document metadata and settings
  creationDate: Date
  author: string
  charset: RTFCharset
  info: Partial<RTFDocumentInfo>
  pageSetup: Partial<RTFPageSetup>
  viewSettings: Partial<RTFViewSettings>
  typography: Partial<RTFTypographySettings>
  language: RTFDocumentLanguage // default languages of the document

  // Document variables and fields
  variables: Record<string, string>
  properties: Record<string, RTFPropertyValue> // custom document properties

  // Document registries for named resources
  colorRegistry: RTFRegistry<RTFColor>
  fontRegistry: RTFRegistry<RTFFont>
  styleRegistry: RTFRegistry<RTFStyle>
  listRegistry: RTFRegistry<RTFList>
  bookmarkRegistry: RTFRegistry<string>
  commentRegistry: RTFRegistry<RTFComment>

  // Document sections
  sections: RTFSection[]
}

/**
 * Section formatting with the properties of its section style and of the base styles of that style (closest first),
 * as renderers must write them with the section; the style alias itself is dropped
 */
export function resolveSectionFormatting(model: RichTextDocumentModel, formatting: Partial<RTFSectionFormatting>): Partial<RTFSectionFormatting> {
  let style = formatting.styleAlias !== undefined ? model.styleRegistry.get(formatting.styleAlias) : undefined
  let resolved: Partial<RTFSectionFormatting> = { ...(style?.item.sectionFormatting || {}), ...formatting, styleAlias: undefined }

  while (style?.item.baseStyleAlias !== undefined && style.item.baseStyleAlias !== style.name) {
    style = model.styleRegistry.get(style.item.baseStyleAlias)
    resolved = { ...(style.item.sectionFormatting || {}), ...resolved, styleAlias: undefined }
  }
  return resolved
}

/**
 * Paragraph formatting and character formatting of a paragraph with the properties of its paragraph style (the default style when
 * it has none) and of the base styles of that style (closest first), as renderers must write them with the paragraph; the style
 * alias itself is dropped
 */
export function resolveParagraphFormatting(
  model: RichTextDocumentModel,
  formatting: Partial<RTFParagraphFormatting>
): { formatting: Partial<RTFParagraphFormatting>; characterFormatting: Partial<RTFCharacterFormatting> } {
  let style = model.styleRegistry.get(formatting.styleAlias || DEFAULT_PARAGRAPH_STYLE_ALIAS)
  let resolved: Partial<RTFParagraphFormatting> = { ...(style.item.paragraphFormatting || {}), ...formatting, styleAlias: undefined }
  let characterFormatting: Partial<RTFCharacterFormatting> = { ...(style.item.characterFormatting || {}), styleAlias: undefined }

  while (style.item.baseStyleAlias !== undefined && style.item.baseStyleAlias !== style.name) {
    style = model.styleRegistry.get(style.item.baseStyleAlias)
    resolved = { ...(style.item.paragraphFormatting || {}), ...resolved, styleAlias: undefined }
    characterFormatting = { ...(style.item.characterFormatting || {}), ...characterFormatting, styleAlias: undefined }
  }
  return { formatting: resolved, characterFormatting }
}

/**
 * Visit the paragraphs of the section bodies in document order, with the index of their section: paragraphs in containers
 * (lists) and table cells (nested tables included) are visited where they appear; headers, footers, notes and comments are not
 */
export function walkBodyParagraphs(model: RichTextDocumentModel, visit: (paragraph: RTFParagraphElement, sectionIndex: number) => void): void {
  const walk = (elements: (RTFElement | RTFColumnBreakElement)[], sectionIndex: number) => {
    for (const element of elements) {
      switch (element.type) {
        case "paragraph":
          visit(element, sectionIndex)
          break
        case "container":
          walk(element.content, sectionIndex)
          break
        case "table":
          for (const row of element.rows) {
            for (const cell of row.cells) {
              walk(cell.content, sectionIndex)
            }
          }
          break
      }
    }
  }

  model.sections.forEach((section, sectionIndex) => walk(section.content, sectionIndex))
}

/** Content of a footnote or endnote as elements (its content may be a single paragraph) */
export function footnoteContent(item: RTFFootnoteElement): RTFElement[] {
  return Array.isArray(item.content) ? item.content : [item.content]
}

/** Interface for document validators */
export type RichTextDocumentValidator = {
  validateDocumentInfo(model: RichTextDocumentModel, value: Partial<RTFDocumentInfo>): void
  validatePageSetup(model: RichTextDocumentModel, value: Partial<RTFPageSetup>): void
  validateViewSettings(model: RichTextDocumentModel, value: Partial<RTFViewSettings>): void
  validateTypography(model: RichTextDocumentModel, value: Partial<RTFTypographySettings>): void
  validateDocumentLanguage?(model: RichTextDocumentModel, value: Partial<RTFDocumentLanguage>): void
  validateVariableEntry(model: RichTextDocumentModel, name: string, value: string): void
  validatePropertyEntry?(model: RichTextDocumentModel, name: string, value: RTFPropertyValue): void
  validateColorEntry(model: RichTextDocumentModel, alias: string, value: RTFColor): void
  validateFontEntry(model: RichTextDocumentModel, alias: string, value: RTFFont): void
  validateStyleEntry(model: RichTextDocumentModel, alias: string, value: RTFStyle, pendingStyleAliases: string[]): void
  validateListEntry(model: RichTextDocumentModel, alias: string, value: RTFList): void
  validateCommentEntry(model: RichTextDocumentModel, alias: string, value: RTFComment): void
  validateSection(model: RichTextDocumentModel, value: Partial<RTFSection>): void
}

/** RTF document constructor options */
export type RichTextDocumentOptions = {
  defaultFont: RTFFont // Default font (default: Times New Roman)
  defaultStyleName: string // Default paragraph style name (default: RTF)
  variables: Record<string, string> // Initial document variables
  properties: Record<string, RTFPropertyValue> // Initial custom document properties
  colors: Record<string, RTFColor> // Initial color registry entries
  fonts: Record<string, RTFFont> // Initial font registry entries
  styles: Record<string, RTFStyle> // Initial style registry entries
  validator: RichTextDocumentValidator // Optional validator
}

/** RTF document interface */
export interface RichTextDocument<T> {
  /**
   * Render the document to the desired output format
   */
  render(): T

  /**
   * Copy all content and settings from another document
   */
  copyFrom(other: RichTextDocument<unknown>): this

  /**
   * Set document charset
   */
  charset(charset: RTFCharset): this

  /**
   * Set document information properties
   */
  info(info: Partial<RTFDocumentInfo>): this

  /**
   * Set page setup properties
   */
  pageSetup(setup: Partial<RTFPageSetup>): this

  /**
   * Set view settings
   */
  viewSettings(settings: Partial<RTFViewSettings>): this

  /**
   * Set typography settings
   */
  typography(settings: Partial<RTFTypographySettings>): this

  /**
   * Set the default languages of the document
   */
  language(settings: Partial<RTFDocumentLanguage>): this

  /**
   * Add multiple document variables (fluent interface)
   */
  variables(items: Record<string, string>): this

  /**
   * Add custom document properties (fluent interface)
   */
  properties(items: Record<string, RTFPropertyValue>): this

  /**
   * Add colors to the color table (fluent interface)
   */
  colors(items: Record<string, RTFColor>): this

  /**
   * Add fonts to the font table (fluent interface)
   */
  fonts(items: Record<string, RTFFont>): this

  /**
   * Add styles to the stylesheet (fluent interface)
   */
  styles(items: Record<string, RTFStyle>): this

  /**
   * Register lists with alias
   */
  lists(items: Record<string, RTFList>): this

  /**
   * Register bookmarks
   */
  bookmarks(names: Record<string, string>): this

  /**
   * Register comments with alias
   */
  comments(items: Record<string, RTFComment>): this

  /**
   * Add a new section to the document
   */
  sections(...sections: RTFSection[]): this
}

/** RTF document with state management */
export abstract class AbstractRichTextDocument<T> implements RichTextDocument<T> {
  // Internal document model
  protected readonly model: RichTextDocumentModel = {
    creationDate: new Date(),
    author: "Unknown",
    charset: "ansi",
    info: {},
    pageSetup: {
      margin: {
        top: inch(1),
        right: inch(1.25),
        bottom: inch(1),
        left: inch(1.25),
      },
    },
    viewSettings: {
      viewKind: "pageLayout",
      viewScale: 100, // 100% zoom
    },
    typography: {
      autoHyphenation: false,
      tabWidth: DEFAULT_TAB_WIDTH,
    },
    language: { latin: "en-US" },
    variables: {},
    properties: {},
    colorRegistry: new RTFRegistry<RTFColor>({ eq: deepEqual, prefix: "c" }),
    fontRegistry: new RTFRegistry<RTFFont>({ eq: deepEqual, prefix: "f" }),
    styleRegistry: new RTFRegistry<RTFStyle>({ eq: deepEqual, prefix: "s" }),
    listRegistry: new RTFRegistry<RTFList>({ eq: () => false, prefix: "l", startAt: 1 }),
    bookmarkRegistry: new RTFRegistry<string>({ eq: (a, b) => a === b, prefix: "bk" }),
    commentRegistry: new RTFRegistry<RTFComment>({ eq: () => false, prefix: "cm", startAt: 1 }),
    sections: [],
  }

  // Optional validator
  private readonly validator?: RichTextDocumentValidator

  /** Create a new document with optional initial settings */
  protected constructor(options: Partial<RichTextDocumentOptions> = {}) {
    // Add default color/font
    const {
      defaultFont = {
        name: "Times New Roman",
        family: "roman",
        charset: 0,
        pitch: "variable",
      },
      defaultStyleName = "RTF",
    } = options

    this.model.colorRegistry.register({ red: 0, green: 0, blue: 0 }, DEFAULT_COLOR_ALIAS)
    this.model.colorRegistry.register({ red: 128, green: 128, blue: 128 }, SHADING_COLOR_ALIAS)
    this.model.colorRegistry.register({ red: 80, green: 80, blue: 80 }, FOOTNOTE_COLOR_ALIAS)
    this.model.colorRegistry.register({ red: 240, green: 240, blue: 240 }, FOOTNOTE_BACKGROUND_COLOR_ALIAS)
    this.model.fontRegistry.register(defaultFont, DEFAULT_FONT_ALIAS)
    this.model.styleRegistry.register(
      {
        type: "paragraph",
        name: defaultStyleName,
        characterFormatting: {
          fontAlias: DEFAULT_FONT_ALIAS,
          fontSize: pt(12),
        },
      },
      DEFAULT_PARAGRAPH_STYLE_ALIAS
    )

    // Set validator if provided (before the initial content, so it gets validated too)
    this.validator = options.validator

    // Add initial content
    this.variables(options.variables || {})
    this.properties(options.properties || {})
    this.colors(options.colors || {})
    this.fonts(options.fonts || {})
    this.styles(options.styles || {})
  }

  abstract render(): T

  copyFrom(other: AbstractRichTextDocument<unknown>): this {
    // Deep copy all properties directly
    this.model.creationDate = new Date(other.model.creationDate)
    this.model.author = other.model.author
    this.model.info = deepCopy(other.model.info)
    this.model.charset = other.model.charset
    this.model.pageSetup = deepCopy(other.model.pageSetup)
    this.model.viewSettings = deepCopy(other.model.viewSettings)
    this.model.typography = deepCopy(other.model.typography)
    this.model.language = deepCopy(other.model.language)

    // Deep copy variables and fields
    this.model.variables = deepCopy(other.model.variables)
    this.model.properties = deepCopy(other.model.properties)

    // Deep copy registries
    this.model.colorRegistry.copyFrom(other.model.colorRegistry)
    this.model.fontRegistry.copyFrom(other.model.fontRegistry)
    this.model.styleRegistry.copyFrom(other.model.styleRegistry)
    this.model.listRegistry.copyFrom(other.model.listRegistry)
    this.model.bookmarkRegistry.copyFrom(other.model.bookmarkRegistry)
    this.model.commentRegistry.copyFrom(other.model.commentRegistry)

    // Deep copy content using deepCopy
    this.model.sections = deepCopy(other.model.sections)
    return this
  }

  creationDate(date: Date): this {
    this.model.creationDate = new Date(date)
    return this
  }

  author(name: string): this {
    this.model.author = name
    return this
  }

  charset(charset: RTFCharset): this {
    this.model.charset = charset
    return this
  }

  info(info: Partial<RTFDocumentInfo>): this {
    const updated = { ...this.model.info, ...info }

    this.validator?.validateDocumentInfo(this.model, updated)
    this.model.info = updated
    return this
  }

  pageSetup(setup: Partial<RTFPageSetup>): this {
    const updated = { ...this.model.pageSetup, ...setup }

    this.validator?.validatePageSetup(this.model, updated)
    this.model.pageSetup = updated
    return this
  }

  viewSettings(settings: Partial<RTFViewSettings>): this {
    const updated = { ...this.model.viewSettings, ...settings }

    this.validator?.validateViewSettings(this.model, updated)
    this.model.viewSettings = updated
    return this
  }

  typography(settings: Partial<RTFTypographySettings>): this {
    const updated = { ...this.model.typography, ...settings }

    this.validator?.validateTypography(this.model, updated)
    this.model.typography = updated
    return this
  }

  variables(items: Record<string, string>): this {
    for (const [name, value] of Object.entries(items)) {
      this.validator?.validateVariableEntry(this.model, name, value)
      this.model.variables[name] = value
    }
    return this
  }

  language(settings: Partial<RTFDocumentLanguage>): this {
    this.validator?.validateDocumentLanguage?.(this.model, settings)
    this.model.language = { ...this.model.language, ...settings }

    // the default paragraph style has the languages too: some readers ignore the document defaults (LibreOffice and \deflang)
    if (Object.keys(settings).length > 0) {
      const style = this.model.styleRegistry.get(DEFAULT_PARAGRAPH_STYLE_ALIAS).item
      const { latin, eastAsia, complex } = this.model.language

      style.characterFormatting = {
        ...style.characterFormatting,
        language: latin,
        ...(eastAsia !== undefined ? { eastAsianLanguage: eastAsia } : {}),
        ...(complex !== undefined ? { complexLanguage: complex } : {}),
      }
    }
    return this
  }

  properties(items: Record<string, RTFPropertyValue>): this {
    for (const [name, value] of Object.entries(items)) {
      this.validator?.validatePropertyEntry?.(this.model, name, value)
      this.model.properties[name] = value
    }
    return this
  }

  colors(items: Record<string, RTFColor>): this {
    for (const [alias, value] of Object.entries(items)) {
      this.validator?.validateColorEntry(this.model, alias, value)
      this.model.colorRegistry.register(value, alias)
    }
    return this
  }

  fonts(items: Record<string, RTFFont>): this {
    for (const [alias, value] of Object.entries(items)) {
      this.validator?.validateFontEntry(this.model, alias, value)
      this.model.fontRegistry.register(value, alias)
    }
    return this
  }

  styles(items: Record<string, RTFStyle>): this {
    for (const [alias, value] of Object.entries(items)) {
      this.validator?.validateStyleEntry(this.model, alias, value, Object.keys(items))
      this.model.styleRegistry.register(value, alias)
    }
    return this
  }

  lists(items: Record<string, RTFList>): this {
    for (const [alias, value] of Object.entries(items)) {
      this.validator?.validateListEntry(this.model, alias, value)
      this.model.listRegistry.register(value, alias)
    }
    return this
  }

  bookmarks(items: Record<string, string>): this {
    for (const [alias, value] of Object.entries(items)) {
      this.model.bookmarkRegistry.register(value, alias)
    }
    return this
  }

  comments(items: Record<string, RTFComment>): this {
    for (const [alias, value] of Object.entries(items)) {
      this.validator?.validateCommentEntry(this.model, alias, value)
      this.model.commentRegistry.register(value, alias)
    }
    return this
  }

  sections(...sections: RTFSection[]): this {
    for (const section of sections) {
      this.validator?.validateSection(this.model, section)
      this.model.sections.push(section)
    }
    return this
  }
}
