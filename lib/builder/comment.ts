import { RTFCharacterFormatting, RTFComment, RTFPictureData, RTFPictureFormatting } from "../types"

import { RTFBuilder, RTFSpecialContent } from "./base"
import type { CharacterBuilder } from "./character"
import { ParagraphBuilder } from "./paragraph"

export class CommentBuilder extends RTFBuilder<RTFComment> {
  private readonly _children: ParagraphBuilder[] = []
  private _timestamp?: Date
  private _author?: string
  private _highlight: "firstWord" | "all" = "all"
  private _lastParagraph: ParagraphBuilder | null = null
  private _alias?: string

  constructor(parent: RTFBuilder<unknown>) {
    super(parent)
  }

  get empty(): boolean {
    return !this._children.some((x) => !x.empty)
  }
  get children(): ParagraphBuilder[] {
    return this._children
  }
  get lastParagraph(): ParagraphBuilder {
    if (this._lastParagraph === null) {
      this._lastParagraph = this.newParagraph().lazy()
    }
    return this._lastParagraph
  }

  newParagraph(): ParagraphBuilder {
    const builder = new ParagraphBuilder(this)

    this._children.push(builder)
    this._lastParagraph = builder
    return builder
  }
  newChunk(): CharacterBuilder {
    return this.lastParagraph.newChunk()
  }
  withChunk(f: (builder: CharacterBuilder) => void): this {
    f(this.newChunk())
    return this
  }
  withText(...items: (string | RTFSpecialContent | Partial<RTFCharacterFormatting>)[]): this {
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

  timestamp(timestamp: Date): this {
    this._timestamp = timestamp
    return this
  }

  author(author: string): this {
    this._author = author
    return this
  }

  highlight(mode: "firstWord" | "all"): this {
    this._highlight = mode
    return this
  }

  build(): RTFComment | null {
    const data = {
      timestamp: this._timestamp,
      author: this._author,
      highlight: this._highlight,
      content: this._children.map((x) => x.build()).filter((x) => x !== null),
    }

    if (data.content.length === 0) {
      return null
    }
    // register once: building the document again must not add the comment twice
    if (this._alias === undefined) {
      this._alias = this.document.newComment(data)
    } else {
      this.document.updateComment(this._alias, data)
    }
    return {
      alias: this._alias,
      ...data,
    }
  }
}
