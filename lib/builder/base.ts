import { SectionBuilder } from "./section"

import { RichTextDocumentBuilder } from "."

export type SpecialContent =
  "pageBreak" | "lineBreak" | "tab" | "nonBreakingSpace" | "nonBreakingHyphen" | "optionalHyphen" | "pageNumber" | "totalPages" | "date" | "time"

/** Special content, where date and time fields take an optional Word date-time picture (e.g. "yyyy-MM-dd") */
export type RTFSpecialContent = { special: Exclude<SpecialContent, "date" | "time"> } | { special: "date" | "time"; format?: string }

export abstract class RTFBuilder<T> {
  abstract readonly empty: boolean

  constructor(private readonly _container: RTFBuilder<unknown> | null) {}

  get container(): RTFBuilder<unknown> {
    if (!this._container) {
      throw new Error("This builder has no container.")
    }
    return this._container
  }
  get document(): RichTextDocumentBuilder {
    return this.container.document
  }
  get section(): SectionBuilder {
    return this.container.section
  }

  abstract build(): T | null
}
