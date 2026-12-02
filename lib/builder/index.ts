import { RichTextDocument } from "../document"
import {
  RTFCharset,
  RTFColor,
  RTFComment,
  RTFDocumentInfo,
  RTFDocumentLanguage,
  RTFFont,
  RTFList,
  RTFPageSetup,
  RTFPropertyValue,
  RTFStyle,
  RTFTypographySettings,
  RTFViewSettings,
} from "../types"
import { mm, toTwip } from "../utils"

import { SectionBuilder } from "./section"
import { BuiltinStyleOptions, builtinStyle } from "./styles"

export type { HeadingLevel } from "./styles"

/** Generated alias that does not overwrite an alias already in the record */
function newAlias(record: Record<string, unknown>, prefix: string): string {
  let n = Object.keys(record).length + 1

  while (`${prefix}${n}` in record) {
    n++
  }
  return `${prefix}${n}`
}

export class RichTextDocumentBuilder {
  // Document metadata and settings
  private _charset: RTFCharset = "ansi"
  private _info: Partial<RTFDocumentInfo> = {}
  private _pageSetup: Partial<RTFPageSetup> = {
    // Set page size: A4
    paperWidth: mm(210),
    paperHeight: mm(297),
    // Set margins
    margin: {
      top: mm(20),
      right: mm(20),
      bottom: mm(20),
      left: mm(20),
    },
  }
  private _viewSettings: Partial<RTFViewSettings> = {}
  private _typography: Partial<RTFTypographySettings> = {}
  private _language: Partial<RTFDocumentLanguage> = {}

  // Document variables and fields
  private _variables: Record<string, string> = {}
  private _properties: Record<string, RTFPropertyValue> = {}

  // Document registries for named resources
  private _colors: Record<string, RTFColor> = {}
  private _fonts: Record<string, RTFFont> = {}
  private _styles: Record<string, RTFStyle> = {}
  private _lists: Record<string, RTFList> = {}
  private _bookmarks: Record<string, string> = {}
  private _comments: Record<string, RTFComment> = {}

  // Sections
  private _sections: SectionBuilder[] = []

  get empty(): boolean {
    return this._sections.length === 0 || this._sections.every((s) => s.empty)
  }

  get facingPages(): boolean {
    return this._pageSetup.facingPages === true
  }
  get landscape(): boolean {
    return this._pageSetup.landscape === true
  }

  get computedPageWidth(): number {
    return toTwip(this._pageSetup.paperWidth, 0)
  }
  get computedMarginLeft(): number {
    return toTwip(this._pageSetup.margin?.left, 0)
  }
  get computedMarginRight(): number {
    return toTwip(this._pageSetup.margin?.right, 0)
  }
  get computedContentWidth(): number {
    return this.computedPageWidth - this.computedMarginLeft - this.computedMarginRight
  }

  get computedPageHeight(): number {
    return toTwip(this._pageSetup.paperHeight, 0)
  }
  get computedMarginTop(): number {
    return toTwip(this._pageSetup.margin?.top, 0)
  }
  get computedMarginBottom(): number {
    return toTwip(this._pageSetup.margin?.bottom, 0)
  }
  get computedContentHeight(): number {
    return this.computedPageHeight - this.computedMarginTop - this.computedMarginBottom
  }

  info(info: Partial<RTFDocumentInfo>): this {
    this._info = { ...this._info, ...info }
    return this
  }
  charset(charset: RTFCharset): this {
    this._charset = charset
    return this
  }
  pageSetup(setup: Partial<RTFPageSetup>): this {
    if (!this.empty) {
      throw new Error("Page setup must be defined before adding content")
    }
    this._pageSetup = { ...this._pageSetup, ...setup }
    return this
  }
  viewSettings(settings: Partial<RTFViewSettings>): this {
    this._viewSettings = { ...this._viewSettings, ...settings }
    return this
  }
  typography(settings: Partial<RTFTypographySettings>): this {
    if (!this.empty) {
      throw new Error("Typography settings must be defined before adding content")
    }
    this._typography = { ...this._typography, ...settings }
    return this
  }

