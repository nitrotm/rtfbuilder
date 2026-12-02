import {
  RTFBorder,
  RTFCharacterFormatting,
  RTFFrame,
  RTFParagraphElement,
  RTFParagraphFlag,
  RTFParagraphFormatting,
  RTFPictureData,
  RTFPictureFormatting,
  RTFSize,
  RTFTabStop,
} from "../types"

import { RTFBuilder, RTFTextItem } from "./base"
import { CharacterBuilder } from "./character"
import { pt, toTwip } from "../utils"

export class ParagraphBuilder extends RTFBuilder<RTFParagraphElement> {
  private readonly _children: CharacterBuilder[] = []
  private readonly _formatting: Partial<RTFParagraphFormatting> = {}
  private _lazy: boolean = false

  get empty(): boolean {
    return !this._children.some((x) => !x.empty)
  }
  get lastChunk(): CharacterBuilder {
    if (this._children.length === 0) {
      return this.newChunk()
    }
    return this._children[this._children.length - 1]
  }

  /**
   * Chunk that plain text continues: the last chunk, or a new unformatted chunk when the last chunk is a link or has
   * a comment (the text must not join the link or the commented range, nor take on the formatting set for them)
   */
  private get textChunk(): CharacterBuilder {
    const last = this.lastChunk

    if (last.link !== undefined || !last.comment.empty) {
      return this.newChunk()
    }
    return last
  }

  newChunk(): CharacterBuilder {
    const builder = new CharacterBuilder(this)

    this._children.push(builder)
    return builder
  }
  withChunk(f: (builder: CharacterBuilder) => void): this {
    f(this.newChunk())
    return this
  }
  withText(...items: RTFTextItem[]): this {
    let last: CharacterBuilder | null = null

    for (const item of items) {
      if (typeof item === "string") {
        if (!last) {
          last = this.textChunk
        }
        last.text(item)
      } else if ("special" in item) {
        if (!last) {
          last = this.textChunk
        }
        last.specialContent(item)
      } else if ("field" in item) {
        if (!last) {
          last = this.textChunk
        }
        last.field(item.field, item.result)
      } else {
        last = this.newChunk().with(item)
      }
    }
    return this
  }
  withPicture(picture: RTFPictureData, formatting: Partial<RTFPictureFormatting> = {}): this {
    this.newChunk().picture(picture, formatting)
    return this
  }
  withFootnote(text: string, ...items: (string | Partial<RTFCharacterFormatting>)[]): this {
    this.newChunk()
      .text(text)
      .newFootnote()
      .withText(...items)
    return this
  }
  withEndnote(text: string, ...items: (string | Partial<RTFCharacterFormatting>)[]): this {
    this.newChunk()
      .text(text)
      .newEndnote()
      .withText(...items)
    return this
  }
  withBookmarkLink(anchor: string, text: string, formatting: Partial<RTFCharacterFormatting> = {}): this {
    this.newChunk().bookmarkLink(anchor).with(formatting).text(text)
    return this
  }
  withExternalLink(url: string, text: string, formatting: Partial<RTFCharacterFormatting> = {}): this {
    this.newChunk().externalLink(url).with(formatting).text(text)
    return this
  }

  lazy(): this {
    this._lazy = true
    return this
  }

  style(alias: string): this {
    this._formatting.styleAlias = alias
    return this
  }

  align(align: "left" | "center" | "right" | "justify" | "distribute"): this {
    this._formatting.align = align
    return this
  }

  left(): this {
    return this.align("left")
  }

  center(): this {
    return this.align("center")
  }

  right(): this {
    return this.align("right")
  }

  justify(): this {
    return this.align("justify")
  }

  distribute(): this {
    return this.align("distribute")
  }

  lineSpacing(size: RTFSize): this {
    this._formatting.lineSpacing = size
    return this
  }

  lineSpacingRule(rule: RTFParagraphFormatting["lineSpacingRule"]): this {
    this._formatting.lineSpacingRule = rule
    return this
  }

  /** Line spacing as a multiple of single line spacing (1.5 = one and a half lines) */
  lineSpacingMultiple(multiple: number): this {
    this._formatting.lineSpacing = Math.round(multiple * 240)
    this._formatting.lineSpacingRule = "auto"
    return this
  }

  firstLineIndent(size: RTFSize): this {
    this._formatting.firstLineIndent = size
    return this
  }

  leftIndent(size: RTFSize): this {
    this._formatting.leftIndent = size
    return this
  }

  rightIndent(size: RTFSize): this {
    this._formatting.rightIndent = size
    return this
  }

  indent(first: RTFSize, left?: RTFSize, right?: RTFSize): this {
    this._formatting.firstLineIndent = first
    if (left !== undefined) this._formatting.leftIndent = left
    if (right !== undefined) this._formatting.rightIndent = right
    return this
  }

  spaceBefore(size: RTFSize): this {
    this._formatting.spaceBefore = size
    return this
  }

  spaceAfter(size: RTFSize): this {
    this._formatting.spaceAfter = size
    return this
  }

  spacing(size: RTFSize): this {
    this._formatting.spaceBefore = size
    this._formatting.spaceAfter = size
    return this
  }

  /**
   * Set paragraph borders: one side, "vertical" (the vertical lines: left and right), "horizontal" (the horizontal lines: top and bottom)
   * or "all". The names match the table builders, where "vertical" and "horizontal" are the vertical and horizontal inside borders.
   */
  border(side: "top" | "right" | "bottom" | "left" | "vertical" | "horizontal" | "all", value: Partial<RTFBorder> = { width: pt(1) }): this {
    if (!this._formatting.borders) {
      this._formatting.borders = {}
    }
    switch (side) {
      case "vertical":
        this._formatting.borders.left = value
        this._formatting.borders.right = value
        break
      case "horizontal":
        this._formatting.borders.top = value
        this._formatting.borders.bottom = value
        break
      case "all":
        this._formatting.borders.top = value
        this._formatting.borders.right = value
        this._formatting.borders.bottom = value
        this._formatting.borders.left = value
        break
      default:
        this._formatting.borders[side] = value
        break
    }
    return this
  }

  backgroundColor(backgroundColorAlias: string): this {
    this._formatting.backgroundColorAlias = backgroundColorAlias
    return this
  }

  flags(...flags: RTFParagraphFlag[]): this {
    this._formatting.flags ||= []
    this._formatting.flags.push(...flags)
    return this
  }
  /** Add a custom tab stop (the stops stay ordered by position) */
  tabStop(position: RTFSize, options: Omit<RTFTabStop, "position"> = {}): this {
    const tabs = [...(this._formatting.tabs || []), { position, ...options }]

    this._formatting.tabs = tabs.sort((a, b) => toTwip(a.position) - toTwip(b.position))
    return this
  }
  /** Right-to-left paragraph (it starts on the right, left and right alignments are its start and end) */
  rtl(on: boolean = true): this {
    this._formatting.rtl = on
    return this
  }
  /** Place the paragraph in a positioned frame, with the text wrapping around it */
  frame(frame: RTFFrame): this {
    this._formatting.frame = frame
    return this
  }
  /** Outline level 0-8 (as heading 1-9) */
  outlineLevel(level: number): this {
    this._formatting.outlineLevel = level
    return this
  }

  with(formatting: Partial<RTFParagraphFormatting>): this {
    Object.assign(this._formatting, formatting)
    return this
  }

  build(): RTFParagraphElement | null {
    if (this._lazy && this.empty) {
      return null
    }
    return {
      type: "paragraph",
      formatting: this._formatting,
      content: this._children.map((x) => x.build()).filter((x) => x !== null),
    }
  }
}
