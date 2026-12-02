import {
  RTFBorder,
  RTFCharacterFormatting,
  RTFColumnBreakElement,
  RTFContainerElement,
  RTFElement,
  RTFLineNumbering,
  RTFPictureData,
  RTFPictureFormatting,
  RTFRect,
  RTFSection,
  RTFSectionFormatting,
  RTFSize,
  RTFTableOfContentsElement,
} from "../types"
import { tocStyleAlias } from "../fields"
import { pt, toTwip } from "../utils"

import { RichTextDocumentBuilder } from "."
import { RTFBuilder, RTFTextItem } from "./base"
import { ParagraphBuilder } from "./paragraph"
import { TableBuilder } from "./table"
import { ListBuilder } from "./list"
import { CaptionOptions, captionParagraph, HeadingLevel, headingStyleAlias, TOC_HEADING_STYLE_ALIAS } from "./styles"

class StaticBuilder<T> extends RTFBuilder<T> {
  readonly empty = false

  constructor(
    container: RTFBuilder<unknown> | null,
    readonly value: T
  ) {
    super(container)
  }

  override build(): T {
    return this.value
  }
}

export class SectionContentBuilder extends RTFBuilder<RTFContainerElement> {
  private readonly _children: RTFBuilder<RTFElement | RTFColumnBreakElement>[] = []
  private _lastParagraph: ParagraphBuilder | null = null

  constructor(readonly _section: SectionBuilder) {
    super(null)
  }

  get document(): RichTextDocumentBuilder {
    return this.section.document
  }
  get section(): SectionBuilder {
    return this._section
  }

  get empty(): boolean {
    return this._children.length === 0
  }
  get children(): RTFBuilder<RTFElement | RTFColumnBreakElement>[] {
    return this._children
  }
  get lastChild(): RTFBuilder<RTFElement | RTFColumnBreakElement> | null {
    return this._children.length > 0 ? this._children[this._children.length - 1] : null
  }
  get lastParagraph(): ParagraphBuilder {
    if (this._lastParagraph === null) {
      this._lastParagraph = this.newParagraph().lazy()
    }
    return this._lastParagraph
  }

  newParagraph(): ParagraphBuilder {
    const builder = new ParagraphBuilder(this)

    // if (this.lastChild) {
    //   builder.spaceBefore(pt(5))
    // }
    this._children.push(builder)
    this._lastParagraph = builder
    return builder
  }
  withText(...items: RTFTextItem[]): this {
    this.lastParagraph.withText(...items)
    return this
  }
  withPicture(picture: RTFPictureData, formatting: Partial<RTFPictureFormatting> = {}): this {
    this.lastParagraph.withPicture(picture, formatting)
    return this
  }
  withFootnote(text: string, ...items: (string | Partial<RTFCharacterFormatting>)[]): this {
    this.lastParagraph.withFootnote(text, ...items)
    return this
  }
  withEndnote(text: string, ...items: (string | Partial<RTFCharacterFormatting>)[]): this {
    this.lastParagraph.withEndnote(text, ...items)
    return this
  }
  withBookmarkLink(anchor: string, text: string, formatting: Partial<RTFCharacterFormatting> = {}): this {
    this.lastParagraph.withBookmarkLink(anchor, text, formatting)
    return this
  }
  withExternalLink(url: string, text: string, formatting: Partial<RTFCharacterFormatting> = {}): this {
    this.lastParagraph.withExternalLink(url, text, formatting)
    return this
  }
  closeParagraph(): this {
    this._lastParagraph = null
    return this
  }

  withTitle(text: string, bookmark?: string, f?: (builder: ParagraphBuilder) => void): this {
    return this.withHeading(text, 0, bookmark, f)
  }
  /** Heading paragraph with the built-in style of its level ("Title" for level 0, "heading 1" to "heading 9" with outline levels 0-8) */
  withHeading(text: string, level: HeadingLevel = 1, bookmark?: string, f?: (builder: ParagraphBuilder) => void): this {
    const paragraph = this.newParagraph().style(this.document.ensureStyle(headingStyleAlias(level)))
    const chunk = paragraph.newChunk()

    if (bookmark) {
      chunk.bookmark(bookmark)
    }
    chunk.text(text)
    if (f) {
      f(paragraph)
    }
    this._lastParagraph = null
    return this
  }
  withParagraph(f: (builder: ParagraphBuilder) => void): this {
    f(this.newParagraph())
    this._lastParagraph = null
    return this
  }
  /** Caption paragraph, in the built-in caption style: "Figure 1: text" with a sequence field numbering the label */
  withCaption(label: string, text: string, options: Partial<CaptionOptions> = {}): this {
    captionParagraph(this.newParagraph(), label, text, options)
    this._lastParagraph = null
    return this
  }

