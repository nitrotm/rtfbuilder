import {
  RTFCharacterContentElement,
  RTFCharacterElement,
  RTFCharacterFlag,
  RTFCharacterFormatting,
  RTFField,
  RTFHighlightColor,
  RTFHyperlink,
  RTFNumberFormat,
  RTFPictureData,
  RTFPictureFormatting,
  RTFSize,
} from "../types"

import { RTFBuilder, RTFSpecialContent, SpecialContent } from "./base"
import { CommentBuilder } from "./comment"
import { FootnoteBuilder } from "./footnote"
import { ParagraphBuilder } from "./paragraph"

type InlineFactory = () => RTFCharacterContentElement | null

export class CharacterBuilder extends RTFBuilder<RTFCharacterElement> {
  private readonly _children: InlineFactory[] = []
  private readonly _formatting: Partial<RTFCharacterFormatting> = {}
  private _bookmarkAlias?: string
  private _link?: RTFHyperlink
  readonly comment = new CommentBuilder(this)

  constructor(private readonly _paragraph: ParagraphBuilder) {
    super(_paragraph)
  }

  get paragraph(): ParagraphBuilder {
    return this._paragraph
  }

  get empty(): boolean {
    return this._children.length === 0
  }
  get link(): RTFHyperlink | undefined {
    return this._link
  }
  get children(): InlineFactory[] {
    return this._children
  }

  text(text: string): this {
    if (text.length > 0) {
      this._children.push(() => ({ type: "text", text }))
    }
    return this
  }

  /** Special content; `format` is the date-time picture of date and time fields (e.g. "yyyy-MM-dd") */
  special(code: SpecialContent, options: { format?: string } = {}): this {
    if ((code === "date" || code === "time") && options.format !== undefined) {
      const format = options.format

      this._children.push(() => ({ type: code, format }))
    } else {
      this._children.push(() => ({ type: code }) as RTFCharacterContentElement)
    }
    return this
  }

  /** Special content of withText */
  specialContent(item: RTFSpecialContent): this {
    switch (item.special) {
      case "date":
      case "time":
        return this.special(item.special, { format: item.format })
      case "seq":
        return this.sequence(item.name, item.format)
      case "ref":
        return this.ref(item.bookmark, item.result)
      case "pageRef":
        return this.pageRef(item.bookmark, item.result)
      case "docVariable":
        return this.fieldElement({ kind: "docVariable", name: item.name })
      case "docProperty":
        return this.fieldElement({ kind: "docProperty", name: item.name })
      default:
        return this.special(item.special)
    }
  }

  /** Sequence field numbering captions by name, e.g. "Figure" (SEQ) */
  sequence(name: string, format?: RTFNumberFormat): this {
    return this.fieldElement({ kind: "sequence", name, ...(format !== undefined ? { format } : {}) })
  }
  /** Text of a bookmark, linked to it (REF) */
  ref(bookmark: string, result?: string): this {
    return this.fieldElement({ kind: "ref", bookmarkAlias: bookmark }, result)
  }
  /** Page number of a bookmark, linked to it (PAGEREF); readers compute it when they update fields ("?" until then) */
  pageRef(bookmark: string, result?: string): this {
    return this.fieldElement({ kind: "pageRef", bookmarkAlias: bookmark }, result)
  }
  /** General field with its field code (e.g. "AUTHOR \\* Upper") and its cached result */
  field(instruction: string, result?: string): this {
    return this.fieldElement({ kind: "custom", instruction }, result)
  }

  private fieldElement(field: RTFField, result?: string): this {
    this._children.push(() => ({ type: "field", field, ...(result !== undefined ? { result } : {}) }))
    return this
  }

  picture(picture: RTFPictureData, formatting: Partial<RTFPictureFormatting> = {}): this {
    this._children.push(() => ({
      type: "picture",
      picture,
      formatting,
    }))
    return this
  }

  newFootnote(): FootnoteBuilder {
    const builder = new FootnoteBuilder(this, false)

    this._children.push(() => builder.build())
    return builder
  }
  withFootnote(f: (builder: FootnoteBuilder) => void): this {
    f(this.newFootnote())
    return this
  }

