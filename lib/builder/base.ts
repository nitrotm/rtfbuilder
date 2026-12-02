import { RTFCharacterFormatting, RTFNumberFormat } from "../types"

import { SectionBuilder } from "./section"

import { RichTextDocumentBuilder } from "."

export type SpecialContent =
  | "pageBreak"
  | "lineBreak"
  | "tab"
  | "nonBreakingSpace"
  | "nonBreakingHyphen"
  | "optionalHyphen"
  | "pageNumber"
  | "totalPages"
  | "sectionPages"
  | "date"
  | "time"

/**
 * Special content: date and time fields take an optional Word date-time picture (e.g. "yyyy-MM-dd"), sequence fields number
 * captions by name ("Figure"), references show the text (ref) or the page number (pageRef) of a bookmark, and document
 * variables and properties show their value
 */
export type RTFSpecialContent =
  | { special: Exclude<SpecialContent, "date" | "time"> }
  | { special: "date" | "time"; format?: string }
  | { special: "seq"; name: string; format?: RTFNumberFormat }
  | { special: "ref" | "pageRef"; bookmark: string; result?: string }
  | { special: "docVariable" | "docProperty"; name: string }

/** General field with its field code (e.g. "AUTHOR") and its cached result */
export type RTFFieldContent = { field: string; result?: string }

/** Items of withText: text, special content, fields, or the formatting of the text that follows */
export type RTFTextItem = string | RTFSpecialContent | RTFFieldContent | Partial<RTFCharacterFormatting>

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