  newList(): ListBuilder {
    const builder = new ListBuilder(this)

    // if (this.lastChild instanceof ParagraphBuilder) {
    //   this.lastChild.spaceAfter(pt(5))
    // }
    this._children.push(builder)
    this._lastParagraph = null
    return builder
  }
  withList(f: (builder: ListBuilder) => void): this {
    f(this.newList())
    return this
  }

  newTable(): TableBuilder {
    const builder = new TableBuilder(this, 0)

    // if (this.lastChild instanceof ParagraphBuilder) {
    //   this.lastChild.spaceAfter(pt(5))
    // }
    this._children.push(builder)
    this._lastParagraph = null
    return builder
  }
  withTable(f: (builder: TableBuilder) => void): this {
    f(this.newTable())
    return this
  }
  withSimpleTable(headers: string[], rows: string[][]): this {
    const builder = this.newTable()

    if (headers.length > 0) {
      builder.withHeaderRow((row) => {
        headers.forEach((text) => {
          row.newCell().withText({ bold: true }, text)
        })
      })
    }
    for (const item of rows) {
      builder.withRow((row) => {
        item.forEach((text) => {
          row.newCell().withText(text)
        })
      })
    }
    return this
  }

  columnBreak(): this {
    this._children.push(new StaticBuilder(this, { type: "columnBreak" }))
    this._lastParagraph = null
    return this
  }

  /**
   * Table of contents of the headings of levels 1-3 (or `levels`), with entries linked to their heading, under an optional
   * title; the entries use the built-in "toc 1" to "toc 9" styles (page numbers at the right margin), and readers fill in
   * the page numbers when they update the field (Word asks when the document opens, unless updateOnOpen is false)
   */
  withTableOfContents(options: Partial<Omit<RTFTableOfContentsElement, "type">> & { title?: string } = {}): this {
    const { levels = [1, 3], hyperlinks = true, title, updateOnOpen, placeholder } = options

    for (let level = 1; level <= 9; level++) {
      if (level >= levels[0] && level <= levels[1]) {
        this.document.ensureStyle(tocStyleAlias(level), { contentWidth: this.section.computedContentWidth })
      }
    }
    if (title !== undefined) {
      this.newParagraph().style(this.document.ensureStyle(TOC_HEADING_STYLE_ALIAS)).withText(title)
    }
    this._children.push(
      new StaticBuilder<RTFTableOfContentsElement>(this, {
        type: "tableOfContents",
        levels,
        hyperlinks,
        ...(updateOnOpen !== undefined ? { updateOnOpen } : {}),
        ...(placeholder !== undefined ? { placeholder } : {}),
      })
    )
    this._lastParagraph = null
    return this
  }

  build(): RTFContainerElement {
    return {
      type: "container",
      content: this._children.map((b) => b.build()).filter((x) => x !== null) as RTFElement[],
    }
  }
}

export class SectionBuilder {
  private _formatting: Partial<RTFSectionFormatting> = {}
  readonly body: SectionContentBuilder = new SectionContentBuilder(this)
  readonly header: SectionContentBuilder = new SectionContentBuilder(this)
  readonly evenHeader: SectionContentBuilder = new SectionContentBuilder(this)
  readonly firstHeader: SectionContentBuilder = new SectionContentBuilder(this)
  readonly footer: SectionContentBuilder = new SectionContentBuilder(this)
  readonly evenFooter: SectionContentBuilder = new SectionContentBuilder(this)
  readonly firstFooter: SectionContentBuilder = new SectionContentBuilder(this)

  constructor(readonly document: RichTextDocumentBuilder) {}

  get empty(): boolean {
    return (
      this.body.empty &&
      this.header.empty &&
      this.evenHeader.empty &&
      this.firstHeader.empty &&
      this.footer.empty &&
      this.evenFooter.empty &&
      this.firstFooter.empty
    )
  }

  /** True when the section orientation differs from the document's (the paper width and height are then swapped) */
  private get swapsOrientation(): boolean {
    return this._formatting.landscape !== undefined && this._formatting.landscape !== this.document.landscape
  }

  get computedPageWidth(): number {
    return toTwip(this._formatting.pageWidth, this.swapsOrientation ? this.document.computedPageHeight : this.document.computedPageWidth)
  }
  get computedMarginLeft(): number {
    return toTwip(this._formatting.margin?.left, this.document.computedMarginLeft)
  }
  get computedMarginRight(): number {
    return toTwip(this._formatting.margin?.right, this.document.computedMarginRight)
  }
  get computedContentWidth(): number {
    return this.computedPageWidth - this.computedMarginLeft - this.computedMarginRight
  }