  /** Default language of the document (a BCP-47 tag, e.g. "fr-CH"), and of its East Asian and complex script text */
  language(tag: string, options: { eastAsia?: string; complex?: string } = {}): this {
    this._language = { latin: tag, ...options }
    return this
  }

  newVariable(value: string): string {
    const name = newAlias(this._variables, "v")

    this._variables[name] = value
    return name
  }
  withVariable(name: string, value: string): this {
    this._variables[name] = value
    return this
  }

  /** Custom document property (shown by readers in the document properties, and by DOCPROPERTY fields) */
  withProperty(name: string, value: RTFPropertyValue): this {
    this._properties[name] = value
    return this
  }

  newColor(value: RTFColor): string {
    const alias = newAlias(this._colors, "c")

    this._colors[alias] = value
    return alias
  }
  withColor(alias: string, value: RTFColor): this {
    this._colors[alias] = value
    return this
  }

  newFont(value: RTFFont): string {
    const alias = newAlias(this._fonts, "f")

    this._fonts[alias] = value
    return alias
  }
  withFont(alias: string, value: RTFFont): this {
    this._fonts[alias] = { ...(this._fonts[alias] || {}), ...value }
    return this
  }

  /**
   * Alias of a built-in style (see builtinStyle: "Title", "heading 1"...), registered on first use unless a style already has
   * that alias (a style defined by the user wins)
   */
  ensureStyle(alias: string, options: Partial<BuiltinStyleOptions> = {}): string {
    if (!(alias in this._styles)) {
      const style = builtinStyle(alias, options)

      if (style === undefined) {
        throw new Error(`Style '${alias}' is not a built-in style`)
      }
      this._styles[alias] = style
    }
    return alias
  }

  newStyle(value: RTFStyle): string {
    const alias = newAlias(this._styles, "s")

    this._styles[alias] = value
    return alias
  }
  withStyle(alias: string, value: RTFStyle): this {
    this._styles[alias] = { ...(this._styles[alias] || {}), ...value }
    return this
  }

  newSection(): SectionBuilder {
    const builder = new SectionBuilder(this)

    this._sections.push(builder)
    return builder
  }
  withSection(f: (section: SectionBuilder) => void): this {
    f(this.newSection())
    return this
  }

  newList(): string {
    const listAlias = newAlias(this._lists, "li")

    this._lists[listAlias] = {
      levels: [],
    }
    return listAlias
  }
  updateList(alias: string, list: Partial<RTFList>): this {
    if (!this._lists[alias]) {
      throw new Error(`List for override alias '${alias}' does not exist`)
    }
    this._lists[alias] = { ...this._lists[alias], ...list }
    return this
  }

  hasBookmark(alias: string): boolean {
    return alias in this._bookmarks
  }

  withBookmark(alias: string, name?: string): this {
    if (this._bookmarks[alias]) {
      throw new Error(`Bookmark with alias '${alias}' already exists`)
    }
    this._bookmarks[alias] = name || alias
    return this
  }

  newComment(comment: Omit<RTFComment, "alias">): string {
    const commentAlias = newAlias(this._comments, "cm")

    this._comments[commentAlias] = { ...comment, alias: commentAlias }
    return commentAlias
  }
  updateComment(alias: string, comment: Omit<RTFComment, "alias">): this {
    if (!this._comments[alias]) {
      throw new Error(`Comment for alias '${alias}' does not exist`)
    }
    this._comments[alias] = { ...comment, alias }
    return this
  }

  buildInto<T extends RichTextDocument<unknown>>(document: T): T {
    // building the sections registers their comments, which must be known before the sections are validated
    const sections = this._sections.map((s) => s.build())

    document
      .charset(this._charset)
      .info(this._info)
      .pageSetup(this._pageSetup)
      .viewSettings(this._viewSettings)
      .typography(this._typography)
      .language(this._language)
      .variables(this._variables)
      .properties(this._properties)
      .colors(this._colors)
      .fonts(this._fonts)
      .lists(this._lists)
      .styles(this._styles)
      .bookmarks(this._bookmarks)
      .comments(this._comments)
      .sections(...sections)
    return document
  }
}
