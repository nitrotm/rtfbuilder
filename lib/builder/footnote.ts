import { RTFFootnoteElement, RTFParagraphElement, RTFPictureData, RTFPictureFormatting } from "../types"

import { RTFBuilder, RTFTextItem } from "./base"
import { CharacterBuilder } from "./character"
import { ParagraphBuilder } from "./paragraph"

export class FootnoteBuilder extends RTFBuilder<RTFFootnoteElement> {
  /** First paragraph of the note, the one with its mark */
  readonly paragraph: ParagraphBuilder = new ParagraphBuilder(this)
  private readonly _children: ParagraphBuilder[] = [this.paragraph]
  private _lastParagraph: ParagraphBuilder = this.paragraph
  private _customMark?: string

  constructor(
    parent: RTFBuilder<unknown>,
    private readonly _endnote: boolean
  ) {
    super(parent)
  }

  get empty(): boolean {
    return !this._children.some((x) => !x.empty)
  }
  get children(): ParagraphBuilder[] {
    return this._children
  }
  /** Paragraph receiving withText and newChunk: the first paragraph, then the last one added */
  get lastParagraph(): ParagraphBuilder {
    return this._lastParagraph
  }

  /** New paragraph of the note, after the previous ones */
  newParagraph(): ParagraphBuilder {
    const builder = new ParagraphBuilder(this)

    this._children.push(builder)
    this._lastParagraph = builder
    return builder
  }
  withParagraph(f: (builder: ParagraphBuilder) => void): this {
    f(this.newParagraph())
    return this
  }
  /** End the current paragraph: the next withText starts a new one */
  closeParagraph(): this {
    this._lastParagraph = this.newParagraph().lazy()
    return this
  }

  newChunk(): CharacterBuilder {
    return this.lastParagraph.newChunk()
  }
  withChunk(f: (builder: CharacterBuilder) => void): this {
    f(this.newChunk())
    return this
  }

  withText(...items: RTFTextItem[]): this {
    this.lastParagraph.withText(...items)
    return this
  }
  withPicture(picture: RTFPictureData, formatting: Partial<RTFPictureFormatting> = {}): this {
    this.lastParagraph.withPicture(picture, formatting)
    return this
  }

  customMark(mark: string): this {
    this._customMark = mark
    return this
  }

  /** The note: its paragraphs, the first one with the note mark */
  build(): RTFFootnoteElement | null {
    if (this.empty) {
      return null
    }

    // the mark starts the first paragraph with content
    const paragraphs = this._children.filter((x) => !x.empty)

    paragraphs[0].with({ footnoteMark: this._customMark || true })

    const content = paragraphs.map((x) => x.build()).filter((x): x is RTFParagraphElement => x !== null)

    if (content.length === 0) {
      return null
    }
    return {
      type: "footnote",
      customMark: this._customMark || undefined,
      endnote: this._endnote,
      content,
    }
  }
}