  get computedPageHeight(): number {
    return toTwip(this._formatting.pageHeight, this.swapsOrientation ? this.document.computedPageWidth : this.document.computedPageHeight)
  }
  get computedMarginTop(): number {
    return toTwip(this._formatting.margin?.top, this.document.computedMarginTop)
  }
  get computedMarginBottom(): number {
    return toTwip(this._formatting.margin?.bottom, this.document.computedMarginBottom)
  }
  get computedContentHeight(): number {
    return this.computedPageHeight - this.computedMarginTop - this.computedMarginBottom
  }

  style(alias: string): this {
    this._formatting.styleAlias = alias
    return this
  }

  pageWidth(size: RTFSize): this {
    this._formatting.pageWidth = size
    return this
  }

  pageHeight(size: RTFSize): this {
    this._formatting.pageHeight = size
    return this
  }

  landscape(): this {
    this._formatting.landscape = true
    return this
  }

  margin(margin: Partial<RTFRect>): this {
    if (!this._formatting.margin) {
      this._formatting.margin = {}
    }
    this._formatting.margin = { ...this._formatting.margin, ...margin }
    return this
  }

  gutter(size: RTFSize): this {
    this._formatting.gutter = size
    return this
  }

  valign(align: "top" | "center" | "bottom" | "justified"): this {
    this._formatting.valign = align
    return this
  }

  top(): this {
    return this.valign("top")
  }

  middle(): this {
    return this.valign("center")
  }

  bottom(): this {
    return this.valign("bottom")
  }

  justified(): this {
    return this.valign("justified")
  }

  titlePage(): this {
    this._formatting.titlePage = true
    return this
  }

  headerDistance(size: RTFSize): this {
    this._formatting.headerDistance = size
    return this
  }

  footerDistance(size: RTFSize): this {
    this._formatting.footerDistance = size
    return this
  }

  /** Number of columns of equal width, or the width of each column (separated by spacing, or the column spacing) */
  columns(countOrWidths: number | RTFSize[], spacing?: RTFSize): this {
    if (typeof countOrWidths === "number") {
      this._formatting.columnCount = countOrWidths
    } else {
      this._formatting.columnCount = countOrWidths.length
      this._formatting.columnWidths = countOrWidths.map((width, index) =>
        spacing !== undefined && index < countOrWidths.length - 1 ? { width, spacing } : { width }
      )
    }
    return this
  }

  columnSpacing(size: RTFSize): this {
    this._formatting.columnSpacing = size
    return this
  }

  lineBetweenColumns(on: boolean = true): this {
    this._formatting.lineBetweenColumns = on
    return this
  }

  /** Number the lines of the section (every countBy lines, from start, restarting at each page by default in readers) */
  lineNumbering(numbering: RTFLineNumbering): this {
    this._formatting.lineNumbering = numbering
    return this
  }

  /** Border around the pages of the section: one side or all, spaced from the page edge or from the text (offsetFrom) */
  pageBorder(side: "top" | "right" | "bottom" | "left" | "all", value: Partial<RTFBorder> = { width: pt(1) }, offsetFrom?: "text" | "page"): this {
    const borders = (this._formatting.pageBorders ||= {})

    for (const name of side === "all" ? (["top", "right", "bottom", "left"] as const) : [side]) {
      borders[name] = value
    }
    if (offsetFrom !== undefined) {
      this._formatting.pageBorderOffsetFrom = offsetFrom
    }
    return this
  }

  with(formatting: Partial<RTFSectionFormatting>): this {
    Object.assign(this._formatting, formatting)
    return this
  }

  build(): RTFSection {
    return {
      formatting: this._formatting,
      content: this.body.build().content,
      header: this.header.empty ? undefined : this.header.build().content,
      evenHeader: !this.document.facingPages || this.evenHeader.empty ? undefined : this.evenHeader.build().content,
      firstHeader: !this._formatting.titlePage || this.firstHeader.empty ? undefined : this.firstHeader.build().content,
      footer: this.footer.empty ? undefined : this.footer.build().content,
      evenFooter: !this.document.facingPages || this.evenFooter.empty ? undefined : this.evenFooter.build().content,
      firstFooter: !this._formatting.titlePage || this.firstFooter.empty ? undefined : this.firstFooter.build().content,
    }
  }
}