  newEndnote(): FootnoteBuilder {
    const builder = new FootnoteBuilder(this, true)

    this._children.push(() => builder.build())
    return builder
  }
  withEndnote(f: (builder: FootnoteBuilder) => void): this {
    f(this.newEndnote())
    return this
  }

  style(alias: string): this {
    this._formatting.styleAlias = alias
    return this
  }

  /** Language of the text, as a Windows LCID (1036) or a BCP-47 tag ("fr-FR") */
  language(language: number | string): this {
    this._formatting.language = language
    return this
  }

  font(alias: string): this {
    this._formatting.fontAlias = alias
    return this
  }

  fontSize(size: RTFSize): this {
    this._formatting.fontSize = size
    return this
  }

  kerning(size: RTFSize): this {
    this._formatting.kerning = size
    return this
  }

  characterSpacing(size: RTFSize): this {
    this._formatting.characterSpacing = size
    return this
  }

  horizontalScaling(ratio: number): this {
    this._formatting.horizontalScaling = ratio
    return this
  }

  bold(): this {
    this._formatting.bold = true
    return this
  }

  italic(): this {
    this._formatting.italic = true
    return this
  }

  underline(value: true | "double" | "dotted" | "dash" | "wave" = true): this {
    this._formatting.underline = value
    return this
  }

  strikethrough(value: true | "double" = true): this {
    this._formatting.strikethrough = value
    return this
  }

  color(alias: string): this {
    this._formatting.colorAlias = alias
    return this
  }

  /** Right-to-left run (Arabic, Hebrew...), written with the complex script font and properties */
  rtl(on: boolean = true): this {
    this._formatting.rtl = on
    return this
  }
  /** Font of East Asian text */
  eastAsianFont(alias: string): this {
    this._formatting.eastAsianFontAlias = alias
    return this
  }
  /** Font of complex script (right-to-left) text */
  complexFont(alias: string): this {
    this._formatting.complexFontAlias = alias
    return this
  }
  /** Background (shading) color, any color of the color registry */
  highlightColor(alias: string): this {
    this._formatting.highlightColorAlias = alias
    return this
  }
  /** Highlighter color, one of Word's highlight colors */
  highlight(color: RTFHighlightColor): this {
    this._formatting.highlight = color
    return this
  }
  /** Raise (positive) or lower (negative) the text from the baseline */
  position(offset: RTFSize): this {
    this._formatting.position = offset
    return this
  }

  flags(...flags: RTFCharacterFlag[]): this {
    this._formatting.flags ||= []
    this._formatting.flags.push(...flags)
    return this
  }

  bookmark(bookmarkAlias: string, name?: string): this {
    this.document.withBookmark(bookmarkAlias, name)
    this._bookmarkAlias = bookmarkAlias
    return this
  }

  bookmarkLink(bookmarkAlias: string): this {
    this._link = {
      type: "bookmark",
      bookmarkAlias,
    }
    return this
  }

  externalLink(url: string): this {
    this._link = {
      type: "external",
      url,
    }
    return this
  }

  /** Remove the link of this chunk (its content stays) */
  unlink(): this {
    this._link = undefined
    return this
  }

  emailLink(address: string, subject?: string, body?: string): this {
    const url = [`mailto:${address}`]

    if (subject || body) {
      url.push("?")
      if (subject) {
        url.push(`subject=${encodeURIComponent(subject)}`)
      }
      if (body) {
        if (subject) {
          url.push("&")
        }
        url.push(`body=${encodeURIComponent(body)}`)
      }
    }
    return this.externalLink(url.join(""))
  }

  with(formatting: Partial<RTFCharacterFormatting>): this {
    Object.assign(this._formatting, formatting)
    return this
  }

  build(): RTFCharacterElement | null {
    if (this.empty) {
      return null
    }
    return {
      type: "character",
      formatting: this._formatting,
      bookmarkAlias: this._bookmarkAlias,
      link: this._link,
      comment: this.comment.build() || undefined,
      content: this._children.map((x) => x()).filter((x) => x !== null),
    }
  }
}
