import { RTFCharacterFormatting, RTFContainerElement, RTFList, RTFListLevel, RTFPictureData, RTFPictureFormatting } from "../types"

import { RTFBuilder, RTFSpecialContent } from "./base"
import { ParagraphBuilder } from "./paragraph"

export class ListBuilder extends RTFBuilder<RTFContainerElement> {
  private readonly _children: ListItemBuilder[] = []
  private readonly _formatting: Partial<RTFList> = {}
  readonly listAlias: string

  /**
   * @param baseLevel level of the items of this list: 0, or the level below the item of another list it is nested in
   * (a nested list has a list definition of its own, with its own format and numbering)
   */
  constructor(
    parent: RTFBuilder<unknown>,
    readonly baseLevel: number = 0
  ) {
    super(parent)
    this.listAlias = this.document.newList()
    this.simple()
  }

  get empty(): boolean {
    return !this._children.some((x) => !x.empty)
  }
  get children(): ListItemBuilder[] {
    return this._children
  }

  newItem(): ListItemBuilder {
    const builder = new ListItemBuilder(this, this, this.baseLevel)

    this._children.push(builder)
    return builder
  }
  withItem(f: (builder: ListItemBuilder) => void): this {
    f(this.newItem())
    return this
  }

  restartEachSection(): this {
    this._formatting.restartEachSection = true
    this.document.updateList(this.listAlias, this._formatting)
    return this
  }

  level(index: number, level: RTFListLevel): this {
    if (!this._formatting.levels) {
      this._formatting.levels = []
    }
    this._formatting.levels[index] = level
    this.document.updateList(this.listAlias, this._formatting)
    return this
  }
  levels(...levels: RTFListLevel[]): this {
    this._formatting.levels = levels
    this.document.updateList(this.listAlias, this._formatting)
    return this
  }

  simple(format: RTFListLevel["format"] = "bullet", levels: number = 9): this {
    this.levels(
      ...[...Array(levels).keys()].map(() => ({
        format,
      }))
    )
    return this
  }
  custom(...formats: RTFListLevel["format"][]): this {
    this.levels(
      ...formats.map((format) => ({
        format,
      }))
    )
    return this
  }

  with(formatting: Partial<RTFList> = {}): this {
    Object.assign(this._formatting, formatting)
    this.document.updateList(this.listAlias, this._formatting)
    return this
  }

  build(): RTFContainerElement {
    return {
      type: "container",
      content: this._children.flatMap((x) => x.build().content),
    }
  }
}

export class ListItemBuilder extends RTFBuilder<RTFContainerElement> {
  private readonly _children: (ParagraphBuilder | ListItemBuilder | ListBuilder)[] = []
  private _paragraph: ParagraphBuilder | null = null
  private _lastParagraph: ParagraphBuilder | null = null

  constructor(
    parent: RTFBuilder<unknown>,
    readonly list: ListBuilder,
    readonly level: number = 0
  ) {
    super(parent)
  }

  get empty(): boolean {
    return !this._children.some((x) => !x.empty)
  }
  get children(): (ParagraphBuilder | ListItemBuilder | ListBuilder)[] {
    return this._children
  }
  get lastParagraph(): ParagraphBuilder {
    if (this._lastParagraph === null) {
      this._lastParagraph = this.newParagraph().lazy()
    }
    return this._lastParagraph
  }

  newParagraph(): ParagraphBuilder {
    const builder = new ParagraphBuilder(this).with({
      listAlias: this.list.listAlias,
      listLevel: this.level,
      listItem: this._paragraph === null,
    })

    if (this._paragraph === null) {
      this._paragraph = builder
      this._children.unshift(builder)
    } else {
      this._children.push(builder)
    }
    this._lastParagraph = builder
    return builder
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

  withParagraph(f: (builder: ParagraphBuilder) => void): this {
    f(this.newParagraph())
    this._lastParagraph = null
    return this
  }

  newItem(): ListItemBuilder {
    const builder = new ListItemBuilder(this, this.list, this.level + 1)

    this._children.push(builder)
    this._lastParagraph = null
    return builder
  }
  withItem(f: (builder: ListItemBuilder) => void): this {
    f(this.newItem())
    return this
  }

  /** Nested list with a list definition of its own (its own format and numbering), its items one level below this item */
  newList(): ListBuilder {
    const builder = new ListBuilder(this, this.level + 1)

    this._children.push(builder)
    this._lastParagraph = null
    return builder
  }
  withList(f: (builder: ListBuilder) => void): this {
    f(this.newList())
    return this
  }

  build(): RTFContainerElement {
    return {
      type: "container",
      content: this._children.map((child) => child.build()).filter((x) => x !== null),
    }
  }
}
